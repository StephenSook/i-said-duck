package com.stephensookra.isaidduck.nearby

import java.util.UUID
import java.util.PriorityQueue

class TestLoop : RoomLoop {
    private var now = 0L
    private var order = 0L
    private class Job(val at: Long, val order: Long, val run: () -> Unit)
    private val jobs = PriorityQueue(compareBy(Job::at, Job::order))

    override fun later(ms: Long, task: () -> Unit): Cancel {
        val job = Job(now + ms, order++, task)
        jobs.add(job)
        return Cancel { jobs.remove(job) }
    }

    fun advance(ms: Long = 0) {
        val end = now + ms
        var remaining = 500000
        while (jobs.isNotEmpty() && jobs.first().at <= end) {
            check(remaining-- > 0)
            val job = jobs.remove()
            now = job.at
            job.run()
        }
        now = end
    }
}

/** Both directions use the real queues. Only delivery and the system's replies are in memory. */
class MemoryAir(private val loop: RoomLoop, var pieceSize: Int = 20) {
    private var service: UUID? = null
    private var desk: Line.Events? = null
    private val calls = mutableSetOf<Call>()

    val coach = object : Line {
        override fun open(service: UUID, events: Line.Events) {
            this@MemoryAir.service = service
            desk = events
            loop.post { events.ready() }
        }

        override fun close() {
            desk = null
            calls.toList().forEach { it.drop() }
        }
    }

    fun player() = PlayerLine()

    inner class PlayerLine : Line {
        private var current: Call? = null
        private var old: Call? = null
        var fakeFirst = false
        var unsigned: String? = null
        var avoided = 0
        var avoidedFor = 0L
        private var fake: Pipe? = null
        private var avoidedCoach = false
        private var resume: (() -> Unit)? = null

        override fun avoidCurrent(ms: Long) {
            avoided++
            avoidedFor = ms
            if (fake != null) {
                fakeFirst = false
                loop.later(ms) { fakeFirst = true }
            } else {
                avoidedCoach = true
                loop.later(ms) {
                    avoidedCoach = false
                    resume?.invoke()
                }
            }
        }

        var attempts = 0
        var sent = 0
        var stallIncoming = false
        var cutBefore: ((String) -> Boolean)? = null

        override fun open(service: UUID, events: Line.Events) {
            attempts++
            if (fakeFirst) {
                val pipe = Pipe(loop, pieceSize, { true }, {}, {})
                fake = pipe
                loop.post {
                    events.up(pipe)
                    unsigned?.let { events.got(pipe, it) }
                }
                return
            }
            if (avoidedCoach) {
                resume = { open(service, events) }
                return
            }
            val host = desk
            if (service != this@MemoryAir.service || host == null) {
                loop.post { events.failed("Trying again.") }
                return
            }
            val call = Call(this, host, events)
            calls.add(call)
            current = call
            loop.post {
                if (call in calls) {
                    host.up(call.atDesk)
                    events.up(call.atPhone)
                }
            }
        }

        override fun send(peer: Pipe, text: String) {
            sent++
            if (cutBefore?.invoke(text) == true) {
                cutBefore = null
                drop()
            } else peer.send(text)
        }

        fun drop() { current?.drop() }
        fun losePlayerEnd() {
            old = current
            current = null
            old?.losePhone()
        }
        fun releaseOldEnd() { old?.drop() }
        override fun close() {
            resume = null
            fake?.close()
            fake = null
            drop()
            current = null
        }
    }

    private inner class Call(val line: PlayerLine, val coachEvents: Line.Events, val playerEvents: Line.Events) {
        private var lost = false
        val atDesk: Pipe = Pipe(loop, pieceSize, { deliver(it, true) }, ::toCoach, ::drop)
        val atPhone: Pipe = Pipe(loop, pieceSize, { deliver(it, false) }, ::toPlayer, ::drop)
        private fun toCoach(text: String) = coachEvents.got(atDesk, text)
        private fun toPlayer(text: String) = playerEvents.got(atPhone, text)

        private fun deliver(bytes: ByteArray, incoming: Boolean): Boolean {
            loop.post {
                if (!lost && !(incoming && line.stallIncoming)) {
                    val from = if (incoming) atDesk else atPhone
                    val to = if (incoming) atPhone else atDesk
                    to.receive(bytes)
                    from.sent(true)
                }
            }
            return true
        }

        fun losePhone() {
            if (lost) return
            lost = true
            atPhone.close()
            loop.post { playerEvents.gone(atPhone) }
        }

        fun drop() {
            if (!calls.remove(this)) return
            losePhone()
            atDesk.close()
            loop.post { coachEvents.gone(atDesk) }
        }
    }
}
