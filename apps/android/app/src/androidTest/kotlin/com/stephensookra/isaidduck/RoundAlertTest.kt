package com.stephensookra.isaidduck

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** The alert as the phone itself holds it. */
@RunWith(AndroidJUnit4::class)
class RoundAlertTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val alerts = RoomAlerts()

    private fun shown(): List<Notification> {
        // The phone takes a moment to post or to remove one.
        Thread.sleep(700)
        return manager.activeNotifications.map { it.notification }
    }

    @Before
    fun allow() {
        if (Build.VERSION.SDK_INT >= 33) InstrumentationRegistry.getInstrumentation().uiAutomation
            .grantRuntimePermission(context.packageName, Manifest.permission.POST_NOTIFICATIONS)
        // The app offers alerts only inside a room, and turns them off without one.
        alerts.update(RoomProgress())
        alerts.enable(context, true)
        alerts.background(true)
    }

    @After
    fun clear() = clearRoomAlerts(context)

    @Test
    fun aNewRoundIsNoticedAndTheOtherLinesStayQuiet() {
        val quiet = shown().single()
        assertEquals("Room open.", quiet.extras.getString(Notification.EXTRA_TITLE))
        assertEquals(NotificationManager.IMPORTANCE_LOW, manager.getNotificationChannel(quiet.channelId).importance)

        alerts.update(RoomProgress(drawing = "one"))
        val round = shown().single()
        assertEquals("A new round is ready", round.extras.getString(Notification.EXTRA_TITLE))
        assertEquals("Draw your arrow.", round.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(NotificationManager.IMPORTANCE_HIGH, manager.getNotificationChannel(round.channelId).importance)

        alerts.update(RoomProgress(opened = true))
        assertEquals("The arrows are open.", shown().single().extras.getString(Notification.EXTRA_TITLE))
        alerts.update(RoomProgress(drawing = "one"))
        assertTrue("The same round alerted twice", shown().isEmpty())
        alerts.update(RoomProgress(drawing = "two"))
        assertEquals(1, shown().size)
        // The line can drop during one round and come back during the next, with the old alert still there.
        alerts.update(RoomProgress(drawing = "three"))
        assertEquals("The next round replaced the alert without a sound", 0,
            shown().single().flags and Notification.FLAG_ONLY_ALERT_ONCE)
        alerts.background(false)
        assertTrue("It stayed after the player came back", shown().isEmpty())
    }

    @Test
    fun onlyOurOwnAlertOpensTheRoom() {
        assertNull(roundTap(context, Intent(context, MainActivity::class.java).setAction("round.Live.made-up")))
        alerts.update(RoomProgress(drawing = "three"))
        val ours = shown().single()
        assertNull(roundTap(context, Intent(context, MainActivity::class.java).setAction("round.Live.made-up")))

        val phone = InstrumentationRegistry.getInstrumentation()
        val opened = phone.addMonitor(MainActivity::class.java.name, null, false)
        val id = manager.activeNotifications.single().id
        ours.contentIntent.send()
        val page = phone.waitForMonitorWithTimeout(opened, 10_000)
        assertNotNull("The tap opened nothing", page)
        assertTrue("Opening the app left the alert behind", shown().isEmpty())
        // Opening the app takes the alert away, so put the same one back to ask about the same tap.
        manager.notify(id, ours)
        assertEquals(1, shown().size)
        assertEquals(RoundTap.Live, roundTap(context, page!!.intent))
        page.finish()
    }
}
