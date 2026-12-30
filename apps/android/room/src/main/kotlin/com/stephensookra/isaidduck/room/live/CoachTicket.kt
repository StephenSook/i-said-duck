package com.stephensookra.isaidduck.room.live

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

internal val ticketCode = Regex("[a-zA-Z0-9_-]{22}")

@Serializable
class CoachTicket(
    private val origin: String, private val roomId: String, val coachToken: String,
    private val seatCodes: List<String>, private val savedAt: Long, val match: Boolean = false,
    private val screenCode: String? = null,
) {
    init {
        val keys = seatCodes + roomId + coachToken + listOfNotNull(screenCode)
        require(seatCodes.size == 5 && keys.distinct().size == keys.size && keys.all(ticketCode::matches))
        require(appInvite(url(seatCodes.first()), origin) != null)
    }

    internal fun containsCode(value: String) =
        value == roomId || value == coachToken || value == screenCode || value in seatCodes

    val invite get() = Invite(origin, roomId, "", false)
    val screenLink get() = screenCode?.let { "$origin/screen#$roomId.$it" }
    fun valid(site: String, now: Long) = origin == site.removeSuffix("/") && now - savedAt in 0L until 86_400_000L
    fun withMatch() = CoachTicket(origin, roomId, coachToken, seatCodes, savedAt, true, screenCode)
    private fun url(code: String) = "$origin/play#$roomId.$code"
    fun link(place: View.Lobby.Place): String? {
        val code = seatCodes[place.seat.number - 1]
        return if (!place.joined && code == place.code) url(code) else null
    }

    @Serializable
    private class Created(val roomId: String, val coachToken: String, val screenCode: String, val seatCodes: List<String>)

    companion object {
        fun created(site: String, body: String, now: Long): CoachTicket {
            val reply = Json.decodeFromString<Created>(body)
            with(reply) {
                require(ticketCode.matches(screenCode) && screenCode !in seatCodes + roomId + coachToken)
                return CoachTicket(site.removeSuffix("/"), roomId, coachToken, seatCodes, now, screenCode = screenCode)
            }
        }
    }
}
