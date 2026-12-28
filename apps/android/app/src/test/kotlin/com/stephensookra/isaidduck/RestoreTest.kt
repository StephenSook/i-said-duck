package com.stephensookra.isaidduck

import android.content.ContextWrapper
import android.content.SharedPreferences
import android.os.Looper
import androidx.compose.runtime.saveable.SaverScope
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.*
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.robolectric.Shadows.shadowOf
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RestoreTest : Hands<MainActivity>(MainActivity::class.java) {
    private val cases = Json.parseToJsonElement(requireNotNull(javaClass.getResource("/round.json")).readText()).jsonObject

    @Test fun coachChoiceSurvivesFreshLaunch() {
        val content = page.activity.bundled()
        fun launch() = Game(content, WordStore(page.activity)).also { runBlocking { it.readPending() } }
        val game = launch()
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, Sentences.FIRST, listOf(Goal.OneClears)) })
        val dot = requireNotNull(game.player).second.round.scene.dot(Seat(1))
        assertTrue(game.send(Role.Player(Seat(1))) { ClientMsg.Lock(it, stayOn(dot)) })
        game.reveal()
        runBlocking { game.readPending() }
        assertTrue(game.send(Role.Coach) { ClientMsg.ReadRound(it, CoachReading(null)) })
        val restored = launch()
        assertEquals("The coach cannot tell.", (restored.coach as View.Revealed).now.details.title)
        assertTrue(restored.send(Role.Coach) { ClientMsg.ReadRound(it, null) })
        assertEquals("1 stayed put.", (launch().coach as View.Revealed).now.details.title)
        restored.startAgain()
        assertTrue(launch().coach is View.Writing)
    }

    @Test fun invalidSavesReturnToWriting() {
        val saver = Game.saver(page.activity.bundled())
        val inputs = cases.getValue("restore").jsonObject.getValue("android").jsonArray
        for (input in inputs) {
            val text = input.jsonPrimitive.content
            val envelope = buildJsonObject { put("room", text) }.toString()
            for (saved in listOf(text, envelope)) {
                val game = requireNotNull(saver.restore(saved))
                runBlocking { game.readPending() }
                assertEquals("Could not read your saved round.", game.notices.line)
                game.notices.dismiss()
                assertNull(game.notices.line)
                assertFalse(game.busy)
                assertTrue(game.coach is View.Writing)
                assertTrue(game.open.isEmpty())
            }
        }
    }

    @Test fun wordsSurviveANewGameUntilSent() {
        val content = page.activity.bundled()
        val words = WordStore(page.activity)
        val typing = Game(content, words)
        typing.editWords("Wait")
        typing.editGoals(listOf(Goal.Ignore))
        typing.editWords("Wait here.")
        val game = Game(content, words)
        assertEquals("Wait here.", game.desk.sentence)
        assertEquals(listOf(Goal.Ignore), game.desk.goals)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Wait here.", game.desk.goals) })
        assertNull(Game(content, words).desk.sentence)
        assertFalse(page.activity.getSharedPreferences("practice", 0).contains("goals"))
    }

    @Test fun oldWordsAndAnEmptyChoiceAreDifferent() {
        val content = page.activity.bundled()
        val words = WordStore(page.activity)
        val prefs = page.activity.getSharedPreferences("practice", 0)
        assertTrue(prefs.edit().putString("sentence", "Wait here.").remove("goals").commit())
        val game = Game(content, words)
        assertEquals("Wait here.", game.desk.sentence)
        assertEquals(listOf(Goal.OneClears), game.desk.goals)
        game.editGoals(emptyList())
        words.flush()
        assertTrue(Game(content, words).desk.goals.isEmpty())
    }

    @Test fun anUnreadableDraftIsKeptWithItsReplacement() {
        val prefs = page.activity.getSharedPreferences("practice", 0)
        assertTrue(prefs.edit().putString("sentence", "Wait.").putString("goals", "broken").commit())
        val words = WordStore(page.activity)
        val game = Game(page.activity.bundled(), words)
        assertEquals(ROUND_LOST, game.notices.line)
        game.editWords("Go.")
        words.flush()
        assertEquals("Wait.", prefs.getString("damagedSentence", null))
        assertEquals("broken", prefs.getString("damagedGoals", null))
        assertEquals("Go.", prefs.getString("sentence", null))
    }

    @Test fun goalOnlyChangesSurviveStoppingAndStartingFresh() {
        val activity = page.activity
        val content = activity.bundled()
        press("Use my words")
        press(Goal.OneClears.say)
        press(Goal.GoAround.say)
        press(Goal.Ignore.say)
        page.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        val prefs = activity.getSharedPreferences("practice", 0)
        assertEquals("[\"GoAround\",\"Ignore\"]", prefs.getString("goals", null))
        val reopened = Game(content, WordStore(activity))
        assertNotNull(reopened.desk.sentence)
        assertEquals(listOf(Goal.GoAround, Goal.Ignore), reopened.desk.goals)
    }

    @Test fun writingDoesNotCommitOnMainAndReportsFailure() {
        val prefs = page.activity.getSharedPreferences("practice", 0)
        val threads = java.util.concurrent.CopyOnWriteArrayList<Thread>()
        val context = object : ContextWrapper(page.activity) {
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences = object : SharedPreferences by prefs {
                override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor by prefs.edit() {
                    override fun putString(key: String, value: String?): SharedPreferences.Editor = this
                    override fun commit(): Boolean {
                        threads.add(Thread.currentThread())
                        return false
                    }
                }
            }
        }
        val words = WordStore(context)
        val game = Game(page.activity.bundled(), words)
        // Reading waits its turn behind the write. Then the main thread hears how the write went.
        fun edit(text: String) {
            page.runOnIdle { game.editWords(text) }
            words.read()
            shadowOf(Looper.getMainLooper()).idle()
        }
        edit("Wait here.")
        assertEquals(SAVE_FAILED, game.notices.line)
        assertEquals(1, threads.size)
        assertNotSame(Looper.getMainLooper().thread, threads.single())
        assertEquals("Wait here.", game.desk.sentence)
        // Full storage must not put a message in front of every letter.
        game.notices.dismiss()
        edit("Wait here. Go.")
        assertEquals(2, threads.size)
        assertNull(game.notices.line)
    }

    @Test fun damagedSeatIsNotAnEmptySeat() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        assertTrue(prefs.edit().putString("seat", "broken").commit())
        val store = SeatStore(page.activity)
        assertNull(store.read())
        assertEquals("Could not restore your seat. You can type the seat code again.", store.notices.line)
        assertTrue("broken" in prefs.all.values)
        store.notices.dismiss()
        assertFalse("broken" in prefs.all.values)
        val reopened = SeatStore(page.activity)
        assertNull(reopened.read())
        assertNull(reopened.notices.line)
    }

    @Test fun aBadDrawingKeepsTheRoundAndAnEncodingFailureIsVisible() {
        val content = page.activity.bundled()
        val saver = Game.saver(content)
        val scope = object : SaverScope { override fun canBeSaved(value: Any) = true }
        val game = Game(content)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        game.desk = Desk(sketch = Sketch(leaveAt = -1))
        val raw = requireNotNull(with(saver) { scope.save(game) })
        val restored = requireNotNull(saver.restore(raw))
        runBlocking { restored.readPending() }
        assertEquals(DRAWING_LOST, restored.notices.line)
        assertEquals(Sketch(), restored.desk.sketch)
        assertNotNull(restored.player)
        val current = requireNotNull(with(saver) { scope.save(restored) })
        assertEquals(raw, Json.parseToJsonElement(current).jsonObject["damaged"]?.jsonPrimitive?.content)
        restored.notices.dismiss()
        assertNotEquals(raw, with(saver) { scope.save(restored) })
        game.desk = Desk(sketch = Sketch(useAt = Double.NaN))
        assertEquals(SAVE_FAILED, with(saver) { scope.save(game) })
        assertEquals(SAVE_FAILED, game.notices.line)
    }

    @Test fun rotationKeepsNewLocksAndTheOldNoticeUntilOK() {
        val saver = Game.saver(page.activity.bundled())
        val scope = object : SaverScope { override fun canBeSaved(value: Any) = true }
        fun open(text: String) = requireNotNull(saver.restore(text)).also { runBlocking { it.readPending() } }
        val game = open("broken")
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        val (seat, view) = requireNotNull(game.player)
        assertTrue(game.send(Role.Player(seat)) { ClientMsg.Lock(it, stayOn(view.round.scene.dot(seat), null)) })
        val back = open(requireNotNull(with(saver) { scope.save(game) }))
        assertEquals(Seat(2), back.player?.first)
        assertEquals(ROUND_LOST, back.notices.line)
        back.notices.dismiss()
        val clean = requireNotNull(with(saver) { scope.save(back) })
        assertFalse("broken" in clean)
        assertNull(open(clean).notices.line)
    }

    @Test fun aBlockedTapDoesNotAddAWalkToStay() {
        val content = page.activity.bundled()
        val dot = content.scenes.first().scene.dot(Seat(1))
        val stay = Sketch(ability = "Drone").stay(true)
        val tapped = stay.tap(Stroke(listOf(dot), touchedWall = true))
        assertEquals(stay, tapped)
        assertTrue(tapped.fits(content, dot))
    }

    @Test fun untouchedSketchClearsTheCorner() {
        val content = page.activity.bundled()
        val a = cases.getValue("ability").jsonObject
        val scene = cases.getValue("scene").jsonPrimitive.content
        val seat = Seat(1)
        val path = content.places.getValue(scene).first { it.name == a.getValue("place").jsonPrimitive.content }.routeFrom.getValue(seat)
        val draft = Sketch(ability = a.getValue("ability").jsonPrimitive.content).walk(Stroke(path)).draft(path.first())
        assertEquals(a.getValue("at").jsonPrimitive.double, draft.stamp!!.at, 0.0)
        val game = Game(content)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        assertTrue(game.send(Role.Player(seat)) { ClientMsg.Lock(it, draft) })
        game.reveal()
        runBlocking { game.readPending() }
        assertFalse(game.busy)
        assertEquals(a.getValue("cleared").jsonPrimitive.boolean, (game.coach as View.Revealed).now.result == GoalResult.Met)
    }
}
