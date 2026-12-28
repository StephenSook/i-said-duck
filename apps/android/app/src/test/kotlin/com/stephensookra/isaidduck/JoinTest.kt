package com.stephensookra.isaidduck

import android.content.Intent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.text.AnnotatedString
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.screens.inviteMask
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class JoinTest : Hands<MainActivity>(MainActivity::class.java) {
    @Test fun aboutExplainsTheKeyAndOnlyLinksToTheRoomSite() {
        press("About")
        sees("The room makes your key. This phone sends it back each time you rejoin.")
        sees("The room gets your seat number, arrow, times and the word you tap.")
        sees("Nobody types a name.")
        sees("Bluetooth links the phones.")
        sees("The app reads camera frames in memory and does not save them.")
        sees("Leave it to erase the file.")
        sees("The room empties 24 hours after it opens.")
        sees("four rooms")
        sees("Remove last line")
        doesNotSee("Your key stays on this phone")
        if (BuildConfig.ROOM_SITE.isBlank()) {
            doesNotSee("Privacy policy")
        } else {
            press("Privacy policy")
            val intent = shadowOf(page.activity).nextStartedActivity
            assertEquals(Intent.ACTION_VIEW, intent.action)
            assertEquals(BuildConfig.ROOM_SITE.trimEnd('/') + "/privacy", intent.dataString)
        }
    }

    @Test fun typingKeepsTheWholeInviteButOnlySpeaksTheMask() {
        press("Join a room")
        val field = page.onNode(hasContentDescription("Invite link"))
        for (part in listOf("i", "s", "aidduck-nearby:2:e30")) {
            field.performTextInput(part)
            val spoken = field.fetchSemanticsNode().config
            assertEquals("Code pasted", spoken[SemanticsProperties.EditableText].text)
            assertEquals("Code pasted", spoken[SemanticsProperties.InputText].text)
        }
        doesNotSee("isaidduck-nearby:")
        press("Join")
        sees("This code is from another version of the app.")
    }

    @Test fun inviteOffsetsStayInOrderAndReachBothEnds() {
        for (size in listOf(0, 1, 2, 11, 500)) {
            val shown = inviteMask.filter(AnnotatedString("a".repeat(size)))
            val length = shown.text.length
            assertEquals(if (size == 0) "" else "Code pasted", shown.text.text)
            val forward = (0..size).map(shown.offsetMapping::originalToTransformed)
            val back = (0..length).map(shown.offsetMapping::transformedToOriginal)
            assertEquals(forward.sorted(), forward)
            assertEquals(back.sorted(), back)
            assertEquals(0, forward.first())
            assertEquals(0, back.first())
            assertEquals(length, forward.last())
            assertEquals(size, back.last())
        }
    }

    @Test fun oneScannerRejectsOtherVersionsBeforeBluetooth() {
        sees("Play with no internet")
        press("Join a room")
        sees("Scan code")
        page.onNode(hasContentDescription("Invite link")).performTextReplacement("isaidduck-nearby:2:e30")
        press("Join")
        sees("This code is from another version of the app.")
        doesNotSee("isaidduck-nearby:")
        press("Back")
    }

    @Test fun joinRejectsOtherSites() {
        if (!BuildConfig.DEBUG && BuildConfig.ROOM_SITE.isBlank()) {
            sees("Join a room")
        } else {
            press("Join a room")
            page.onNode(hasContentDescription("Invite link")).performTextReplacement(
                "https://elsewhere.invalid/play#aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb",
            )
            press("Join")
            sees("That link is for another site.")
            press("Back")
        }
        press("Draw what you would do")
        sees("All five are you")
    }
}
