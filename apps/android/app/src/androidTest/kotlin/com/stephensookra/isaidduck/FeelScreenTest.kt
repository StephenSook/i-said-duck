package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.FontScale
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isOff
import androidx.compose.ui.test.isOn
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.screens.OneWord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class FeelScreenTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    @Test fun optionalChoiceAtDoubleTextOnASmallPhone() {
        val content = page.activity.bundled()
        val record = content.scenes.first()
        val notes = LiveNotes("Made-up round", content.habits.first().early, record.spot)
        val round = LiveRound("practice", record.scene, notes, "Clear it.", record.roundEndsAt)
        val sent = mutableListOf<Reason>()
        val room = mutableStateOf(ReasonRoom.Live)
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) {
                Look {
                    Box(Modifier.width(320.dp)) {
                        Page("Live room", Paint.sun, null, footer = {}) {
                            OneWord(round, room.value) { sent.add(it) }
                        }
                    }
                }
            }
        }
        sees("Were you sure?")
        val sure = page.onNode(hasText("Sure"))
        val guessing = page.onNode(hasText("Guessing"))
        sure.assert(isOff())
        guessing.assert(isOff())
        press("clear")
        press("I chose this")
        assertEquals(Reason("clear", "chose-it"), sent.single())
        press("Sure")
        sure.assert(isOn())
        press("Guessing")
        sure.assert(isOff())
        guessing.assert(isOn())
        assertEquals("Not selected", sure.fetchSemanticsNode().config[SemanticsProperties.StateDescription])
        assertEquals("Selected", guessing.fetchSemanticsNode().config[SemanticsProperties.StateDescription])
        for (button in listOf(sure, guessing)) {
            val layouts = mutableListOf<TextLayoutResult>()
            button.performScrollTo().performSemanticsAction(SemanticsActions.GetTextLayoutResult) { assertTrue(it(layouts)) }
            // hasVisualOverflow is also true for a word that is shorter than the room it has.
            val word = layouts.single()
            assertEquals(1, word.lineCount)
            assertTrue(word.multiParagraph.maxIntrinsicWidth <= word.size.width + 1)
            assertFalse(word.didOverflowHeight)
        }
        checkButtons()
        press("I took it this way")
        assertEquals(Reason("clear", "took-it-this-way", "guessing"), sent.last())
        press("Guessing")
        guessing.assert(isOff())
        press("I chose this")
        assertEquals(Reason("clear", "chose-it"), sent.last())
        assertEquals(3, sent.size)
        press("Sure")
        page.runOnIdle { room.value = ReasonRoom.Nearby }
        doesNotSee("Were you sure?")
        doesNotSee("Guessing")
        doesNotSee("Sure")
        press("clear")
        press("I chose this")
        assertEquals(4, sent.size)
        assertEquals(Reason("clear", "chose-it"), sent.last())
    }
}
