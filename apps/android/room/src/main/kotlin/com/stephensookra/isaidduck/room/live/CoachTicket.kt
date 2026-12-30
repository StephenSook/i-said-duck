package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.Seat
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
class CoachDraft(val round: String, val scene: String, val words: String,
    val goals: List<com.stephensookra.isaidduck.room.Goal>)

internal val ticketCode = Regex("[a-zA-Z0-9_-]{22}")

@Serializable
class CoachTicket(
    private val origin: String, private val roomId: String, val coachToken: String,
    private val seatCodes: List<String>, val savedAt: Long, val match: Boolean = false,
    private val screenCode: String? = null,
    // The list holds team names and counts, so it is never written to the phone.
    @kotlinx.serialization.Transient val choices: List<CoachPage.Choice> = emptyList(),
    val taken: Set<Int> = emptySet(),
    @kotlinx.serialization.SerialName("draft") private var savedDraft: CoachDraft? = null,
    private val offered: Set<Int>? = null,
) {
    init {
        if (match) savedDraft = null
        val keys = seatCodes + roomId + coachToken + listOfNotNull(screenCode)
        require(seatCodes.size == 5 && keys.distinct().size == keys.size && keys.all(ticketCode::matches))
        require(appInvite(url(seatCodes.first()), origin) != null)
    }

    internal fun containsCode(value: String) =
        value == roomId || value == coachToken || value == screenCode || value in seatCodes

    val draft get() = savedDraft
    val invite get() = Invite(origin, roomId, "", false)
    val screenLink get() = screenCode?.let { "$origin/screen#$roomId.$it" }
    fun valid(site: String, now: Long) = origin == site.removeSuffix("/") && now - savedAt < 86_400_000L
    fun withMatch() = CoachTicket(origin, roomId, coachToken, seatCodes, savedAt, true, screenCode, choices, taken, offered = offered)
    fun withDraft(value: CoachDraft?) =
        CoachTicket(origin, roomId, coachToken, seatCodes, savedAt, match, screenCode, choices, taken, value, offered)
    fun withLobby(list: List<CoachPage.Choice>, seats: Set<Int>) =
        CoachTicket(origin, roomId, coachToken, seatCodes, savedAt, match, screenCode, list, seats, offered = offered)
    fun withSeats(seats: List<View.Lobby.Place>, habits: List<CoachPage.Choice> = choices): CoachTicket {
        val codes = seatCodes.toMutableList()
        val shown = offered?.toMutableSet()
        for (place in seats) {
            val index = place.seat.number - 1
            val code = place.code ?: continue
            if (code == codes[index]) continue
            if (!ticketCode.matches(code) || containsCode(code) || code in codes) {
                shown?.add(place.seat.number)
                continue
            }
            codes[index] = code
            shown?.remove(place.seat.number)
        }
        val joined = seats.filter { it.joined }.map { it.seat.number }.toSet()
        return CoachTicket(origin, roomId, coachToken, codes, savedAt, match, screenCode, habits, joined, draft, shown)
    }

    fun offering(number: Int) = CoachTicket(origin, roomId, coachToken, seatCodes, savedAt, match,
        screenCode, choices, taken, draft, offered?.plus(number))

    // Older rooms have no record of which links were shown before the pick.
    val unused get() = Seat.all.filter { offered != null && it.number !in offered && it.number !in taken }
        .map { View.Lobby.Place(it, false, seatCodes[it.number - 1]) }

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
                return CoachTicket(site.removeSuffix("/"), roomId, coachToken, seatCodes, now, screenCode = screenCode, offered = emptySet())
            }
        }
    }
}
