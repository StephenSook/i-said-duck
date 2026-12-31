package com.stephensookra.isaidduck

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.lifecycle.ViewModelProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.CoachTicket
import com.stephensookra.isaidduck.room.live.Events
import com.stephensookra.isaidduck.room.live.Line
import com.stephensookra.isaidduck.room.live.ServerMsg
import com.stephensookra.isaidduck.room.live.View.Revealed
import com.stephensookra.isaidduck.room.live.serverMsg
import com.stephensookra.isaidduck.screens.Draw
import com.stephensookra.isaidduck.screens.Replay
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class AndroidMapTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    @Config(qualifiers = "w390dp-h844dp")
    @Test fun dragAroundTwoCorners() {
        val game = Game(page.activity.bundled())
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        val (seat, view) = requireNotNull(game.player)
        page.setContent { Look { Draw(game, seat, view, 0) } }
        page.onNodeWithTag("map").performScrollTo().performTouchInput {
            fun at(x: Float, y: Float) = Offset(width * x / 76, height * y / 52)
            down(at(6f, 6f))
            moveTo(at(12f, 8f))
            moveTo(at(20f, 11f))
            moveTo(at(27f, 16f))
            up()
        }
        val line = requireNotNull(game.desk.sketch.stroke)
        assertTrue(line.path.size >= 6)
        assertEquals(line.path.size, line.strokes.size)
        val sketch = game.desk.sketch
        val draft = sketch.draft(line.path.first())
        assertEquals(line.strokes.map { it.toDouble() }, sketch.liveMove(draft).strokeMs)
        assertNull(sketch.copy(place = "Corner").liveMove(draft).strokeMs)
        assertTrue(metres(line.path.last(), Point(27.0, 16.0)) < 0.01)
        assertTrue(line.path.zipWithNext().none { (a, b) -> game.content.world.blocks(a, b) })
    }

    @Config(qualifiers = "w1366dp-h768dp-mdpi")
    @Test fun playingTicksOnlyWhileCoveredAndEnabled() {
        val content = page.activity.bundled()
        val raw = requireNotNull(javaClass.getResource("/server/view-revealed.json")).readText()
        val data = Json.parseToJsonElement(raw).jsonObject
        assertEquals(JsonPrimitive(true), data["madeUp"])
        val sample = ((serverMsg(data.getValue("msg").toString()) as ServerMsg.Page).view as Revealed).now
        val stay = sample.answers.first().copy(path = listOf(sample.notes.spot.middle), leaveAt = 0.0,
            stamp = Stamp("Drone", 0.0), hold = true, endLevel = sample.notes.spotLevel)
        val shown = sample.copy(answers = listOf(stay))
        val table = Table(content, shown)
        val position = mutableDoubleStateOf(table.start - 1.0)
        val ticks = mutableListOf<Double>()
        val haptics = object : HapticFeedback {
            override fun performHapticFeedback(hapticFeedbackType: HapticFeedbackType) {
                if (hapticFeedbackType == HapticFeedbackType.SegmentFrequentTick) ticks.add(position.doubleValue)
            }
        }
        lateinit var input: InputModeManager
        lateinit var host: android.view.View
        page.setContent {
            host = LocalView.current
            input = LocalInputModeManager.current
            CompositionLocalProvider(LocalHapticFeedback provides haptics) {
                Look {
                    Column(Modifier.width(420.dp)) {
                        Replay(content, shown, shown.details(content), null, null, position)
                    }
                }
            }
        }
        page.runOnIdle { host.isHapticFeedbackEnabled = true }
        page.mainClock.autoAdvance = false
        try {
            page.onNodeWithContentDescription("Play").performClick()
            page.mainClock.advanceTimeBy(250)
            assertTrue(position.doubleValue < table.start)
            assertTrue(ticks.isEmpty())
            page.mainClock.advanceTimeBy(1100)
            sees("Covered")
            assertTrue(ticks.size >= 2 && ticks.all(table::tickAt))
            val count = ticks.size
            page.runOnIdle { host.isHapticFeedbackEnabled = false }
            page.mainClock.advanceTimeBy(1200)
            assertEquals(count, ticks.size)
            page.onNodeWithContentDescription("Pause").performClick()
            page.mainClock.advanceTimeBy(100)
            val paused = position.doubleValue
            page.mainClock.advanceTimeBy(700)
            assertEquals(paused, position.doubleValue, 0.0)
        } finally {
            page.mainClock.autoAdvance = true
        }
        val prior = position.doubleValue
        page.runOnIdle { assertTrue(input.requestInputMode(InputMode.Keyboard)) }
        page.onNodeWithContentDescription("Replay time").performSemanticsAction(SemanticsActions.RequestFocus)
            .assertIsFocused().performKeyInput { pressKey(Key.DirectionLeft) }
        assertTrue(position.doubleValue < prior)
    }

    @Config(qualifiers = "w320dp-h640dp-mdpi")
    @Test fun piledNumbersHaveSeparateBlueLabelsAndALineToTheStart() {
        val content = page.activity.bundled()
        val scene = PublicScene("pile", true, Seat.all.map { PublicScene.Player(it, 38.0, 26.0) })
        page.setContent { Look {
            MapPicture(content.world, scene, content.scenes.first().spot, "Open", Modifier.testTag("pile"))
        } }
        val pixels = page.onNodeWithTag("pile").captureToImage().toPixelMap()
        val x = pixels.width / 2
        val y = pixels.height / 2
        assertEquals(Paint.deepSky, pixels[x, y])
        val blue = (x - 65..x + 65).sumOf { i -> (y - 65..y + 65).count { j -> pixels[i, j] == Paint.deepSky } }
        assertTrue("Only one number was painted", blue > 900)
    }
}

@RunWith(AndroidJUnit4::class)
class AndroidLiveScreenTest : Hands<MainActivity>(MainActivity::class.java) {
    private val site = "https://duck.example"
    private val suffix = "/play#${"a".repeat(22)}.${"b".repeat(22)}"
    private val room get() = ViewModelProvider(page.activity)[LiveRoom::class.java]
    private lateinit var events: Events
    private val sent = mutableListOf<String>()

    private fun fixture(name: String): String {
        val sample = Json.parseToJsonElement(packedMap(requireNotNull(javaClass.getResource("/server/$name.json")).readText())).jsonObject
        assertEquals(JsonPrimitive(true), sample["madeUp"])
        return sample.getValue("msg").toString()
    }

    private fun fakeLine() {
        room.dial = { _, listener ->
            events = listener
            object : Line {
                override fun send(text: String) = sent.add(text)
                override fun close() = Unit
            }
        }
    }

    private fun deliver(text: String = site + suffix) = page.runOnIdle {
        fakeLine()
        room.receive(text, site)
    }

    @Test fun nearbyPlayDiscardsAnOnlineInviteImmediately() {
        press("Play with no internet")
        val launch = redirect()
        page.runOnIdle {
            fakeLine()
            page.activity.onNewIntent(launch)
        }
        sees("Leave nearby play first.")
        press("OK")
        assertNull(room.incoming)
        press("Back")
        page.waitUntil { "Play with no internet" in everythingSaid }
        assertNull(room.session)
        assertTrue(sent.isEmpty())
    }

    @Test @Config(sdk = [26])
    fun oldPhonesCoverTheDrawingOnlyWhilePaused() {
        press("Draw what you would do")
        drag()
        val activity = page.activity
        val content = requireNotNull(activity.findViewById<android.view.View>(android.R.id.content))
        val original = content.foreground
        val scenario = page.activityRule.scenario
        scenario.moveToState(androidx.lifecycle.Lifecycle.State.STARTED)
        assertTrue(content.foreground is android.graphics.drawable.ColorDrawable)
        assertNotSame(original, content.foreground)
        scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
        assertSame(original, content.foreground)
        sees("You leave at")
        assertEquals(0, activity.window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }

    @Test fun aMarkedAppLinkAlsoWaitsForJoin() {
        val link = site + suffix
        deliver(requireNotNull(tagLink(link, site)))
        page.waitUntil { "Invite link" in everythingSaid }
        assertEquals(link, room.link)
        assertNull(room.session)
        assertTrue(sent.isEmpty())
    }

    @Test fun aTagFillsOnlyTheMaskedFieldAndWaitsForJoin() {
        val link = site + suffix
        val tag = requireNotNull(tagLink(link, site))
        page.runOnIdle {
            fakeLine()
            room.receive(requireNotNull(fromTag(tag, site)), site, fromTag = true)
        }
        page.waitUntil { "Join a room" in everythingSaid && "Invite link" in everythingSaid }
        doesNotSee(suffix.substringAfter('.'))
        page.runOnIdle {
            assertEquals(link, room.link)
            assertNull(room.session)
            assertNull(room.incoming)
        }
    }

    @Test fun badLinksNeverShowTheCodeOrReplaceTheDrawing() {
        press("Draw what you would do")
        drag()
        deliver("$site.bad$suffix")
        sees("That link is for another site.")
        sees("Ask the coach for a player link.")
        doesNotSee(suffix.substringAfter('.'))
        press("OK")
        deliver(site + suffix.replace("play", "coach"))
        sees("That is not a player link.")
        sees("Ask the coach for a player link.")
        press("OK")
        deliver()
        sees("Open this invite?")
        page.activityRule.scenario.recreate()
        page.waitUntil { "Open this invite?" in everythingSaid }
        press("Stay")
        sees("You leave at")
        assertTrue(sent.isEmpty())
    }

    private fun redirect(): Intent {
        if (BuildConfig.ROOM_SITE.isEmpty()) {
            shadowOf(page.activity.packageManager).addActivityIfNotPresent(ComponentName(page.activity, InviteActivity::class.java))
        }
        val link = BuildConfig.ROOM_SITE.ifEmpty { site } + suffix
        val incoming = Intent(Intent.ACTION_VIEW, Uri.parse(link))
        val controller = Robolectric.buildActivity(InviteActivity::class.java, incoming).create()
        val redirect = shadowOf(controller.get()).nextStartedActivity
        assertNull(redirect.data)
        assertNull(redirect.extras)
        assertNull(controller.get().intent.data)
        controller.destroy()
        return redirect
    }

    @Test fun coldLaunchConsumesTheInviteOnlyOnce() {
        val launch = redirect()
        val cold = Robolectric.buildActivity(MainActivity::class.java, launch).create()
        val model = ViewModelProvider(cold.get())[LiveRoom::class.java]
        assertEquals(BuildConfig.ROOM_SITE.isEmpty(), model.invalid != null)
        assertEquals(BuildConfig.ROOM_SITE.isNotEmpty(), model.incoming != null)
        assertNull(InviteActivity.take())
        assertNull(cold.get().intent.data)
        cold.destroy()
    }

    @Test fun warmLaunchUsesACleanIntent() {
        val redirect = redirect()
        page.runOnIdle {
            fakeLine()
            page.activity.onNewIntent(redirect)
        }
        assertNull(page.activity.intent.data)
        if (BuildConfig.ROOM_SITE.isEmpty()) sees("Ask the coach for a player link.") else {
            sees("Joining")
            page.runOnIdle { events.open() }
            assertTrue(sent.single().contains(suffix.substringAfter('.')))
        }
    }

    @Test fun refusalDoesNotEchoTheCode() {
        deliver()
        sees("Joining")
        page.runOnIdle {
            events.open()
            val fault = ServerMsg.Refused("link", suffix, suffix)
            events.message(Json.encodeToString<ServerMsg>(fault))
        }
        sees("Ask the coach for a player link.")
        doesNotSee(suffix.substringAfter('.'))
    }

    @Test fun lostProcessDropsAnUnconfirmedInviteAndRestoresTheSoloDrawing() {
        press("Draw what you would do")
        drag()
        deliver()
        sees("Open this invite?")
        page.runOnIdle { page.activity.viewModelStore.clear() }
        page.activityRule.scenario.recreate()
        page.waitUntil { "You leave at" in everythingSaid }
        doesNotSee("Open this invite?")
        assertNull(room.incoming)
        assertNull(room.session)
        assertTrue(sent.isEmpty())
    }

    @Test fun lostProcessReturnsToJoinWithoutReplayingOrResending() {
        deliver()
        sees("Joining")
        page.runOnIdle {
            events.open()
            events.message(fixture("welcome"))
            events.message(fixture("view-revealed"))
        }
        sees("Replay time")
        val count = sent.size
        page.runOnIdle { page.activity.viewModelStore.clear() }
        page.activityRule.scenario.recreate()
        page.waitUntil { "Join a room" in everythingSaid }
        if (BuildConfig.DEBUG || BuildConfig.ROOM_SITE.isNotEmpty()) sees("Return to room")
        doesNotSee("Replay time")
        assertNull(room.session)
        assertEquals(count, sent.size)
        press("Back")
        sees("Draw what you would do")
    }

    @Test fun warmSwitchWaitsForConsentAndBackReturnsToTheDrawing() {
        press("Draw what you would do")
        drag()
        deliver()
        press("Open invite")
        sees("Joining")
        page.runOnIdle {
            events.open()
            events.message(fixture("welcome"))
            events.message(fixture("view-drawing"))
        }
        val original = room.session
        deliver(site + suffix.replace('b', 'c'))
        sees("Open this invite?")
        press("Stay")
        assertSame(original, room.session)
        press("Back")
        sees("You leave at")
        assertNull(room.session)
    }

    @Config(qualifiers = "w768dp-h1024dp")
    @Test fun anInviteAsksBeforeItEndsTheRoomYouCoach() {
        val keys = "cdefghi".map { it.toString().repeat(22) }
        val ticket = CoachTicket(site, keys[0], keys[1], keys.drop(2), System.currentTimeMillis())
        page.runOnIdle {
            fakeLine()
            assertTrue(room.store(page.activity).saveCoach(ticket))
            room.hostOnline(page.activity, page.activity.bundled(), site)
        }
        sees("Go back to your room")
        val coach = requireNotNull(room.coach)
        deliver()
        sees("Open this invite?")
        press("Stay")
        assertSame(coach, room.coach)
        deliver()
        press("Open invite")
        sees("Joining")
        assertNull(room.coach)
        assertNotNull(room.session)
    }

    @Test fun stillRevealScrubsRotatesAndBackClosesTheTableFirst() {
        Settings.Global.putFloat(page.activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        deliver()
        sees("Joining")
        val raw = fixture("view-revealed")
        val shown = ((serverMsg(raw) as ServerMsg.Page).view as Revealed).now
        val table = Table(page.activity.bundled(), shown)
        page.runOnIdle {
            events.open()
            events.message(fixture("welcome"))
            events.message(raw)
        }
        sees("Play it back")
        doesNotSee("I read it differently")
        sees("Seat 5: no answer.")
        val slider = page.onNodeWithContentDescription("Replay time")
        fun progress() = slider.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current
        assertEquals(table.end.toFloat(), progress(), 0.001f)
        for (i in 0..9) {
            val target = (table.end * i / 10).toFloat()
            slider.performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { assertTrue(it(target)) }
            assertEquals(target, progress(), 0.01f)
            val words = slider.fetchSemanticsNode().config[SemanticsProperties.StateDescription]
            assertTrue("Seat 1." in words && "Seat 5." !in words)
            sees("Seat 5: no answer.")
        }
        val before = progress()
        page.activityRule.scenario.recreate()
        page.waitUntil { "Replay time" in everythingSaid }
        assertEquals(before, progress(), 0.01f)
        press("Open table")
        page.runOnIdle { page.activity.onBackPressedDispatcher.onBackPressed() }
        sees("Replay time")
        page.runOnIdle { page.activity.onBackPressedDispatcher.onBackPressed() }
        sees("Draw what you would do")
    }
}
