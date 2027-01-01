package com.stephensookra.isaidduck

import android.Manifest
import android.graphics.Bitmap
import android.os.Looper
import android.provider.Settings
import androidx.compose.ui.geometry.Offset
import androidx.activity.ComponentActivity
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.*
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import com.stephensookra.isaidduck.screens.CoachSentence
import com.stephensookra.isaidduck.screens.TableScreen
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSpeechRecognizer

@RunWith(AndroidJUnit4::class)
class TableScreenTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    /** A round that is not finished comes back after the app closes, so it needs a way out. */
    @Test fun aStartedRoundHasAWayBackToTheFirstPage() {
        page.setContent { Look { App(page.activity.bundled()) } }
        doesNotSee("Start over")
        press("Draw what you would do")
        press("Stay here")
        press("Lock my arrow")
        press("Start over")
        press("Keep playing")
        sees("Seat 2 of 5")
        sees("Show it now, with 1 of 5")
        sees("Join a room")
        press("Join a room")
        sees("Scan code")
        press("Back")
        sees("Seat 2 of 5")
        sees("Show it now, with 1 of 5")
        repeat(4) {
            press("Stay here")
            press("Lock my arrow")
        }
        press("Show all five")
        press("Start over")
        press("Start again")
        sees("Draw what you would do")
        doesNotSee("Start over")
    }

    @Test fun aLookAtTheJoinPageKeepsAWordThatIsNotSentYet() {
        page.setContent { Look { App(page.activity.bundled()) } }
        press("Draw what you would do")
        press("Stay here")
        press("Lock with a reason")
        val word = page.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.ToggleableState)).onFirst()
        word.performScrollTo().performClick()
        word.assertIsOn()
        press("Join a room")
        sees("Scan code")
        doesNotSee("Which word did you act on?")
        press("Back")
        sees("Which word did you act on?")
        page.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.ToggleableState)).onFirst().assertIsOn()
        press("I took it this way")
        sees("Seat 2 of 5")
    }

    @Test fun aReplayStopsWhileThePlayerLooksAtTheJoinPage() {
        fun wait() {
            page.mainClock.advanceTimeBy(300)
            shadowOf(Looper.getMainLooper()).idle()
        }
        fun touch(words: String) = page.onNode(hasClickAction() and (hasText(words) or hasContentDescription(words))).performSemanticsAction(SemanticsActions.OnClick)
        page.setContent { Look { App(page.activity.bundled()) } }
        press("Draw what you would do")
        repeat(5) {
            press("Stay here")
            press("Lock my arrow")
        }
        press("Show all five")
        page.onNodeWithContentDescription("Play it back").performScrollTo()
        page.waitForIdle()
        page.mainClock.autoAdvance = false
        try {
            page.onNodeWithContentDescription("Play it back").performClick()
            wait()
            sees("Pause")
            touch("Join a room")
            wait()
            sees("Scan code")
            touch("Back")
            wait()
            doesNotSee("Pause")
            // It stopped on its way and did not run to its end behind the other page.
            doesNotSee("Play it back")
            sees("Play")
        } finally {
            page.mainClock.autoAdvance = true
        }
    }

    @Test @Config(sdk = [36]) fun theMicrophoneStopsWhileThePlayerLooksAtTheJoinPage() {
        shadowOf(page.activity.application).grantPermissions(Manifest.permission.RECORD_AUDIO)
        ShadowSpeechRecognizer.setIsOnDeviceRecognitionAvailable(true)
        val seen = mutableStateOf(true)
        page.setContent { Look { CompositionLocalProvider(LocalSeen provides seen.value) { CoachSentence("Your sentence", "Clear the box") {} } } }
        page.onNodeWithContentDescription("Say the sentence").performClick()
        page.waitForIdle()
        shadowOf(Looper.getMainLooper()).idle()
        val recognizer = ShadowSpeechRecognizer.getLatestSpeechRecognizer()
        assertNotNull(recognizer)
        assertFalse(shadowOf(recognizer).isDestroyed)
        sees("Cancel dictation")
        page.runOnIdle { seen.value = false }
        page.waitForIdle()
        assertTrue(shadowOf(recognizer).isDestroyed)
        sees("Say the sentence")
    }

    @Test fun onlyRevealedAnswersCanOpenTheTable() {
        val content = page.activity.bundled()
        page.setContent { Look { App(content) } }
        fun closed() {
            doesNotSee("Open table")
            page.onNodeWithTag("table").assertDoesNotExist()
        }
        closed()
        press("Draw what you would do")
        repeat(5) {
            closed()
            press("Stay here")
            press("Lock my arrow")
        }
        closed()
        press("Show all five")
        press("Open table")
        sees("All five are you")
        sees("Seat 5. Stays put")
        press("Turn left")
        press("Turn right")
        page.onNodeWithTag("table").performScrollTo().performTouchInput { swipeLeft() }
        page.onNode(hasContentDescription("Time")).performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { assertTrue(it(0f)) }
        sees("Before they go in")
        val spoken = page.onNode(hasContentDescription("Time")).fetchSemanticsNode()
            .config[androidx.compose.ui.semantics.SemanticsProperties.StateDescription]
        for (seat in Seat.all) {
            val dot = content.scenes.first().scene.dot(seat)
            val location = content.world.location(dot)
            assertTrue(spoken.contains("Seat ${seat.number}. Stays put $location"))
        }
        val seat = page.onNode(hasText("Seat 2.", substring = true))
        val follow = "Tap a path or a seat to follow it."
        sees(TableWords.GUIDE)
        page.onNodeWithText(follow).assertDoesNotExist()
        assertTrue(seat.fetchSemanticsNode().config[SemanticsActions.OnClick].label == follow)
        val top = seat.performScrollTo().fetchSemanticsNode().positionInRoot.y
        seat.performClick().assertIsOn()
        sees("Following seat 2.")
        assertEquals("The seats jumped", top, seat.fetchSemanticsNode().positionInRoot.y, 0.5f)
        page.onNodeWithText(follow).assertDoesNotExist()
        seat.performClick().assertIsOff()
        press("Back to arrows")
        sees("Nobody moved.")
        press("Change the words")
        closed()
        press("Back to the arrows")
        sees("Nobody moved.")
    }

    @Test fun earlyRevealLeavesMissingSeatsEmpty() {
        val content = page.activity.bundled()
        page.setContent { Look { App(content) } }
        press("Draw what you would do")
        press("Stay here")
        press("Lock my arrow")
        doesNotSee("Open table")
        press("Show it now, with 1 of 5")
        press("Open table")
        doesNotSee("All five are you")
        sees("Seat 1. Stays put")
        for (seat in 2..5) sees("Seat $seat. No answer")
    }

    private fun picture(name: String, scale: Float = 1f) {
        Settings.Global.putFloat(page.activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        val content = page.activity.bundled()
        var room = Room(content)
        fun send(role: Role, msg: ClientMsg) {
            room = (room.apply(role, msg) as Step.Done).room
        }
        send(Role.Coach, ClientMsg.Seal(room.roundId, "Cover the corner.", listOf(Goal.OneClears)))
        val scene = content.scenes.first().scene
        val places = content.places.getValue(scene.id)
        for ((i, seat) in Seat.all.withIndex()) {
            val draft = if (i == 4) stayOn(scene.dot(seat)) else {
                val nameOfPlace = listOf("Back yard", "The corner", "Low road", "Middle gap")[i]
                Draft(places.first { it.name == nameOfPlace }.routeFrom.getValue(seat), listOf(0.0, 6.0, 2.0, 4.0)[i])
            }
            send(Role.Player(seat), ClientMsg.Lock(room.roundId, draft))
        }
        send(Role.Coach, ClientMsg.Reveal(room.roundId))
        val shown = (room.viewFor(Role.Coach) as View.Revealed).now
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(scale)) {
                Look { TableScreen(content, shown) {} }
            }
        }
        page.mainClock.advanceTimeBy(600)
        sees("The spot stays open for 0.59 s after the first attacker goes in at 8 s.")
        sees("Seat 5. Stays put")
        checkButtons()
        val bitmap = page.onRoot().captureToImage().asAndroidBitmap()
        val file = File("build/reports/table/$name.png")
        file.parentFile!!.mkdirs()
        file.outputStream().use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
        val row = page.onNode(hasText("Seat 2.", substring = true) and isToggleable())
        val top = row.performScrollTo().fetchSemanticsNode().positionInRoot.y
        for (seat in Seat.all) {
            val other = page.onNode(hasText("Seat ${seat.number}.", substring = true) and isToggleable())
            other.performSemanticsAction(SemanticsActions.OnClick)
            assertEquals("The seats jumped for seat ${seat.number}", top, row.fetchSemanticsNode().positionInRoot.y, 0.5f)
            other.performSemanticsAction(SemanticsActions.OnClick)
        }
        val canvas = page.onNodeWithTag("table")
        if (bitmap.width < bitmap.height) canvas.performScrollTo()
        val before = canvas.captureToImage().asAndroidBitmap()
        page.mainClock.advanceTimeBy(2000)
        assertTrue("The table moved on its own", before.sameAs(canvas.captureToImage().asAndroidBitmap()))
        val model = Table(content, shown)
        val dp = page.density.density.toDouble()
        canvas.performTouchInput {
            val projection = TableProjection(model, width / dp, height / dp, -0.55)
            val post = projection.project(scene.dot(Seat(5)), 2.0)
            click(Offset((post.x * dp).toFloat(), (post.y * dp).toFloat()))
        }
        sees("Following seat 5")
        val following = canvas.captureToImage().asAndroidBitmap()
        assertTrue("Following did not highlight the post", !before.sameAs(following))
        press("Turn right")
        assertTrue("Turning did not move the table", !following.sameAs(canvas.captureToImage().asAndroidBitmap()))
        press("Back to arrows")
    }

    @Test @Config(sdk = [36], qualifiers = "w360dp-h640dp-mdpi")
    fun smallPhone() = picture("small")

    @Test @Config(sdk = [36], qualifiers = "w390dp-h844dp-mdpi")
    fun phone() = picture("phone")

    @Test @Config(sdk = [36], qualifiers = "w844dp-h390dp-land-mdpi")
    fun landscape() = picture("landscape")

    @Test @Config(sdk = [36], qualifiers = "w1366dp-h768dp-land-mdpi")
    fun wide() = picture("wide")

    @Test @Config(sdk = [36], qualifiers = "w1440dp-h900dp-land-mdpi")
    fun tablet() = picture("tablet")

    @Test @Config(sdk = [36], qualifiers = "w844dp-h390dp-land-mdpi")
    fun largeLandscape() = picture("large-landscape", 2f)

    @Test @Config(sdk = [36], qualifiers = "w1366dp-h768dp-land-mdpi")
    fun largeTablet() = picture("large-tablet", 2f)

    @Test @Config(sdk = [36], qualifiers = "w900dp-h1440dp-mdpi")
    fun tallTablet() = picture("tall", 2f)

    @Test @Config(sdk = [36], qualifiers = "w360dp-h640dp-mdpi")
    fun largeText() = picture("large", 2f)
}
