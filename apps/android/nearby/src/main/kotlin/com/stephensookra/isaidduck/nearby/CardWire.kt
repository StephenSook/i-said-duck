package com.stephensookra.isaidduck.nearby

import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import kotlinx.serialization.json.*

data class NearbyCard(val text: String, val personal: List<String>) {
    init { require(text.isNotEmpty() && personal.size == 5) }
}

// The signed round ID names this round's card key. Older coaches use a UUID
// and older players never ask for a card, so neither gets a new frame.
internal class CardKey {
    private val key = KeyPairGenerator.getInstance("EC").apply {
        initialize(ECGenParameterSpec("secp256r1"))
    }.generateKeyPair()
    val id = fingerprint(key.public.encoded)

    fun sign(card: NearbyCard): String {
        val data = buildJsonObject {
            put("madeUp", true)
            put("text", card.text)
            put("personal", JsonArray(card.personal.map { JsonPrimitive(it) }))
        }.toString().encodeToByteArray()
        val signature = Signature.getInstance("SHA256withECDSA").run {
            initSign(key.private)
            update(data)
            sign()
        }
        return VERSION + listOf(key.public.encoded, signature, data).joinToString(":") {
            Base64.getEncoder().encodeToString(it)
        }
    }

    companion object {
        const val PREFIX = "isaidduck-card:"
        private const val VERSION = PREFIX + "1:"

        private fun fingerprint(bytes: ByteArray) = "card1-" + Base64.getUrlEncoder().withoutPadding()
            .encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes))

        fun request(round: String) = if (round.startsWith("card1-") && round.length == 49) VERSION + round else null

        fun read(packet: String, round: String): NearbyCard? {
            if (!packet.startsWith(VERSION) || packet.length > 32768) return null
            return runCatching {
                val parts = packet.removePrefix(VERSION).split(':', limit = 4)
                require(parts.size == 3)
                val [bytes, signature, data] = parts.map { Base64.getDecoder().decode(it) }
                require(fingerprint(bytes) == round)
                val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(bytes))
                val check = Signature.getInstance("SHA256withECDSA")
                check.initVerify(key)
                check.update(data)
                require(check.verify(signature))
                val body = Json.parseToJsonElement(data.decodeToString(throwOnInvalidSequence = true)).jsonObject
                require(body["madeUp"] == JsonPrimitive(true))
                fun string(value: JsonElement) = value.jsonPrimitive.also { require(it.isString) }.content
                NearbyCard(string(body.getValue("text")), body.getValue("personal").jsonArray.map(::string))
            }.getOrNull()
        }
    }
}
