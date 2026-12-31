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
    val taken: Set<Int> = emptySet(),
    @kotlinx.serialization.SerialName("draft") private var savedDraft: CoachDraft? = null,
    private val offered: Set<Int>? = null,
    private val replaced: Set<Int> = emptySet(),
    private val unavailable: Set<Int> = emptySet(),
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

    private fun copy(
        codes: List<String> = seatCodes, match: Boolean = this.match,
        taken: Set<Int> = this.taken, draft: CoachDraft? = this.draft, offered: Set<Int>? = this.offered,
        replaced: Set<Int> = this.replaced, unavailable: Set<Int> = this.unavailable,
    ) = CoachTicket(origin, roomId, coachToken, codes, savedAt, match, screenCode, taken, draft, offered, replaced, unavailable)

    fun withMatch() = copy(match = true)
    fun withDraft(value: CoachDraft?) = copy(draft = value)
    fun withTaken(seats: Set<Int>) = copy(taken = seats, replaced = replaced - seats, unavailable = unavailable + seats)

    fun withSeats(seats: List<View.Lobby.Place>): CoachTicket {
        val blocked = unavailable.toMutableSet()
        for (place in seats) {
            val n = place.seat.number
            if (place.code == seatCodes[n - 1]) blocked.remove(n)
            else if (place.code != null || n !in replaced) blocked.add(n)
        }
        return copy(unavailable = blocked).withTaken(seats.filter { it.joined }.map { it.seat.number }.toSet())
    }

    // Retire the old invite before sending. The line can drop after the room changes it.
    fun replacing(seat: Seat, code: String?): CoachTicket {
        val n = seat.number
        if (code == null || !ticketCode.matches(code) || containsCode(code)) {
            return copy(replaced = replaced - n, unavailable = unavailable + n)
        }
        val codes = seatCodes.toMutableList()
        codes[n - 1] = code
        return copy(codes = codes, taken = taken - n, offered = offered?.minus(n),
            replaced = replaced + n, unavailable = unavailable - n)
    }

    fun offering(number: Int) = copy(offered = offered?.plus(number))

    /** Only the lobby and the writing page hear who joins. After that a new code may be used already. */
    fun mayBeTaken(seat: Seat) = seat.number in replaced

    val available get() = Seat.all.filter { it.number !in taken && it.number !in unavailable }
        .map { View.Lobby.Place(it, false, seatCodes[it.number - 1]) }
    val unused get() = available.filter { it.seat.number in replaced || offered?.contains(it.seat.number) == false }

    private fun url(code: String) = "$origin/play#$roomId.$code"
    private fun code(place: View.Lobby.Place): String? {
        val number = place.seat.number
        if (place.joined || number in taken || number in unavailable) return null
        return seatCodes[number - 1].takeIf { it == place.code || (place.code == null && number in replaced) }
    }
    fun link(place: View.Lobby.Place) = code(place)?.let(::url)
    fun spokenCode(place: View.Lobby.Place) = code(place)?.toList()?.joinToString(" ")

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
