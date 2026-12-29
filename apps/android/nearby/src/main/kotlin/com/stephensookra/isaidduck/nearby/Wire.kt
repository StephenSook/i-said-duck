package com.stephensookra.isaidduck.nearby

import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID

private const val PREFIX = "isaidduck-nearby:"
internal const val LIMIT = 262144
val TO_COACH: UUID = UUID.fromString("6b1f0c52-3d0e-4c8b-9a57-2e8f4d61a0b1")
val TO_PLAYER: UUID = UUID.fromString("6b1f0c52-3d0e-4c8b-9a57-2e8f4d61a0b2")

class BadCode(message: String = "Scan the code for your seat again.") : Exception(message)

fun writeCode(invite: String): String =
    PREFIX + "1:" + Base64.getUrlEncoder().withoutPadding().encodeToString(invite.encodeToByteArray())

fun readCode(input: String): String {
    val code = input.trim()
    if (code.length > LIMIT || !code.startsWith(PREFIX)) throw BadCode()
    val version = code.removePrefix(PREFIX).substringBefore(':', "")
    if (version.isEmpty() || version.any { it !in '0'..'9' }) throw BadCode()
    if (version != "1") throw BadCode("This code is from another version of the app.")
    try {
        val bytes = Base64.getUrlDecoder().decode(code.substring(PREFIX.length + 2))
        val invite = bytes.decodeToString(throwOnInvalidSequence = true)
        if (invite.isEmpty() || writeCode(invite) != code) throw BadCode()
        return invite
    } catch (_: IllegalArgumentException) {
        throw BadCode()
    } catch (_: CharacterCodingException) {
        throw BadCode()
    }
}

fun serviceId(room: String): UUID {
    val bytes = MessageDigest.getInstance("SHA-256").digest("duck-nearby-1:$room".encodeToByteArray())
    bytes[6] = (bytes[6].toInt() and 15 or 128).toByte()
    bytes[8] = (bytes[8].toInt() and 63 or 128).toByte()
    return ByteBuffer.wrap(bytes).run { UUID(getLong(), getLong()) }
}

internal fun frame(text: String): ByteArray {
    val bytes = text.encodeToByteArray(throwOnInvalidSequence = true)
    require(bytes.size in 1..LIMIT)
    return ByteBuffer.allocate(4 + bytes.size).putInt(bytes.size).put(bytes).array()
}

/** False ends this connection, including any bytes after the bad message. */
class MessageBuffer {
    private val header = ByteBuffer.allocate(4)
    private var part = header
    private var broken = false

    fun take(piece: ByteArray, got: (String) -> Unit): Boolean {
        if (broken) return false
        var offset = 0
        while (offset < piece.size) {
            val count = minOf(part.remaining(), piece.size - offset)
            part.put(piece, offset, count)
            offset += count
            if (part.hasRemaining()) continue
            if (part === header) {
                val size = header.getInt(0)
                if (size !in 1..LIMIT) return fail()
                part = ByteBuffer.allocate(size)
            } else {
                val text = try {
                    part.array().decodeToString(throwOnInvalidSequence = true)
                } catch (_: CharacterCodingException) {
                    return fail()
                }
                header.clear()
                part = header
                got(text)
            }
        }
        return true
    }

    private fun fail(): Boolean {
        broken = true
        return false
    }
}
