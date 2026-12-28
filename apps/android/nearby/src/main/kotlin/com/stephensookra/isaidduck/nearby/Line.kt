package com.stephensookra.isaidduck.nearby

import java.nio.charset.CharacterCodingException
import java.util.UUID
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.TimeUnit

fun interface Cancel { fun cancel() }

interface RoomLoop {
    fun later(ms: Long, task: () -> Unit): Cancel
    fun post(task: () -> Unit) { later(0, task) }
}

/** Construct and use a room in post blocks. Bluetooth callbacks and ticks use this same queue. */
class RoomThread : RoomLoop, AutoCloseable {
    private val queue = ScheduledThreadPoolExecutor(1).apply {
        removeOnCancelPolicy = true
        setExecuteExistingDelayedTasksAfterShutdownPolicy(false)
    }

    override fun later(ms: Long, task: () -> Unit): Cancel = try {
        val future = queue.schedule(Runnable(task), ms, TimeUnit.MILLISECONDS)
        Cancel { future.cancel(false) }
    } catch (_: RejectedExecutionException) {
        // A system callback after the room and its thread closed.
        Cancel {}
    }

    override fun close() = queue.shutdown()
}

/** A coach has one pipe per phone. A player has one to the coach. Never call back inside send. */
interface Line {
    fun open(service: UUID, events: Events)
    fun close()
    fun avoidCurrent(ms: Long) {}
    fun send(peer: Pipe, text: String) = peer.send(text)

    interface Events {
        fun ready()
        fun up(peer: Pipe)
        fun got(peer: Pipe, text: String)
        fun gone(peer: Pipe)
        fun failed(fault: String)
    }
}

/** One buffer and one outstanding write per connection. Only a reply advances the offset. */
class Pipe(
    private val loop: RoomLoop,
    var pieceSize: Int,
    private val write: (ByteArray) -> Boolean,
    private val got: (String) -> Unit,
    private val disconnect: () -> Unit,
) {
    private val input = MessageBuffer()
    private val waiting = ArrayDeque<ByteArray>()
    private var offset = 0
    private var pending = 0
    private var queued = 0
    private var timeout: Cancel? = null
    private var closed = false

    fun receive(piece: ByteArray) {
        if (!closed && !input.take(piece) { if (!closed) got(it) }) fail()
    }

    fun send(text: String) {
        if (closed) return
        val bytes = try {
            frame(text)
        } catch (_: IllegalArgumentException) {
            return fail()
        } catch (_: CharacterCodingException) {
            return fail()
        }
        // The message limit counts UTF-8 bytes, excluding the length prefix.
        queued += bytes.size - Int.SIZE_BYTES
        if (queued > 4 * LIMIT) return fail()
        waiting.addLast(bytes)
        if (pending == 0) next()
    }

    private fun next() {
        val bytes = waiting.firstOrNull() ?: return
        pending = minOf(pieceSize, bytes.size - offset)
        if (pending <= 0 || !write(bytes.copyOfRange(offset, offset + pending))) return fail()
        timeout = loop.later(10000, ::fail)
    }

    fun sent(success: Boolean) {
        if (closed) return
        if (!success || pending == 0) return fail()
        timeout?.cancel()
        val header = (Int.SIZE_BYTES - offset).coerceIn(0, pending)
        queued -= pending - header
        offset += pending
        pending = 0
        if (offset == waiting.first().size) {
            waiting.removeFirst()
            offset = 0
        }
        next()
    }

    private fun fail() {
        if (closed) return
        close()
        loop.post(disconnect)
    }

    fun close() {
        closed = true
        timeout?.cancel()
        waiting.clear()
    }
}

enum class LinkState { CLOSED, CONNECTING, READY, RETRYING, PAUSED }

internal class RoomLink(
    private val loop: RoomLoop,
    private val line: Line,
    private val coach: Boolean,
    private val changed: () -> Unit,
    private val up: (Long) -> Unit,
    private val got: (Long, String) -> Unit,
    private val gone: (Long) -> Unit,
) {
    private val peers = mutableMapOf<Pipe, Long>()
    private var lastNumber = 0L
    private var attempt: Attempt? = null
    private var service: UUID? = null
    private var retry: Cancel? = null
    private var delay = 1000L
    private var foreground = true
    var state = LinkState.CLOSED
        private set
    var fault: String? = null
        private set
    val count get() = peers.size

    fun start(id: UUID) {
        service = id
        delay = 1000L
        if (foreground) connect() else status(LinkState.PAUSED)
    }

    fun active(active: Boolean) {
        if (foreground == active) return
        foreground = active
        if (service == null) return
        if (active) connect() else {
            detach(report = true)
            status(LinkState.PAUSED)
        }
    }

    fun send(number: Long, text: String) {
        peers.entries.firstOrNull { it.value == number }?.let { line.send(it.key, text) }
    }

    fun tryAnother(number: Long, skipFor: Long) {
        if (coach || number !in peers.values) return
        line.avoidCurrent(skipFor)
        attempt?.failed("Looking for the coach.")
    }

    fun stop() {
        service = null
        detach(report = false)
        status(LinkState.CLOSED)
    }

    private fun detach(report: Boolean) {
        retry?.cancel()
        attempt = null
        val old = peers.values.toList()
        peers.clear()
        line.close()
        if (report) old.forEach(gone)
    }

    private fun status(next: LinkState, problem: String? = null) {
        state = next
        fault = problem
        if (next == LinkState.READY) delay = 1000L
        changed()
    }

    private fun connect() {
        val id = service ?: return
        val current = Attempt()
        attempt = current
        if (state != LinkState.RETRYING) status(LinkState.CONNECTING)
        line.open(id, current)
    }

    private inner class Attempt : Line.Events {
        override fun ready() {
            if (attempt === this && coach) status(LinkState.READY)
        }

        override fun up(peer: Pipe) {
            if (attempt !== this || peer in peers) return
            val number = ++lastNumber
            peers[peer] = number
            status(LinkState.READY)
            this@RoomLink.up(number)
        }

        override fun got(peer: Pipe, text: String) {
            if (attempt === this) peers[peer]?.let { this@RoomLink.got(it, text) }
        }

        override fun gone(peer: Pipe) {
            if (attempt !== this) return
            this@RoomLink.gone(peers.remove(peer) ?: return)
            if (coach) changed() else failed("Connection lost. Trying again.")
        }

        override fun failed(fault: String) {
            if (attempt !== this) return
            detach(report = true)
            if (service == null || !foreground) return
            retry = loop.later(delay, ::connect)
            delay = minOf(8000L, delay * 2)
            status(LinkState.RETRYING, fault)
        }
    }
}
