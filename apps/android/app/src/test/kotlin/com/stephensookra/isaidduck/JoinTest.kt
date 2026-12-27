package com.stephensookra.isaidduck

import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class JoinTest : Hands<MainActivity>(MainActivity::class.java) {
    @Test fun anotherSiteCannotTakeASeat() {
        press("Join a room")
        if (!BuildConfig.DEBUG && BuildConfig.ROOM_SITE.isEmpty()) {
            sees("Rooms are not open yet.")
        } else {
            page.onNode(hasContentDescription("Invite link")).performTextReplacement(
                "https://elsewhere.invalid/play#aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb",
            )
            press("Join")
            sees("That link is for another site.")
        }
        press("Back")
        press("Draw what you would do")
        sees("All five are you")
    }
}
