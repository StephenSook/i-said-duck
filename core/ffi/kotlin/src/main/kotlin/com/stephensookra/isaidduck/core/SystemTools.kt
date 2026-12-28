package com.stephensookra.isaidduck.core

import java.math.BigInteger
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.X509EncodedKeySpec

// Hashing, signing and random bytes from the system. None of the crypto is ours. What is ours is the packing: Java packs a
// signature as DER and a key as X.509, and the room sends 64 and 65 raw bytes, the way Apple gives them.
// An app cannot reach any of this. Only the core asks for a signature.

internal object SystemTools : DeviceTools {
    override fun newKey(): RoomKey = SystemKey()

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

/** One room's key pair. It lives in memory only, and is gone when the room is. */
private class SystemKey : RoomKey {
    private val pair = KeyPairGenerator.getInstance("EC").run {
        initialize(ECGenParameterSpec("secp256r1"))
        generateKeyPair()
    }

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
