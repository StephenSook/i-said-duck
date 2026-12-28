package com.stephensookra.isaidduck

import android.content.Intent
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf

/** Runs on the computer only. On a phone the share sheet belongs to Android and shows the owner's contacts. */
@RunWith(AndroidJUnit4::class)
class ShareTest : Hands<MainActivity>(MainActivity::class.java) {
    @Test
    fun theSharedCardSaysItIsMadeUpAndDatesItsCounts() {
        press("Draw what you would do")
        pick("Go to", "The corner")
        pick("Ability", "Drone")
        press("Lock my arrow")
        press("Show it now, with 1 of 5")
        press("Write the last line")
        press("Make the card")
        press("Share this card")

        val sheet = shadowOf(page.activity).nextStartedActivity
        assertEquals(Intent.ACTION_CHOOSER, sheet?.action)
        @Suppress("DEPRECATION") // The replacement needs Android 13. The app runs on Android 8.
        val card = sheet.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
        assertEquals(Intent.ACTION_SEND, card.action)
        val words = card.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        for (part in listOf("30 of 50 rounds, Jan 10, 2030 to Apr 10, 2030", "Made-up teams on a made-up map.", "Use this card the day before. Keep it out of the match.")) assertTrue("\"$part\" is missing from: $words", part in words)
    }
}
