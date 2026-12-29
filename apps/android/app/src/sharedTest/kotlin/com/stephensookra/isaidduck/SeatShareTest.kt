package com.stephensookra.isaidduck

import android.content.ActivityNotFoundException
import android.content.ContextWrapper
import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.IntentCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.nearby.*
import com.stephensookra.isaidduck.screens.About
import com.stephensookra.isaidduck.screens.CoachScreen
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SeatShareTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    @Test fun reportWithoutBrowser() {
        val context = object : ContextWrapper(page.activity) {
            override fun startActivity(intent: Intent) {
                assertEquals(Intent.ACTION_VIEW, intent.action)
                assertEquals("https", intent.data?.scheme)
                assertEquals("github.com", intent.data?.host)
                assertEquals("/StephenSook/i-said-duck/issues", intent.data?.path)
                throw ActivityNotFoundException()
            }
        }
        page.setContent {
            CompositionLocalProvider(LocalContext provides context) { Look { About {} } }
        }
        doesNotSee("No browser is available.")
        press("Report a problem")
        sees("No browser is available.")
    }

    @Test fun onlyTheSeatOnScreen() {
        val rounds = NearbyRounds(page.activity.bundled(), page.activity.shared("scenes.json"))
        val codes = (1..5).map { writeCode("""{"madeUp":true,"seat":$it}""") }
        var taken by mutableStateOf(emptySet<Int>())
        val context = object : ContextWrapper(page.activity) {
            var sent: Intent? = null
            override fun startActivity(intent: Intent) { sent = intent }
        }
        page.setContent {
            val desk = DeskView(codes, 0, LinkState.READY, DeskPhase.JOINING, null, null, 0, null, taken = taken)
            CompositionLocalProvider(LocalContext provides context) {
                Look { CoachScreen(rounds, desk, {}, {}) }
            }
        }
        for (index in 0..1) {
            if (index > 0) press("Next seat")
            sees("QR code for seat ${index + 1}")
            press("Send this code")
            val chooser = checkNotNull(context.sent)
            assertEquals(Intent.ACTION_CHOOSER, chooser.action)
            val send = checkNotNull(IntentCompat.getParcelableExtra(chooser, Intent.EXTRA_INTENT, Intent::class.java))
            assertEquals(Intent.ACTION_SEND, send.action)
            assertEquals("text/plain", send.type)
            assertTrue(send.getStringExtra(Intent.EXTRA_TEXT) == codes[index])
            assertTrue(send.clipData?.description?.extras?.getBoolean("android.content.extra.IS_SENSITIVE") == true)
            assertFalse(send.hasExtra(Intent.EXTRA_TITLE))
            assertFalse(send.hasExtra(Intent.EXTRA_SUBJECT))
            assertFalse(send.hasExtra(Intent.EXTRA_STREAM))
            page.runOnIdle { taken = taken + (index + 1) }
            doesNotSee("Send this code")
            doesNotSee("QR code for seat")
        }
    }
}
