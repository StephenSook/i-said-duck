package com.stephensookra.isaidduck.core

import kotlinx.serialization.json.*
import java.io.File

// These tests read the same files the website and the Rust core read. There is no copy to drift.
val repo = File(System.getProperty("repo"))

fun json(text: String): JsonElement = Json.parseToJsonElement(text)
fun example(name: String): JsonObject = json(repo.resolve("contracts/fixtures/$name").readText()).jsonObject
    .also { check(it["madeUp"] == JsonPrimitive(true)) { "$name must say it is made up" } }

/** JavaScript has one kind of number, so 5 and 5.0 are the same. */
fun same(value: JsonElement): JsonElement = when (value) {
    is JsonObject -> JsonObject(value.mapValues { same(it.value) })
    is JsonArray -> JsonArray(value.map(::same))
    is JsonPrimitive -> if (value.isString) value else value.doubleOrNull?.let(::JsonPrimitive) ?: value
}

fun JsonObject.text(name: String) = getValue(name).jsonPrimitive.content
fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
