package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.live.Reason
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The cases of web/src/local/room.test.ts, for the parts of the loop this build has. */
class RoomTest {
    private val coach = Role.Coach
    private val players = Seat.all.map(Role::Player)
    private val line = LastLine("Seat 2", "a drone", "before anyone goes in", "you see it is not there")

    /** Something only seat 1 drew, that is easy to find in any screen it leaks to. */
    private fun secret(room: Room): Draft {
        val dot = room.drawing.scene.dot(seat(1))
        return Draft(listOf(dot, Point(11.618, 5.7721)), leaveAt = 3.25, stamp = Stamp("SecretMark", 0.5))
    }
    @Test fun soloCountsAndCleansOldSaves() {
        var room = Room(madeUp).sealed()
        for (n in 1..5) {
            val choice = when (n) { 5 -> null; 4 -> "sure"; else -> "guessing" }
            val reason = Reason("clear", "chose-it", choice)
            room = room.after(players[n - 1], ClientMsg.Lock(room.roundId, walk(room.drawing.scene, seat(n), "Long gate"), reason))
        }
        val drawing = room.save()
        assertContains(drawing, "\"feel\":")
        val old = drawing.replace("\"Drawing\"", "\"Revealed\"")
        for (back in listOf(Room.open(madeUp, drawing).shown(), Room.open(madeUp, old))) {
            val saved = back.save()
            assertFalse("\"feel\":" in saved)
            assertContains(saved, "\"feelCount\":")
            val shown = Room.open(madeUp, saved).revealed.now
            assertEquals("3 of 5 were guessing. 1 did not say.", shown.details.feelLine)
            assertEquals(shown.details.feelLine, Table(madeUp, shown).feelLine)
            assertFalse("Seat 1 was guessing" in shown.spoken)
            assertEquals(5, shown.reasons.size)
        }
    }

    private val marks = listOf("11.618", "5.7721", "3.25", "SecretMark")

    @Test fun `before the reveal, no screen gets another arrow`() {
        val room = Room(madeUp).sealed()
        val locked = room.after(players[0], ClientMsg.Lock(room.roundId, secret(room)))

        val mine = locked.viewFor(players[0]).toString()
        marks.forEach { assertContains(mine, it) }
        for (role in players.drop(1) + coach) {
            val seen = locked.viewFor(role).toString()
            assertContains(seen, "Somebody clear it.")
            marks.forEach { assertFalse(it in seen, "$role sees $it") }
        }
        assertEquals(1, assertIs<View.CoachWaiting>(locked.viewFor(coach)).lockedCount)

        val after = locked.shown()
        for (role in players + coach) marks.forEach { assertContains(after.viewFor(role).toString(), it) }
    }

    @Test fun `before the reveal, a player never gets the goals, the locked count or the later count`() {
        val start = Room(madeUp)
        val later = madeUp.habits.first().later
        val hidden = listOf("goal", "OneClears", "lockedCount", "later", later.toString(), later.from, later.to)
        val sealed = start.sealed()
        for (room in listOf(start, sealed, sealed.lock(1), sealed.allLocked())) for (role in players) {
            val seen = room.viewFor(role).toString()
            hidden.forEach { assertFalse(it.lowercase() in seen.lowercase(), "$role sees $it in $seen") }
        }
        // The same words are there for the people who may see them, so the check above can fail.
        assertContains(sealed.viewFor(coach).toString(), "OneClears")
        assertContains(sealed.viewFor(coach).toString(), "lockedCount=0")
        assertContains(sealed.lock(1).shown().viewFor(players[2]).toString(), "OneClears")
        assertContains(sealed.lock(1).shown().after(coach, ClientMsg.Finish("round-1", line.copy(leftOpen = true))).viewFor(players[2]).toString(), later.toString())
    }

    @Test fun `the coach does not get the later count before the last line either`() {
        val later = madeUp.habits.first().later
        val sealed = Room(madeUp).sealed()
        for (room in listOf(Room(madeUp), sealed, sealed.allLocked(), sealed.allLocked().shown())) {
            val seen = room.viewFor(coach).toString()
            assertContains(seen, "30 of 50 rounds")
            assertFalse(later.to in seen, seen)
        }
    }

    @Test fun `no arrow is taken before the seal, and a second lock changes nothing`() {
        val start = Room(madeUp)
        val draft = walk(madeUp.scenes.first().scene, seat(1), "Long gate", leaveAt = 1.0)
        assertEquals("phase", start.refusal(players[0], ClientMsg.Lock(start.roundId, draft)).field)
        assertEquals(View.WaitingForCoach, start.viewFor(players[0]))

        val once = start.sealed().after(players[0], ClientMsg.Lock(start.roundId, draft))
        val twice = once.after(players[0], ClientMsg.Lock(start.roundId, draft.copy(leaveAt = 7.0)))
        assertEquals(draft, assertIs<View.Drawing>(twice.viewFor(players[0])).mine)
        assertEquals(1, assertIs<View.CoachWaiting>(twice.viewFor(coach)).lockedCount)
    }

    @Test fun `an arrow for the old words is refused`() {
        val first = Room(madeUp).sealed().allLocked().shown()
        val old = first.roundId
        val second = first.after(coach, ClientMsg.Next(old)).sealed("Seat 2 clears it, then we go.")
        val late = second.refusal(players[0], ClientMsg.Lock(old, walk(second.drawing.scene, seat(1), "Long gate")))
        assertEquals("roundId", late.field)
        assertEquals(0, assertIs<View.CoachWaiting>(second.viewFor(coach)).lockedCount)
    }

    @Test fun `a player cannot act as the coach, and the coach cannot draw`() {
        val room = Room(madeUp).sealed().allLocked()
        val id = room.roundId
        val coachOnly = listOf(ClientMsg.Reveal(id), ClientMsg.Next(id), ClientMsg.Seal(id, "Go.", goals), ClientMsg.Finish(id, line))
        for (msg in coachOnly) assertEquals("role", room.refusal(players[2], msg).field)
        assertEquals("role", room.refusal(coach, ClientMsg.Lock(id, walk(room.drawing.scene, seat(1), "Garden"))).field)
    }

    @Test fun `the reveal needs one arrow, and an empty seat says no answer`() {
        val room = Room(madeUp).sealed()
        assertEquals("Nobody has drawn yet.", room.refusal(coach, ClientMsg.Reveal(room.roundId)).why)
        val (now, before) = room.lock(2).shown().revealed
        assertEquals(listOf(seat(2)), now.arrows.map { it.seat })
        assertEquals(listOf(1, 3, 4, 5).map(::seat), now.missing)
        assertEquals("Seats 1, 3, 4 and 5: no answer.", now.missingLine)
        assertEquals(goals, now.goals)
        assertNull(before)
    }

    @Test fun `a drawing that is not real is refused, with what to do next`() {
        val room = Room(madeUp).sealed()
        val dot = room.drawing.scene.dot(seat(1))
        fun why(vararg path: Point, leaveAt: Double = 0.0) = room.refusal(players[0], ClientMsg.Lock(room.roundId, Draft(path.toList(), leaveAt))).run {
            assertEquals("path", field)
            "$why $fix"
        }
        val empty = "There is no path yet. Drag from your dot to where you would go."
        assertEquals(empty, why())
        val short = "That path is too short to read. Drag a little further."
        assertEquals(short, why(dot))
        assertEquals(short, why(dot, Point(dot.x + 0.5, dot.y)))
        assertEquals("The path must start at your dot. Drag from your dot.", why(Point(40.0, 20.0), Point(45.0, 20.0)))
        assertEquals("That takes more than the usual top speed. Leave earlier or go somewhere closer.", why(dot, Point(dot.x, dot.y + 20), leaveAt = 17.0))
        val loops = (0..80).map { Point(dot.x + if (it % 2 == 0) 0.0 else 3.0, dot.y + (it % 4) * 0.5) }
        assertEquals("That path loops too much to read. Draw one line to where you would go.", why(*loops.toTypedArray()))
        assertEquals(0, assertIs<View.CoachWaiting>(room.viewFor(coach)).lockedCount)
    }

    @Test fun `a player who stays is taken, and stands on their dot after the reveal`() {
        val room = Room(madeUp).sealed()
        for (seat in Seat.all) {
            val dot = room.drawing.scene.dot(seat)
            val shown = room.after(Role.Player(seat), ClientMsg.Lock(room.roundId, stayOn(dot, "Drone"))).shown()
            val arrow = Room.open(madeUp, shown.save()).revealed.now.arrows.single()
            assertEquals(stayOn(dot, "Drone"), arrow.draft)
            assertEquals(0.0, arrow.thereAt)
            assertEquals(dot, arrow.draft.path.at(arrow.draft.stamp!!.at))
        }
        val elsewhere = room.refusal(players[0], ClientMsg.Lock(room.roundId, stayOn(room.drawing.scene.dot(seat(2)))))
        assertEquals("The path must start at your dot.", elsewhere.why)
    }

    @Test fun `an empty or very long sentence is refused, and so is one with no goal`() {
        val room = Room(madeUp)
        for (wording in listOf("", "  \n ", "?!.", "a".repeat(201))) {
            assertEquals("wording", room.refusal(coach, ClientMsg.Seal(room.roundId, wording, goals)).field)
        }
        assertEquals("goals", room.refusal(coach, ClientMsg.Seal(room.roundId, "Go.", emptyList())).field)
    }

    @Test fun `the second round is a different round, and the same words are marked as the same words`() {
        fun play(wording: String) = Room(madeUp).sealed().allLocked().shown().let { it.after(coach, ClientMsg.Next(it.roundId)) }
            .sealed(wording).allLocked("Garden").shown().revealed

        val (now, before) = play("Seat 2 clears it, then we go.")
        assertNotEquals(now.scene.id, before!!.scene.id)
        assertNotEquals(now.id, before.id)
        for (seat in Seat.all) assertNotEquals(now.scene.dot(seat), before.scene.dot(seat))
        assertEquals(Kind.First, before.kind)
        assertEquals(Kind.NewWords, now.kind)
        assertEquals(Kind.SameWords, play(" somebody clear it. ").now.kind)
    }

    @Test fun repeatMustFollowTheStartingRound() {
        var room = Room(madeUp)
        for ((i, words) in listOf("Clear it.", "Clear it.", "Go around.", "Clear it.", "Wait.").withIndex()) {
            if (i > 0) room = room.after(coach, ClientMsg.Next(room.roundId))
            room = room.sealed(words).allLocked().shown()
            if (i == 2) assertEquals("round-2", room.control?.id)
        }
        assertEquals("round-4", room.revealed.before?.id)
        assertNull(room.control)
    }

    @Test fun `the coach reads her last sentence again before she changes it`() {
        val room = Room(madeUp).sealed().allLocked().shown()
        val writing = assertIs<View.Writing>(room.after(coach, ClientMsg.Next(room.roundId)).viewFor(coach))
        assertEquals("Somebody clear it.", writing.before?.wording)
        assertNull(assertIs<View.Writing>(Room(madeUp).viewFor(coach)).before)
    }

    @Test fun `steps out of order are refused`() {
        val start = Room(madeUp)
        assertEquals("phase", start.refusal(coach, ClientMsg.Reveal(start.roundId)).field)
        assertEquals("phase", start.refusal(coach, ClientMsg.Next(start.roundId)).field)
        assertEquals("phase", start.refusal(coach, ClientMsg.Finish(start.roundId, line)).field)
        val sealed = start.sealed()
        assertEquals("phase", sealed.refusal(coach, ClientMsg.Seal(sealed.roundId, "Go again.", goals)).field)
        assertEquals("phase", sealed.refusal(coach, ClientMsg.Next(sealed.roundId)).field)
    }

    @Test fun `the last line needs all four parts, or a tick to leave it open`() {
        val shown = Room(madeUp).sealed().lock(1, "The corner", stamp = Stamp("Drone", 1.0)).shown()
        val missing = shown.refusal(coach, ClientMsg.Finish(shown.roundId, line.copy(withWhat = " ")))
        assertEquals("The line needs who, with what, when, and when to skip it. Fill in all four.", "${missing.why} ${missing.fix}")

        val done = assertIs<View.Finished>(shown.after(coach, ClientMsg.Finish(shown.roundId, line)).viewFor(coach))
        assertEquals("Seat 2 checks it with a drone, before anyone goes in. Skip it if you see it is not there.", done.line.text)
        val open = Room(madeUp).sealed().allLocked().shown().after(coach, ClientMsg.Finish(shown.roundId, LastLine(leftOpen = true))).viewFor(coach)
        assertEquals("Still open: nobody has this job.", assertIs<View.Finished>(open).line.text)
    }

    @Test fun `a room can be saved and opened again at every step`() {
        val start = Room(madeUp)
        val drawing = start.sealed().lock(1, leaveAt = 2.0, stamp = Stamp("Drone", 0.8))
        val shown = drawing.lock(2).shown()
        val second = shown.after(coach, ClientMsg.Next(shown.roundId)).sealed("Seat 2 clears it.").allLocked().shown()
        val finished = second.after(coach, ClientMsg.Finish(second.roundId, line.copy(leftOpen = true)))
        for (room in listOf(start, drawing, shown, second, finished)) {
            val back = Room.open(madeUp, room.save())
            for (role in players + coach) assertEquals(room.viewFor(role), back.viewFor(role))
        }
        assertTrue("11.618" !in start.save())
    }
}
