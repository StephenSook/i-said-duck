package com.stephensookra.isaidduck.nearby

import kotlinx.serialization.json.*

// Compare the complete objects. The drawing model leaves out some of the signed scene.
fun mayGiveVerdict(storedRound: String?, signedRound: String?): Boolean {
    if (storedRound == null || signedRound == null) return false
    return try {
        val local = Json.parseToJsonElement(storedRound).jsonObject
        val signed = Json.parseToJsonElement(signedRound).jsonObject
        val end = signed["roundEndsAt"] as? JsonPrimitive ?: return false
        signed["scene"] is JsonObject && signed["notes"] is JsonObject &&
            !end.isString && end.double in 0.0..600.0 &&
            listOf("scene", "roundEndsAt", "notes").all { same(local[it], signed[it]) }
    } catch (_: IllegalArgumentException) {
        false
    }
}

// Rust can write 2 as 2.0. Never round a different coordinate to the nearest Double.
private fun same(a: JsonElement?, b: JsonElement?): Boolean = when {
    a is JsonObject && b is JsonObject -> a.keys == b.keys && a.keys.all { same(a[it], b[it]) }
    a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { same(a[it], b[it]) }
    a is JsonPrimitive && b is JsonPrimitive && !a.isString && !b.isString && a != b -> {
        val x = a.content.toBigDecimalOrNull()
        val y = b.content.toBigDecimalOrNull()
        x != null && y != null && x.compareTo(y) == 0
    }
    else -> a == b
}
