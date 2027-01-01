package com.stephensookra.isaidduck.room.live

/** An exact origin and the two base64url values from /play#room.code. */
class Invite internal constructor(val origin: String, val room: String, val code: String, val local: Boolean) {
    val playerLink get() = "$origin/play#$room.$code"
    val socket get() = origin.replaceFirst("http", "ws") + "/api/rooms/$room/socket"
}

private val link = Regex("""(https?://([a-zA-Z0-9.-]+)(?::([0-9]{1,5}))?)/play(?:\?via=nfc)?#([a-zA-Z0-9_-]{22})\.([a-zA-Z0-9_-]{22})""")

private val codes = Regex("""#?([a-zA-Z0-9_-]{22})(?:\.|\s+|\s*-\s*)([a-zA-Z0-9_-]{22})""")

fun invite(text: String, site: String, debug: Boolean): Invite? {
    val input = text.trim()
    val url = codes.matchEntire(input)?.let {
        val [room, code] = it.destructured
        "${site.removeSuffix("/")}/play#$room.$code"
    } ?: input
    return playerInvite(url, site, debug)
}

private fun playerInvite(url: String, site: String, debug: Boolean): Invite? {
    val [origin, host, port, room, code] = link.matchEntire(url)?.destructured ?: return null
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
    playerInvite(text, site, debug = false)
