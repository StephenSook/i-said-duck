package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.nearby.DeskPhase
import com.stephensookra.isaidduck.nearby.NearbyCard
import com.stephensookra.isaidduck.room.*
import org.junit.Assert.*
import org.junit.Test

// madeUp: true
class PhoneExtrasTest {
    @Test fun waitingHasAnExactAllowListEvenWithGoalsAndPrivateNotes() {
        val scene = PublicScene("private", true, emptyList(), "private")
        val notes = Notes("Hidden habit", "29 of 31", "private dates", emptyList())
        val round = Round("private", scene, notes, Sentences.FIRST, 10.0)
        val view = View.CoachWaiting(round, 3, listOf(Goal.OneClears))
        val expected = BigPage.Waiting(Sentences.FIRST)
        assertEquals("Getting the five answers. Waiting for the others.", expected.status)
        assertEquals(expected, waitingPage(view))
        assertEquals(expected, waitingPage(view.copy(lockedCount = 0)))
        assertEquals(expected, waitingPage(view.copy(goals = Goal.entries, round = round.copy(notes = notes.copy(early = "other")))))
        val fields = expected.javaClass.declaredFields.filterNot { it.isSynthetic || java.lang.reflect.Modifier.isStatic(it.modifiers) }.map { it.name }
        assertEquals(setOf("sentence"), fields.toSet())
        for (phase in DeskPhase.entries) {
            val page = waitingPage(phase, round.wording)
            if (phase == DeskPhase.DRAWING || phase == DeskPhase.OPENING) assertEquals(expected, page)
            else assertNull(page)
        }
        val namedSeat = "Seat 2, clear the alarm box before we go in."
        assertEquals(namedSeat, waitingPage(view.copy(round = round.copy(wording = namedSeat))).sentence)
        val privateCalls = listOf("PrivateName, go.", "Flash, go.", "123 456", "isaidduck-nearby:1:secret",
            "29 of 31", "One of five", "one two three four five one") + Goal.entries.map { it.say }
        for (words in privateCalls) {
            assertNull(waitingPage(view.copy(round = round.copy(wording = words))).sentence)
        }
    }

    @Test fun inkOnlyFollowsThePenOnAnOpenMap() {
        assertNull(inkPoint(false, 20f, 40f, 100, 100))
        assertNull(inkPoint(true, 20f, 40f, 0, 100))
        assertEquals(Point(0.25, 0.5), inkPoint(true, 25f, 25f, 100, 50))
        assertEquals(Point(0.0, 1.0), inkPoint(true, -4f, 55f, 100, 50))
    }

    @Test fun speechNeedsLocalRecognitionAndNeverOverwritesAnEdit() {
        assertFalse(canDictate(30, true))
        assertFalse(canDictate(31, false))
        assertTrue(canDictate(31, true))
        assertNull(dictated("Hold", "Move", "Wait"))
        assertNull(dictated("Hold", "Hold", "  "))
        assertNull(dictated("Hold", "Hold", null))
        assertEquals("Wait here", dictated("Hold", "Hold", " Wait\nhere "))
    }

    @Test fun onlyUnseenDrawingsAlertOnceAcrossReconnects() {
        val notices = RoomNotices()
        val first = RoomProgress(drawing = "made-up-first")
        assertFalse(notices.changed(first, true))
        notices.enabled = true
        notices.changed(first, false)
        notices.changed(first, true)
        assertNull(notices.body)
        val second = RoomProgress(drawing = "made-up-second")
        assertTrue(notices.changed(second, true))
        assertEquals("A new round is ready", notices.text)
        assertEquals("Draw your arrow.", notices.body)
        assertFalse(notices.changed(second, true))
        assertTrue(notices.changed(RoomProgress(drawing = "made-up-third"), true))
        assertTrue(notices.changed(second, false))
        assertNull(notices.text)
        notices.changed(second, true)
        assertNull(notices.body)
        notices.changed(RoomProgress(drawing = "made-up-last"), true)
        assertNotNull(notices.body)
        assertTrue(notices.changed(null, true))
        assertNull(notices.body)
        assertNull(notices.text)
    }

    @Test fun noticesAreQuietUntilOptInAndOnlyAnnounceOneOpeningPerRound() {
        val notices = RoomNotices()
        val waiting = RoomProgress(locks = Locks(3, 5))
        assertFalse(notices.changed(waiting, background = true))
        notices.enabled = true
        assertFalse(notices.changed(waiting, background = false))
        assertTrue(notices.changed(waiting, true))
        assertFalse(notices.changed(waiting, true))
        assertEquals("Room open. 3 of 5 locked.", notices.text)
        assertTrue(notices.changed(RoomProgress(), true))
        assertEquals("Room open.", notices.text)
        val open = RoomProgress(opened = true)
        assertTrue(notices.changed(open, true))
        assertEquals("The arrows are open.", notices.text)
        assertFalse(notices.changed(open, true))
        assertTrue(notices.changed(open, false))
        assertFalse(notices.changed(open, true))
        assertNull(notices.text)
        assertTrue(notices.changed(waiting, true))
        assertTrue(notices.changed(open, true))
        assertTrue(notices.changed(null, true))
        assertNull(notices.text)
        assertFalse(notices.enabled)
    }

    @Test fun onlyAServerPlayerLinkCanGoOnABlankTag() {
        val site = "https://duck.example"
        val path = "/play#${"a".repeat(22)}.${"b".repeat(22)}"
        val link = site + path
        val tag = requireNotNull(tagLink(link, site))
        assertEquals(link, fromTag(tag, site))
        assertNull(fromTag(tag, "https://other.example"))
        for (other in listOf("isaidduck-nearby:1:abc", "http://localhost$path", "https://other.example$path",
            "$link?key=x", link.replace("play", "coach"), " $link")) assertNull(tagLink(other, site))
        assertNull(tagLink(link, ""))
        assertTrue(canWriteTag(true, true, 100, 100))
        assertFalse(canWriteTag(false, true, 100, 90))
        assertFalse(canWriteTag(true, false, 100, 90))
        assertFalse(canWriteTag(true, true, 80, 90))
    }

    @Test fun aLinkFromAnyTagWaitsForJoin() {
        val site = "https://duck.example"
        val link = "$site/play#${"a".repeat(22)}.${"b".repeat(22)}"
        val marked = requireNotNull(tagLink(link, site))
        fun asks(opened: Opened) = LiveRoom().apply { receive(opened, site) }.incoming!!
        assertFalse(asks(Opened(link, tag = false)).fromTag)
        assertTrue(asks(Opened(link, tag = true)).fromTag)
        assertTrue(asks(Opened(marked, tag = false)).fromTag)
        assertEquals(link, asks(Opened(marked, tag = true)).link)
    }

    @Test fun anOpenRoomCannotSupplyAWidgetLine() {
        val scene = PublicScene("made-up", true, emptyList())
        val round = Round("made-up", scene, Notes("private", "private", "private", emptyList()), "Wait", 10.0)
        assertNull(finishedLine(View.CoachWaiting(round, 1, listOf(Goal.Ignore))))
        assertNull(finishedLine(View.Drawing(round, Draft(emptyList()))))
        val count = Count(1, 3, "2020-01-01", "2020-01-02")
        val habit = Habit("made-up", "private", "private", count, count, count, Habit.State.Alive)
        val line = LastLine("Seat 2", "a drone", "on entry", "they move")
        assertEquals(line.text, finishedLine(View.Finished(line, habit, GoalResult.Met)))
        assertNull(nearbyLine(null))
        val card = NearbyCard("Wait", List(5) { "Stay where you start." })
        assertEquals("Wait", nearbyLine(card))
        assertNull(nearbyLine(card.copy(text = "isaidduck-nearby:1:abc")))
    }

    @Test fun widgetPracticeTapNeedsTheCurrentWidgetAction() {
        val current = "made-up-widget-token"
        assertTrue(widgetPracticeTap("com.stephensookra.isaidduck.action.PRACTICE.$current", current))
        assertFalse(widgetPracticeTap("com.stephensookra.isaidduck.action.PRACTICE.other", current))
        assertFalse(widgetPracticeTap(null, current))
        assertFalse(widgetPracticeTap("com.stephensookra.isaidduck.action.PRACTICE.$current", null))
    }

    @Test fun widgetPracticeDoesNotSkipAnOpenDrawingOrRoom() {
        assertEquals(PracticeStart.Room, practiceStart(roomOpen = true, finished = false, fresh = false))
        assertEquals(PracticeStart.Confirm, practiceStart(roomOpen = false, finished = false, fresh = false))
        assertEquals(PracticeStart.Start, practiceStart(roomOpen = false, finished = true, fresh = false))
        assertEquals(PracticeStart.Start, practiceStart(roomOpen = false, finished = false, fresh = true))
    }
}
