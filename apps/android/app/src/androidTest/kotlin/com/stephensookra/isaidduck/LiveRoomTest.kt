package com.stephensookra.isaidduck

import android.Manifest
import android.os.Build
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LiveRoomTest : Hands<MainActivity>(MainActivity::class.java) {
    @Test fun joinsWithAPlayerLink() {
        assumeTrue("Live room testing needs a debug build.", BuildConfig.DEBUG)
        val link = InstrumentationRegistry.getArguments().getString("roomInvite").orEmpty()
        assumeTrue("Give roomInvite a fresh player link to run this test.", link.isNotBlank())
        if (Build.VERSION.SDK_INT >= 37) {
            InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(
                page.activity.packageName, Manifest.permission.ACCESS_LOCAL_NETWORK,
            )
        }
        press("Join a room")
        page.onNode(hasContentDescription("Invite link")).performTextReplacement(link)
        press("Join")
        page.waitUntil(15000) { "Live room / Connected" in everythingSaid }
        sees("Seat ")
        press("Back")
    }
}
