package com.stephensookra.isaidduck.room.live

/** An exact origin and the two base64url values from /play#room.code. */
class Invite internal constructor(val origin: String, val room: String, val code: String, val local: Boolean) {
    val socket get() = origin.replaceFirst("http", "ws") + "/api/rooms/$room/socket"
}

private val link = Regex("""(https?://([a-zA-Z0-9.-]+)(?::([0-9]{1,5}))?)/play#([a-zA-Z0-9_-]{22})\.([a-zA-Z0-9_-]{22})""")

fun invite(text: String, site: String, debug: Boolean): Invite? {
    val [origin, host, port, room, code] = link.matchEntire(text.trim())?.destructured ?: return null
    if (port.isNotEmpty() && port.toInt() !in 1..65535) return null
    val local = debug && localHost(host)
    if (!local && !(origin.startsWith("https://") && origin == site.removeSuffix("/"))) return null
    return Invite(origin, room, code, local)
}

// Do not resolve arbitrary names or accept abbreviated, octal or hex addresses.
private fun localHost(host: String): Boolean {
    if (host == "localhost" || host == "127.0.0.1") return true
    val parts = host.split('.')
    if (parts.size != 4 || parts.any { it.toIntOrNull() !in 0..255 || it.toInt().toString() != it }) return false
    val [a, b] = parts
    return a == "10" || (a == "172" && b.toInt() in 16..31) || (a == "192" && b == "168")
}

// App links never get the debug paste field's local-network exception.
fun appInvite(text: String, site: String): Invite? =
    if (text == text.trim()) invite(text, site, debug = false) else null
