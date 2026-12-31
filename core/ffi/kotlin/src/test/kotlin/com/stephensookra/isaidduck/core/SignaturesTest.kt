package com.stephensookra.isaidduck.core

import kotlinx.serialization.json.*
import java.io.File
import java.util.Base64
import kotlin.test.*

/** Android and Apple pack a signature in different ways. Between phones it is 64 raw bytes, and each must take the other's. */
class SignaturesTest {
    private val message = "A made-up message. Ein Kessel, 茶壺, 🦆.".encodeToByteArray()
    private val pretty = Json { prettyPrint = true }
    private val samples = repo.resolve("core/ffi/cases")

    /** True for the short ones: a number that starts with a zero byte is where packing goes wrong. */
    private fun short(raw: ByteArray) = raw[0] == 0.toByte() || raw[32] == 0.toByte()

    @Test
    fun `our own signatures are 64 raw bytes and pass`() {
        val key = SystemTools.newKey()
        var (tries, short) = 0 to 0
        // About one in 128 is short. A fixed 1,000 finds none once in 2,500 runs, so go on until one comes.
        while (tries < 1_000 || (short == 0 && tries < 20_000)) {
            tries++
            val signature = key.sign(message)
            assertEquals(64, signature.size)
            assertContentEquals(signature, rawOf(derOf(signature)))
            assertTrue(SystemTools.verify(key.publicKey(), message, signature))
            if (short(signature)) short++
        }
        assertTrue(short > 0, "no signature had a short number, so this proves too little")
    }

    /** Here it is a stand-in in memory. Android's own key store was tried in an emulator. */
    @Test
    fun `a kept key is the same one until it is forgotten`() {
        val name = "duck-test"
        assertNull(SystemTools.keptKey(name))
        val first = SystemTools.newKeptKey(name)
        val again = SystemTools.keptKey(name)!!
        assertContentEquals(first.publicKey(), again.publicKey())
        assertTrue(SystemTools.verify(first.publicKey(), message, again.sign(message)))
        val next = SystemTools.newKeptKey(name)
        assertFalse(first.publicKey().contentEquals(next.publicKey()))
        assertContentEquals(next.publicKey(), SystemTools.keptKey(name)!!.publicKey())
        repeat(2) { SystemTools.forgetKey(name) }
        assertNull(SystemTools.keptKey(name))
    }

    @Test
    fun `anything wrong is a no and never an error`() {
        val key = SystemTools.newKey()
        val (public, good) = key.publicKey() to key.sign(message)
        fun ByteArray.with(at: Int) = copyOf().also { it[at] = (it[at] + 1).toByte() }
        assertTrue(public.size == 65 && public[0] == 4.toByte())
        assertFalse(SystemTools.verify(public, message.with(0), good))
        assertFalse(SystemTools.verify(public, message, good.with(63)))
        assertFalse(SystemTools.verify(SystemTools.newKey().publicKey(), message, good))
        assertFalse(SystemTools.verify(public.with(64), message, good), "a key that is not on the curve")
        assertFalse(SystemTools.verify(ByteArray(65), message, good))
        assertFalse(SystemTools.verify(public, message, ByteArray(64)))
        assertFalse(SystemTools.verify(public, message, ByteArray(64) { -1 }))
        assertFalse(SystemTools.verify(public, message, good.copyOf(63)))
        assertFalse(SystemTools.verify(public, message, derOf(good)))
    }

    /** `samples` holds signatures that a real Mac and a real Java made. Each system reads both files. */
    private fun check(name: String) {
        val file = json(samples.resolve(name).readText()).jsonObject
        assertEquals(JsonPrimitive(true), file["madeUp"])
        fun JsonElement.bytes() = Base64.getUrlDecoder().decode(jsonPrimitive.content)
        val signatures = file.getValue("signatures").jsonArray.map { it.bytes() }
        assertTrue(signatures.size >= 10 && signatures.any(::short), "$name has too few, or none with a short number")
        for (signature in signatures) {
            assertEquals(64, signature.size)
            assertTrue(SystemTools.verify(file.getValue("signer").bytes(), file.text("message").encodeToByteArray(), signature))
            assertFalse(SystemTools.verify(file.getValue("signer").bytes(), "another message".encodeToByteArray(), signature))
        }
    }

    @Test
    fun `signatures from Java pass`() = check("signatures-kotlin.json")

    @Test
    fun `signatures from Apple pass`() = check("signatures-swift.json")

    /** Writes signatures-kotlin.json into the folder DUCK_SIGNATURES_TO names. Does nothing without it. */
    @Test
    fun `write new samples when asked`() {
        val folder = System.getenv("DUCK_SIGNATURES_TO") ?: return
        val key = SystemTools.newKey()
        val all = List(8) { key.sign(message) } + generateSequence { key.sign(message) }.filter(::short).take(4)
        fun text(bytes: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        val file = buildJsonObject {
            put("madeUp", true)
            put("about", "Made by SystemTools.kt on Java, with a key that is gone. The last four have a number that starts with a zero byte.")
            put("message", message.decodeToString())
            put("signer", text(key.publicKey()))
            putJsonArray("signatures") { all.forEach { add(text(it)) } }
        }
        File(folder, "signatures-kotlin.json").writeText(pretty.encodeToString(JsonElement.serializer(), file) + "\n")
    }
}
