package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.Role
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.screens.Draw
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DragTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    @Test fun aShortLineGetsOneHintOnlyOnLiftAndCanLock() {
        val game = Game(page.activity.bundled())
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, Sentences.FIRST, listOf(Goal.OneClears)) })
        val (seat, view) = checkNotNull(game.player)
        var locked = false
        page.setContent { Look { Draw(game, seat, view, 0) { locked = true } } }
        val map = page.onNodeWithTag("map").performScrollTo()
        val hint = page.onNodeWithText(Sentences.behindAWall.toList().joinToString(" "))
        map.performTouchInput {
            fun at(x: Int, y: Int) = Offset(width * x / 76f, height * y / 52f)
            down(at(6, 6))
            moveTo(at(24, 2))
            moveTo(at(33, 2))
        }
        hint.assertDoesNotExist()
        val path = checkNotNull(game.desk.sketch.stroke).path
        assertTrue(path.size > 1 && path.last().x < 25)
        val top = map.fetchSemanticsNode().positionInRoot.y
        map.performTouchInput { up() }
        hint.assertExists()
        assertEquals(top, map.fetchSemanticsNode().positionInRoot.y, 0.5f)
        assertEquals(path, game.desk.sketch.stroke?.path)
        press("Lock my arrow")
        assertTrue(locked)
    }

    @Test fun pickingAPlaceSendsItsLevelAndDrawingAgainClearsIt() {
        val game = Game(page.activity.bundled())
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, Sentences.FIRST, listOf(Goal.OneClears)) })
        val (seat, view) = checkNotNull(game.player)
        val place = game.content.places.getValue(view.round.scene.id).first().copy(level = 2)
        val levels = mutableListOf<Int>()
        page.setContent {
            Look {
                Draw(game, seat, view, 0, listOf(place)) { levels.add(game.desk.sketch.liveMove(it).endLevel) }
            }
        }
        page.onNodeWithText("Drag where you go").assertExists()
        page.onNodeWithText("Or choose a place.").assertDoesNotExist()
        page.onNodeWithContentDescription("Or choose a place.", substring = true).assertExists()
        pick("Go to", place.name)
        page.onNodeWithText("Drag where you go").assertDoesNotExist()
        page.onNodeWithContentDescription("Drag where you go", substring = true).assertExists()
        press("Lock my arrow")
        page.runOnIdle { game.sketch { walk(requireNotNull(stroke)) } }
        press("Lock my arrow")
        assertEquals(listOf(2, 0), levels)
    }

    @Test fun sixtyMovesReuseTheBoardAndAllItsText() {
        val game = Game(page.activity.bundled())
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, Sentences.FIRST, listOf(Goal.OneClears)) })
        val (seat, view) = checkNotNull(game.player)
        val dot = view.round.scene.dot(seat)
        val size = game.content.world.size
        val work = MapWork()
        page.setContent {
            CompositionLocalProvider(LocalMapWork provides work) {
                Look { Draw(game, seat, view, 0) }
            }
        }
        page.mainClock.advanceTimeBy(500)
        val map = page.onNodeWithTag("map").performScrollTo()
        fun frame() = map.captureToImage().asAndroidBitmap()
        val start = frame()
        val mapTop = map.fetchSemanticsNode().positionInRoot.y
        val boards = work.boards
        val measures = work.measures
        val layers = work.layers
        assertTrue(boards > 0 && measures >= view.round.scene.players.size && layers > 0)

        // Go down the clear strip beside the first wall and back. Draw each move separately.
        map.performTouchInput { down(Offset((dot.x / size.w * width).toFloat(), (dot.y / size.h * height).toFloat())) }
        for (i in 1..60) {
            val before = work.frames
            val y = dot.y + minOf(i, 60 - i)
            map.performTouchInput { moveTo(Offset((dot.x / size.w * width).toFloat(), (y / size.h * height).toFloat())) }
            val image = frame()
            if (i == 30) assertTrue("The arrow never appeared", !start.sameAs(image))
            image.recycle()
            assertTrue("Move $i did not draw", work.frames > before)
            val stroke = checkNotNull(game.desk.sketch.stroke)
            assertEquals(i + 1, stroke.path.size)
            assertEquals(y, stroke.path.last().y, 0.1)
            assertEquals(stroke.path.size, stroke.strokes.size)
        }
        map.performTouchInput { up() }
        start.recycle()
        frame().recycle()
        sees("You leave at 0 s and get there at")
        assertEquals(mapTop, map.fetchSemanticsNode().positionInRoot.y, 0.5f)
        assertEquals("Board builds", boards, work.boards)
        assertEquals("Map text measurements", measures, work.measures)
        assertEquals("Layer recordings", layers, work.layers)
    }
}
