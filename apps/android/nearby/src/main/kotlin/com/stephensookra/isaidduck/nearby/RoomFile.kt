package com.stephensookra.isaidduck.nearby

import com.stephensookra.isaidduck.core.RoomStore
import com.stephensookra.isaidduck.core.ToolException
import java.io.File
import java.io.FileOutputStream
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardOpenOption.READ
import kotlinx.serialization.json.*

class SavedRoom(val invite: String, val text: String)

interface RoomStorage {
    fun read(): SavedRoom?
    fun save(invite: String, text: String)
    fun clear()
}

internal fun RoomStorage.store(invite: String): RoomStore = object : RoomStore {
    override fun save(state: String) = storeStep { this@store.save(invite, state) }
    override fun clear() = storeStep { this@store.clear() }

    private fun storeStep(action: () -> Unit) {
        try {
            action()
        } catch (_: Exception) {
            throw ToolException.Failed("Could not write the room file.")
        }
    }
}

class RoomFile(private val folder: File) : RoomStorage {
    private val file = File(folder, "nearby.json")
    private val next = File(folder, "nearby.new")

    fun exists() = !Files.notExists(file.toPath())

    override fun read(): SavedRoom? {
        if (Files.notExists(file.toPath())) return null
        val saved = Json.parseToJsonElement(file.readBytes().decodeToString(throwOnInvalidSequence = true)).jsonObject
        return SavedRoom(saved.getValue("invite").jsonPrimitive.content, saved.getValue("text").jsonPrimitive.content)
    }

    override fun save(invite: String, text: String) {
        val saved = buildJsonObject {
            put("invite", invite)
            put("text", text)
        }
        try {
            FileOutputStream(next).use {
                it.write(saved.toString().encodeToByteArray())
                it.fd.sync()
            }
            Files.move(next.toPath(), file.toPath(), ATOMIC_MOVE)
            syncFolder()
        } finally {
            Files.deleteIfExists(next.toPath())
        }
    }

    override fun clear() {
        Files.deleteIfExists(next.toPath())
        Files.deleteIfExists(file.toPath())
        syncFolder()
    }

    // The new name is in the folder, and the folder is written on its own. Without this a power cut can bring the old text back.
    private fun syncFolder() = FileChannel.open(folder.toPath(), READ).use { it.force(true) }
}
