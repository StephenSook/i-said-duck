package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.CoachReading
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.LastLine
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.madeUp
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import kotlin.test.*

class OnlineCoachTest {
    private lateinit var events: Events
    private var wall = MATCH_ENDS - 1
    private val sent = mutableListOf<String>()
    private val timers = mutableMapOf<Long, () -> Unit>()
    private fun after(ms: Long, run: () -> Unit): Cancel {
        timers[ms] = run
        return { timers.remove(ms) }
    }
    private val desk = LiveSeat("", ::after, {
        events = it
        object : Line {
            override fun send(text: String) = sent.add(text)
            override fun close() {}
        }
    }, coachToken = "made-up-token-3", packedMaps = setOf("Teapot"), now = { wall })

    private fun join() {
        desk.start()
        events.open()
        events.message(fixture("welcome").replace("\"role\":3", "\"role\":\"coach\""))
        assertEquals(1, sent.size)
    }

    private val sealed = java.time.LocalDateTime.of(2026, 12, 31, 17, 42, 10).toInstant(java.time.ZoneOffset.UTC)
    private fun waitingMessage(goals: List<Pair<String, String>>, sealHash: String = "0".repeat(11) + "1" + "0".repeat(52)): String {
        val message = Json.parseToJsonElement(fixture("view-coach-waiting")).jsonObject
        val view = message.getValue("view").jsonObject
        val round = view.getValue("round").jsonObject + mapOf(
            "sealedAt" to JsonPrimitive(sealed.toString().replace("Z", ".000Z")), "sealHash" to JsonPrimitive(sealHash),
        )
        val marks = JsonArray(goals.map { (how, who) ->
            buildJsonObject { put("how", how); put("who", who); put("grade", "best") }
        })
        val waiting = JsonObject(view + mapOf("round" to JsonObject(round), "goals" to marks))
        return JsonObject(message + ("view" to waiting)).toString()
    }

    // madeUp: true
    @Test fun coachReadsThePrivateReplyAndIgnoresExtraMessages() {
        join()
        events.message(fixture("view-lobby-coach"))
        val before = desk.state
        events.message("""{"type":"future"}""")
        events.message(fixture("reply", "new-code"))
        assertTrue(desk.state === before)
        assertNotNull(coachReply(fixture("reply", "new-code")))
    }

    @Test fun writingListsNumbersAndOnlyCurrentChoices() {
        join()
        val pick = CoachAction.Pick("made-up-habit-1")
        events.message(fixture("view-lobby-coach"))
        events.message(fixture("view-writing"))
        assertFalse(pick.fits(desk.state, wall))
        assertTrue(desk.state.coachSeats == null && desk.state.coachHabits == null)
        val writing = fixture("view-writing-seats", "new-code")
        events.message(writing)
        assertFalse(pick.fits(desk.state, wall)) // It is open already.
        events.message(writing.replace("\"habitId\":\"made-up-habit-1\"", "\"habitId\":\"made-up-habit-0\""))
        assertTrue(pick.fits(desk.state, wall))
        assertFalse(CoachAction.Pick("missing").fits(desk.state, wall))
        assertEquals(setOf(1, 2, 4), desk.state.coachSeats)
        events.message(writing.replace("[1,2,4]", "[]"))
        assertEquals(0, desk.state.coachSeats?.size)
    }

    @Test fun lobbyMayHaveNoCodeAndLaterPagesDoNotReportJoins() {
        join()
        val seats = Seat.all.map { View.Lobby.Place(it, it.number == 1, null) }
        events.message("""{"type":"view","view":{"phase":"lobby","seats":${Json.encodeToString(seats)},"habits":[]}}""")
        assertEquals(setOf(1), desk.state.coachSeats)
        for (name in listOf("view-coach-waiting", "view-revealed")) {
            events.message(fixture(name))
            assertTrue(desk.state.coachSeats == null && desk.state.coachHabits == null)
        }
    }

    @Test fun aPlayerWhoJoinsDoesNotEndTheCoachsWait() {
        join()
        val writing = fixture("view-writing-seats", "new-code")
        val old = writing.replace("\"habitId\":\"made-up-habit-1\"", "\"habitId\":\"made-up-habit-0\"")
        assertNotEquals(writing, old)
        events.message(old)
        desk.command(CoachAction.Pick("made-up-habit-1"))
        events.message(old.replace("[1,2,4]", "[1,2,3,4]"))
        assertTrue(desk.state.sending && desk.state.coachSeats == setOf(1, 2, 3, 4))
        sent.clear()
        val seal = CoachAction.Seal("made-up-round-1", "Wait here.", listOf(Goal.OneClears))
        desk.command(seal)
        assertTrue(sent.isEmpty())
        events.message(writing)
        assertFalse(desk.state.sending)
        desk.command(seal)
        assertEquals(1, sent.size)
        events.message(writing.replace("[1,2,4]", "[1,2,3,4]"))
        assertTrue(desk.state.sending)
        events.message(fixture("view-coach-waiting"))
        assertFalse(desk.state.sending)
    }

    @Test fun aLostHabitChangeEndsWithTheNewLine() {
        join()
        val old = fixture("view-writing-seats", "new-code").replace("\"habitId\":\"made-up-habit-1\"", "\"habitId\":\"made-up-habit-0\"")
        val pick = CoachAction.Pick("made-up-habit-1")
        events.message(old)
        desk.command(pick)
        assertTrue(desk.state.sending)
        events.lost()
        sent.clear()
        join()
        events.message(old)
        assertFalse(desk.state.sending)
        desk.command(pick)
        assertEquals(2, sent.size)
    }

    @Test fun onlyTheRequestedReplyEndsTheWait() {
        join()
        val action = CoachAction.NewCode(Seat(3))
        val ask = Json.parseToJsonElement(fixture("ask", "new-code"))
        val reply = fixture("reply", "new-code")
        for (page in listOf(fixture("view-lobby-coach"), fixture("view-writing-seats", "new-code"),
                fixture("view-coach-waiting"), fixture("view-revealed"))) {
            events.message(page)
            sent.clear()
            desk.command(action)
            events.message(page)
            events.message(reply.replace("\"seat\":3", "\"seat\":2"))
            events.message(reply.replaceFirst("{", """{"roomId":"other","""))
            desk.command(action)
            assertTrue(desk.state.sending && 5000L in timers)
            assertTrue(sent.size == 1 && Json.parseToJsonElement(sent.single()) == ask)
            events.message(reply)
            assertTrue(!desk.state.sending && desk.state.status == Status.Online)
        }
    }

    @Test fun lostReplyNeedsAnotherPressOnTheNewLine() {
        join()
        val page = fixture("view-coach-waiting")
        events.message(page)
        val old = events
        val action = CoachAction.NewCode(Seat(3))
        desk.command(action)
        assertTrue(desk.state.sending)
        events.lost()
        sent.clear()
        join()
        events.message(page)
        assertFalse(desk.state.sending)
        assertEquals(1, sent.size)
        desk.command(action)
        old.message(fixture("reply", "new-code"))
        assertTrue(desk.state.sending)
        events.message(fixture("reply", "new-code"))
        assertFalse(desk.state.sending)
    }

    // madeUp: true
    @Test fun onlyAnUnusedReplacementSurvivesAnEmptyLobbyCode() {
        val values = (0..8).map { it.toString().repeat(22) }
        val seat = Seat(3)
        val empty = View.Lobby.Place(seat, false, null)
        val ticket = CoachTicket("https://example.org", values[0], values[1], values.slice(3..7), wall,
            screenCode = values[2], offered = setOf(3)).withDraft(CoachDraft("made-up", "made-up", "Stay here.", listOf(Goal.Ignore)))
        val missing = ticket.withSeats(listOf(empty))
        assertTrue(missing.link(empty) == null && missing.available.none { it.seat == seat })
        val updated = missing.replacing(seat, values[8]).offering(3)
        assertTrue(updated.mayBeTaken(seat) && !updated.withTaken(setOf(3)).mayBeTaken(seat))
        val saved = Json.encodeToString(updated)
        val back = Json.decodeFromString<CoachTicket>(saved).withSeats(listOf(empty))
        assertTrue(back.link(empty)?.endsWith("." + values[8]) == true && values[5] !in saved)
        assertTrue(back.spokenCode(empty)?.replace(" ", "") == values[8])
        assertTrue(back.unused.any { it.seat == seat } && back.screenLink == ticket.screenLink)
        assertEquals("Stay here.", back.draft?.words)
        assertTrue(values[8] !in back.unused.toString() && values[8] !in back.invite.socket)
        assertTrue(back.replacing(seat, null).withSeats(listOf(empty)).link(empty) == null)
        val joined = back.withTaken(setOf(3))
        assertTrue(joined.withSeats(listOf(empty)).link(empty) == null)
    }

    @Test fun coachReadingMessages() {
        val cases = listOf(
            CoachReading(listOf(Seat(2))) to "[2]", CoachReading(listOf(Seat(1), Seat(2))) to "[1,2]",
            CoachReading(emptyList()) to "[]", CoachReading(null) to "\"unsure\"", null to "null",
        )
        for ((choice, value) in cases) {
            val action = CoachAction.ReadRound("made-up-round-1", choice)
            assertEquals("""{"type":"coach-reading","roundId":"made-up-round-1","coachReading":$value}""", action.text())
        }
    }

    @Test fun coachReadingFitsOnlyTheCurrentReveal() {
        join()
        val action = CoachAction.ReadRound("made-up-round-1", CoachReading(null))
        events.message(fixture("view-coach-waiting"))
        assertFalse(action.fits(desk.state, wall))
        events.message(fixture("view-revealed"))
        assertTrue(action.fits(desk.state, wall))
        assertFalse(CoachAction.ReadRound("made-up-round-2", null).fits(desk.state, wall))
        assertFalse(CoachAction.ReadRound("made-up-round-1", CoachReading(listOf(Seat(5)))).fits(desk.state, wall))
    }

    @Test fun coachReadingWaitsForTheRoomBeforeSuggestingASeat() {
        join()
        fun suggestion() = assertIs<View.Revealed>(desk.state.view).now.details(madeUp).suggestedLine.who
        events.message(fixture("view-revealed"))
        sent.clear()
        val read = CoachAction.ReadRound("made-up-round-1", CoachReading(listOf(Seat(2))))
        desk.command(read)
        desk.command(read)
        assertEquals(listOf(read.text()), sent)
        assertEquals("Seat 1", suggestion())
        events.message(fixture("view-revealed-corrected"))
        assertEquals("Seat 2", suggestion())
        val undo = CoachAction.ReadRound("made-up-round-1", null)
        desk.command(undo)
        assertEquals(listOf(read.text(), undo.text()), sent)
        assertEquals("Seat 2", suggestion())
        events.message(fixture("view-revealed"))
        assertEquals("Seat 1", suggestion())
    }

    @Test fun countdownCoachWaitsOnlyOnTheLiveTransition() {
        join()
        events.message(fixture("view-coach-waiting"))
        events.message(fixture("view-revealed"))
        assertTrue(600L in timers)
        assertEquals(3, desk.state.countdown)
        desk.close()
        sent.clear()
        join()
        events.message(fixture("view-revealed"))
        assertFalse(600L in timers)
        assertNull(desk.state.countdown)
    }

    @Test fun countdownDoesNotCoverACoachRefusal() {
        join()
        events.message(fixture("view-coach-waiting"))
        events.message(fixture("refused"))
        events.message(fixture("view-revealed"))
        assertEquals("roundId", desk.state.fault?.field)
        assertNull(desk.state.countdown)
    }

    @Test fun refusalSurvivesView() {
        join()
        events.message(fixture("view-writing"))
        events.message(fixture("refused"))
        events.message(fixture("view-writing"))
        assertEquals("The words changed after you drew this.", desk.state.fault?.why)
        assertEquals("Read the new words and draw again.", desk.state.fault?.fix)
    }

    @Test fun reconnectAndExpiry() {
        join()
        events.message(fixture("view-lobby-coach"))
        assertEquals(Status.Online, desk.state.status)
        assertFalse(desk.hasMatch)
        events.lost(4010)
        timers.getValue(1000).invoke()
        events.open()
        assertTrue(sent.size == 2 && sent.first() == sent.last())
        events.message(fixture("welcome").replace("\"role\":3", "\"role\":\"coach\""))
        events.message(fixture("view-writing").replace("\"madeUp\":true", "\"madeUp\":false"))
        events.lost()
        wall = MATCH_ENDS
        desk.checkTime()
        assertTrue(desk.matchEnded)
        assertNull(desk.state.token)
    }

    @Test fun onlyCounts() {
        join()
        events.message(fixture("view-revealed-compare").replace("\"basis\":", "\"feel\":\"sure\",\"basis\":"))
        val view = assertIs<View.Revealed>(desk.state.view)
        for (round in listOfNotNull(view.now, assertNotNull(view.before), view.control)) {
            assertTrue(round.reasons.all { it.reason.feel == null })
        }
        assertEquals(1, view.now.feelCount?.sure)
    }

    @Test fun buttons() {
        val id = "made-up-round-1"
        val plan = LastLine("Seat 1", "drone", "before the entry", "the kettle is already clear")
        val cases = listOf(
            Triple("lobby-coach", "pick", CoachAction.Pick("made-up-habit-1")),
            Triple("writing", "seal", CoachAction.Seal(id, "Someone clear the kettle first.", listOf(Goal.OneClears, Goal.GoAround))),
            Triple("coach-waiting", "reveal", CoachAction.Reveal(id)),
            Triple("revealed", "next", CoachAction.Next(id)),
            Triple("revealed", "finish", CoachAction.Finish(id, plan)),
        )
        join()
        for ((page, name, action) in cases) {
            events.message(fixture("view-$page"))
            sent.clear()
            desk.command(action)
            desk.command(action)
            // All three web checkboxes mark best.
            val expected = fixture(name, "client").replace("\"fine\"", "\"best\"")
            assertEquals(1, sent.size, name)
            assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(sent.single()))
        }
    }

    @Test fun neverReplayOldWords() {
        join()
        events.message(fixture("view-writing"))
        val seal = CoachAction.Seal("made-up-round-1", "Go around.", listOf(Goal.GoAround))
        desk.command(seal)
        assertEquals(2, sent.size)
        desk.close()
        sent.clear()
        join()
        events.message(fixture("view-writing-again"))
        desk.command(seal)
        assertEquals(1, sent.size)
        val page = assertIs<CoachPage.Writing>(desk.state.coachPage)
        assertEquals("made-up-round-2", page.roundId)
        assertEquals("made-up-round-1", page.before?.id)
    }
    @Test fun shareOnlyOpenSeats() {
        val keys = (0..7).map { it.toString().repeat(22) }
        val site = "https://example.org"
        val ticket = CoachTicket(site, keys[0], keys[1], keys.drop(3), wall)
        val seat = View.Lobby.Place(com.stephensookra.isaidduck.room.Seat(1), false, keys[3])
        val player = assertNotNull(appInvite(assertNotNull(ticket.link(seat)), site))
        assertTrue(player.socket == ticket.invite.socket && player.code == keys[3])
        assertNull(ticket.link(seat.copy(joined = true)))
        assertNull(ticket.link(seat.copy(code = keys[1])))
        assertFalse(ticket.valid("https://example.net", wall))
        assertFalse(ticket.valid(site, wall + 86_400_000L))
    }

    @Test fun createdCoachTicketKeepsTheScreenCodeWhenSaved() {
        val keys = (0..7).map { it.toString().repeat(22) }
        val body = """{"roomId":"${keys[0]}","coachToken":"${keys[1]}","screenCode":"${keys[2]}","seatCodes":${Json.encodeToString(keys.drop(3))}}"""
        val ticket = CoachTicket.created("https://example.org", body, wall)
        val finished = CoachSession(ticket)
        assertTrue(finished.screenLink != null)
        finished.forgetWaiting()
        assertTrue(finished.screenLink == null)
        val edited = ticket.withTaken(setOf(2)).offering(1)
            .withDraft(CoachDraft("made-up", "made-up", "Stay here.", emptyList()))
        val fields = Json.parseToJsonElement(Json.encodeToString(edited)).jsonObject
        assertTrue("choices" !in fields && "habits" !in fields)
        val reopened = Json.decodeFromString<CoachTicket>(Json.encodeToString(edited))
        assertEquals(listOf(3, 4, 5), reopened.unused.map { it.seat.number })
        assertTrue(reopened.draft?.goals.isNullOrEmpty() && reopened.draft?.words == "Stay here.")
        val privateDraft = CoachDraft("made-up", "made-up-scene", "Stay here.", emptyList())
        val legacy = Json.encodeToString(edited.withDraft(privateDraft)).replaceFirst("{", """{"match":true,""")
        val restored = Json.decodeFromString<CoachTicket>(legacy)
        assertFalse(privateDraft.scene in Json.encodeToString(restored))
        for (room in listOf(edited.withDraft(privateDraft).withMatch(), ticket.withMatch().withDraft(privateDraft), restored)) {
            val whole = Json.encodeToString(room.offering(3))
            assertTrue(Json.decodeFromString<CoachTicket>(whole).match)
            assertFalse("draft" in whole || privateDraft.scene in whole || privateDraft.words in whole)
        }
        val saved = Json.parseToJsonElement(Json.encodeToString(ticket)).jsonObject
        assertEquals(keys[2], saved["screenCode"]?.jsonPrimitive?.content)
        assertEquals("https://example.org/screen#${keys[0]}.${keys[2]}", ticket.screenLink)
        assertEquals(keys[2], Json.parseToJsonElement(Json.encodeToString(ticket.withMatch())).jsonObject
            .getValue("screenCode").jsonPrimitive.content)
        assertFalse(ticket.toString().contains(keys[2]))
        val invalid = assertFails {
            CoachTicket.created("https://example.org", body.replace(keys[2], keys[3]), wall)
        }
        assertFalse(invalid.message.orEmpty().contains(keys[3]))
    }

    @Test fun oldSavedCoachTicketWithoutScreenCodeStillOpens() {
        val keys = (0..6).map { it.toString().repeat(22) }
        val saved = """{"origin":"https://example.org","roomId":"${keys[0]}","coachToken":"${keys[1]}","seatCodes":${Json.encodeToString(keys.drop(2))},"savedAt":$wall}"""
        val ticket = Json.decodeFromString<CoachTicket>(saved)
        assertTrue(ticket.valid("https://example.org", wall))
        assertTrue(ticket.unused.isEmpty())
        assertNull(ticket.screenLink)
        val place = View.Lobby.Place(com.stephensookra.isaidduck.room.Seat(1), false, keys[2])
        assertNotNull(ticket.link(place))
    }

    @Test fun closedRoomClearsLobby() {
        join()
        events.message(fixture("view-lobby-coach"))
        assertTrue(desk.state.coachPage is CoachPage.Lobby)
        events.lost(4004)
        assertEquals(Status.Closed, desk.state.status)
        assertNull(desk.state.coachPage)
        assertNull(desk.state.token)
    }

    @Test fun waitsForRevealAndStopsAtCard() {
        join()
        events.message(fixture("view-coach-waiting"))
        val page = assertIs<CoachPage.Waiting>(desk.state.coachPage)
        wall = page.opensAt - 1
        desk.command(CoachAction.Reveal(page.round.id))
        assertEquals(1, sent.size)
        wall++
        desk.command(CoachAction.Reveal(page.round.id))
        assertEquals(2, sent.size)
        events.message(fixture("view-revealed"))
        events.message(fixture("view-finished"))
        assertEquals(Status.Finished, desk.state.status)
        assertNull(desk.state.token)
        desk.command(CoachAction.Next(page.round.id))
        assertEquals(2, sent.size)
    }

    @Test fun waitingShowsOneSealedGoal() {
        join()
        events.message(waitingMessage(listOf("clear-with-ability" to "one")))
        val page = assertIs<CoachPage.Waiting>(desk.state.coachPage)
        assertEquals(listOf(Goal.OneClears), page.goals.map { it.goal })
        val time = java.time.format.DateTimeFormatter.ofPattern("h:mm a", java.util.Locale.US)
            .format(sealed.atZone(java.time.ZoneId.systemDefault()))
        assertEquals("Locked at $time, before anyone drew: ${Goal.OneClears.say}. Code 2222 2223", page.lockLine)
    }

    @Test fun waitingShowsTwoSealedGoals() {
        join()
        events.message(waitingMessage(listOf("clear-with-ability" to "one", "go-around" to "any")))
        val page = assertIs<CoachPage.Waiting>(desk.state.coachPage)
        assertEquals(listOf(Goal.OneClears, Goal.GoAround), page.goals.map { it.goal })
        val time = java.time.format.DateTimeFormatter.ofPattern("h:mm a", java.util.Locale.US)
            .format(sealed.atZone(java.time.ZoneId.systemDefault()))
        assertEquals("Locked at $time, before anyone drew: ${Goal.OneClears.say}. ${Goal.GoAround.say}. Code 2222 2223", page.lockLine)
    }

    @Test fun waitingWithNoGoalsShowsNoLockLine() {
        join()
        events.message(waitingMessage(emptyList()))
        val page = assertIs<CoachPage.Waiting>(desk.state.coachPage)
        assertTrue(page.goals.isEmpty())
        assertNull(page.lockLine)
    }

    @Test fun waitingOmitsAnInvalidSealCode() {
        join()
        events.message(waitingMessage(listOf("clear-with-ability" to "one"), "not-a-hash"))
        val line = assertNotNull(assertIs<CoachPage.Waiting>(desk.state.coachPage).lockLine)
        assertTrue(line.contains("before anyone drew: ${Goal.OneClears.say}."))
        assertFalse(line.contains("Code"))
    }

    @Test fun oldWritingHidesConfidence() {
        join()
        events.message(fixture("view-writing-again").replace("\"basis\":", "\"feel\":\"sure\",\"basis\":"))
        val page = assertIs<CoachPage.Writing>(desk.state.coachPage)
        val before = assertNotNull(page.before)
        assertEquals(1, before.feelCount?.sure)
        assertTrue(before.reasons.all { it.reason.feel == null })
    }

    @Test fun aSlowPhoneClockWaitsThirtySecondsAtMost() {
        val text = fixture("view-coach-waiting")
        val from = assertIs<CoachPage.Waiting>(assertIs<CoachReply.Private>(coachReply(text)).page).opensAt
        wall = from - 3_600_000
        join()
        events.message(text)
        wall += 20_000
        // Each lock sends the page again. That may not start the wait again.
        events.message(text)
        val action = CoachAction.Reveal(assertIs<CoachPage.Waiting>(desk.state.coachPage).round.id)
        desk.command(action)
        assertEquals(1, sent.size)
        wall += 10_000
        desk.command(action)
        assertEquals(2, sent.size)
    }
}
