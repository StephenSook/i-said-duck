package com.stephensookra.isaidduck.core

import java.io.File
import java.io.FileOutputStream
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardOpenOption.READ

// How to join, lock, open and come back. Copy this. RoundTest plays whole rounds with these two classes, so it cannot go stale.
// Call everything on one thread. `send` is the app's own Bluetooth code. It may not call back in before it returns.

/** The one text a room needs to come back after the app was closed. In an app, `folder` is `context.noBackupFilesDir`. */
class RoomFile(private val folder: File) : RoomStore {
    private val file = File(folder, "room.json")
    private val next = File(folder, "room.new")
    fun text(): String? = if (file.exists()) file.readText() else null

    // The new text is on the disk before it takes the old one's place, so there is always a whole one.
    override fun save(state: String) {
        FileOutputStream(next).use {
            it.write(state.encodeToByteArray())
            it.fd.sync()
        }
        Files.move(next.toPath(), file.toPath(), ATOMIC_MOVE)
        syncFolder()
    }

    // A save that stopped halfway leaves `room.new`, and the arrow is in that one too.
    override fun clear() {
        Files.deleteIfExists(next.toPath())
        Files.deleteIfExists(file.toPath())
        syncFolder()
    }

    // The new name is in the folder, and the folder is written on its own. Without this a power cut can bring the old text back.
    private fun syncFolder() = FileChannel.open(folder.toPath(), READ).use { it.force(true) }
}

/** One player's phone. `invite` is the text of the scanned code. Keep it too, because the app needs it to come back. */
class Player(invite: String, file: RoomFile, private val send: (String) -> Unit, private val show: (PhoneState) -> Unit) {
    private val room = open(invite, file)

    // Join. Call it each time the line to the coach's device is up, also after a drop.
    fun lineIsUp() = then(room.connected())
    fun lineSays(text: String) = then(room.got(text))

    // The player compares `digits` on the screen with the ones read aloud, and taps "They match".
    fun digitsMatch() = then(room.sameDigits())

    // Each time the player lifts the finger. If the app is closed, `drawingJson` has it again.
    fun drew(draftJson: String) = then(room.draw(draftJson))

    // Lock. If `fault` says something, the arrow is not locked and the player draws again.
    fun lock(draftJson: String) = then(room.lock(draftJson))
    fun because(reasonJson: String) = then(room.reason(reasonJson))

    // Open. There is nothing to call: the arrow leaves by itself once enough phones signed the same list.
    // Only when `missing` names seats, show them, and let the player tap.
    fun everySecond() = then(room.tick())
    fun openAnyway() = then(room.openAnyway())

    // The room is over, or the player leaves. Nothing of it is left on the phone.
    fun leave() = room.end()

    /** Back into the room, or a new start when nothing can come back. Any other fault is for the player to see, and nothing is thrown away. */
    private fun open(invite: String, file: RoomFile): PhoneRoom {
        file.text()?.let { text ->
            try {
                return comeBack(invite, text, file)
            } catch (e: DuckException.CannotComeBack) {
                if (e.why != Unusable.KEY_GONE) throw e
            }
        }
        // The app may have been closed halfway through `leave`, and then a key or a text is still here.
        forgetRoom(invite, file)
        return joinRoom(invite, file)
    }

    private fun then(state: PhoneState) {
        state.send.forEach(send)
        show(state)
    }
}

/** The coach's device. A line is one connection, and each new one gets a new number. */
class CoachDesk(private val send: (Long, String) -> Unit, private val show: (CoachState) -> Unit) {
    private val room = newCoachRoom()
    val invites: List<String> = room.invites() // one code for each seat, seat 1 first

    fun lineSays(line: Long, text: String) = then(room.got(line, text))
    fun lineIsGone(line: Long) = then(room.lost(line))
    fun closeJoining() = then(room.closeJoining())
    fun startRound(roundJson: String, goalsJson: String) = then(room.startRound(roundJson, goalsJson))
    fun closeRound() = then(room.closeRound())
    fun goOn() = then(room.goOn())

    private fun then(state: CoachState) {
        state.send.forEach { send(it.line, it.text) }
        show(state)
    }
}
