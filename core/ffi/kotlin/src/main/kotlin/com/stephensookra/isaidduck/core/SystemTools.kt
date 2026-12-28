package com.stephensookra.isaidduck.core

import java.math.BigInteger
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.AlgorithmParameterSpec
import java.security.spec.ECGenParameterSpec
import java.security.spec.X509EncodedKeySpec
import java.util.concurrent.ConcurrentHashMap

// Hashing, signing and random bytes from the system. None of the crypto is ours. What is ours is the packing: Java packs a
// signature as DER and a key as X.509, and the room sends 64 and 65 raw bytes, the way Apple gives them.
// An app cannot reach any of this. Only the core asks for a signature.

internal object SystemTools : DeviceTools {
    private val kept: KeptKeys = if (System.getProperty("java.vm.name") == "Dalvik") AndroidKeys else DesktopKeys

    override fun newKey(): RoomKey = SystemKey(newPair())
    override fun newKeptKey(name: String): RoomKey = SystemKey(kept.make(name))
    override fun keptKey(name: String): RoomKey? = kept.find(name)?.let(::SystemKey)
    override fun forgetKey(name: String) = kept.forget(name)

    override fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)

    /** False for anything wrong, also for a key that is not on the curve. A stranger sends these, so nothing here may stop the room. */
    override fun verify(key: ByteArray, bytes: ByteArray, signature: ByteArray): Boolean = try {
        val public = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(KEY_START + key))
        Signature.getInstance(SIGNING).run {
            initVerify(public)
            update(bytes)
            verify(derOf(signature))
        }
    } catch (_: GeneralSecurityException) {
        false
    } catch (_: RuntimeException) {
        false
    }

    override fun random(count: Int): ByteArray = ByteArray(count).also(SecureRandom()::nextBytes)
}

private val P256 = ECGenParameterSpec("secp256r1")
private fun newPair(): KeyPair = KeyPairGenerator.getInstance("EC").run {
    initialize(P256)
    generateKeyPair()
}

private interface KeptKeys {
    fun make(name: String): KeyPair
    fun find(name: String): KeyPair?
    fun forget(name: String)
}

/** Android's key store. It signs, and gives the private half to nobody, not even to this app. It is not in any backup. */
private object AndroidKeys : KeptKeys {
    private const val STORE = "AndroidKeyStore"
    private const val PURPOSE_SIGN = 4
    private val store get() = KeyStore.getInstance(STORE).apply { load(null) }

    override fun make(name: String): KeyPair = KeyPairGenerator.getInstance("EC", STORE).run {
        initialize(wanted(name))
        generateKeyPair()
    }
    override fun find(name: String): KeyPair? = store.run {
        val private = getKey(name, null) as? PrivateKey ?: return null
        KeyPair(getCertificate(name).publicKey, private)
    }
    override fun forget(name: String) = store.deleteEntry(name)

    /** KeyGenParameterSpec, by name, because this module builds and tests without Android. */
    private fun wanted(name: String): AlgorithmParameterSpec {
        val type = Class.forName("android.security.keystore.KeyGenParameterSpec\$Builder")
        val builder = type.getConstructor(String::class.java, Int::class.javaPrimitiveType).newInstance(name, PURPOSE_SIGN)
        type.getMethod("setAlgorithmParameterSpec", AlgorithmParameterSpec::class.java).invoke(builder, P256)
        type.getMethod("setDigests", Array<String>::class.java).invoke(builder, arrayOf("SHA-256"))
        return type.getMethod("build").invoke(builder) as AlgorithmParameterSpec
    }
}

/** For the tests on a computer. It lasts as long as the program, which is enough to close a room and come back. */
private object DesktopKeys : KeptKeys {
    private val all = ConcurrentHashMap<String, KeyPair>()
    override fun make(name: String) = newPair().also { all[name] = it }
    override fun find(name: String) = all[name]
    override fun forget(name: String) { all.remove(name) }
}

private class SystemKey(private val pair: KeyPair) : RoomKey {
    override fun publicKey(): ByteArray {
        val packed = pair.public.encoded
        check(packed.size == KEY_START.size + 65 && packed.copyOf(KEY_START.size).contentEquals(KEY_START)) { "This is not a P-256 key" }
        return packed.copyOfRange(KEY_START.size, packed.size)
    }

    override fun sign(bytes: ByteArray): ByteArray = Signature.getInstance(SIGNING).run {
        initSign(pair.private)
        update(bytes)
        rawOf(sign())
    }
}

private const val SIGNING = "SHA256withECDSA"

/** What X.509 puts in front of the 65 bytes of every P-256 key. */
private val KEY_START = "3059301306072a8648ce3d020106082a8648ce3d030107034200".chunked(2).map { it.toInt(16).toByte() }.toByteArray()

/** DER is 30, length, then 02, length, r and 02, length, s. Each number has no spare zeros, and one zero in front if it would look negative. */
internal fun rawOf(der: ByteArray): ByteArray {
    val raw = ByteArray(64)
    var at = 2
    for (half in 1..2) {
        val length = der[at + 1].toInt()
        val number = der.copyOfRange(at + 2, at + 2 + length).dropWhile { it == 0.toByte() }.toByteArray()
        number.copyInto(raw, half * 32 - number.size)
        at += 2 + length
    }
    check(der[0] == 0x30.toByte() && at == der.size) { "This is not a signature" }
    return raw
}

internal fun derOf(raw: ByteArray): ByteArray {
    require(raw.size == 64)
    val body = listOf(raw.copyOf(32), raw.copyOfRange(32, 64)).map { BigInteger(1, it).toByteArray() }
        .fold(byteArrayOf()) { all, number -> all + byteArrayOf(2, number.size.toByte()) + number }
    return byteArrayOf(0x30, body.size.toByte()) + body
}
