package com.stephensookra.isaidduck

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver

private const val CHANNEL = "room"
private const val WAITING = 1
private const val OPEN = 2
private const val ROUND = 3
internal enum class RoundTap { Live, Nearby }

// MainActivity is exported. Only a tap matching our current notification can restore a saved seat.
internal fun roundTap(context: Context, intent: Intent): RoundTap? {
    val action = intent.action ?: return null
    val target = RoundTap.entries.firstOrNull { action.startsWith("round.$it.") } ?: return null
    val tap = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).setAction(action),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_NO_CREATE) ?: return null
    val manager = context.getSystemService(NotificationManager::class.java) ?: return null
    return target.takeIf { manager.activeNotifications.any { it.id == ROUND && it.notification.contentIntent == tap } }
}

internal fun clearRoomAlerts(context: Context) {
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    manager.cancel(WAITING)
    manager.cancel(OPEN)
    manager.cancel(ROUND)
}

// Room callbacks still run when the activity's Compose clock is stopped.
internal class RoomAlerts(private val nearby: Boolean = false) {
    private val notices = RoomNotices()
    private var app: Context? = null
    private var progress: RoomProgress? = null
    private var background = false
    var enabled by mutableStateOf(false)
        private set

    fun enable(context: Context, on: Boolean) {
        app = context.applicationContext
        notices.enabled = on
        update(progress)
    }

    fun background(away: Boolean) {
        background = away
        update(progress)
    }

    fun update(room: RoomProgress?) {
        progress = room
        val changed = notices.changed(room, background)
        enabled = notices.enabled
        val context = app ?: return
        if (!changed) return
        val text = notices.text
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (text == null || room == null) {
            clearRoomAlerts(context)
            return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val id = if (room.opened) OPEN else if (notices.body != null) ROUND else WAITING
        // The other lines only change quietly. A new round is waiting for this person, so it may make a sound.
        val name = if (id == ROUND) "round" else CHANNEL
        val channel = if (id == ROUND) NotificationChannel(name, "New rounds", NotificationManager.IMPORTANCE_HIGH)
        else NotificationChannel(name, "Room updates", NotificationManager.IMPORTANCE_LOW).apply {
            setSound(null, null)
            enableVibration(false)
        }
        manager.createNotificationChannel(channel)
        val intent = Intent(context, MainActivity::class.java)
        if (notices.body != null) {
            val target = if (nearby) RoundTap.Nearby else RoundTap.Live
            intent.action = "round.$target.${java.util.UUID.randomUUID()}"
        }
        val back = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
        val note = Notification.Builder(context, name)
            .setSmallIcon(R.drawable.icon_one_colour)
            .setContentTitle(text)
            .setContentText(notices.body)
            .setContentIntent(back)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(id != ROUND)
            .setShowWhen(false)
            .setLocalOnly(true)
            .setAutoCancel(notices.body == null)
            .setTimeoutAfter(minOf(86_400_000L, room.timeLeft.coerceAtLeast(1L)))
            .build()
        for (other in listOf(WAITING, OPEN, ROUND)) if (other != id) manager.cancel(other)
        try {
            manager.notify(id, note)
        } catch (_: SecurityException) {
            notices.enabled = false
            enabled = false
        }
    }
}

internal val LocalAlerts = staticCompositionLocalOf<RoomAlerts?> { null }

@Composable
internal fun WithAlerts(alerts: RoomAlerts, content: @Composable () -> Unit) {
    val activity = LocalActivity.current as ComponentActivity
    DisposableEffect(activity, alerts) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> alerts.background(false)
                Lifecycle.Event.ON_STOP -> if (!activity.isChangingConfigurations) alerts.background(true)
                else -> Unit
            }
        }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            alerts.background(false)
        }
    }
    CompositionLocalProvider(LocalAlerts provides alerts, content = content)
}

@Composable
internal fun TellMe(waiting: Boolean, available: Boolean = true, message: @Composable (Modifier) -> Unit = {}) {
    val alerts = LocalAlerts.current
    if (!available || alerts == null) return message(Modifier)
    val activity = LocalActivity.current as ComponentActivity
    var declined by remember(alerts) { mutableStateOf(false) }
    fun choose(allowed: Boolean) {
        val on = allowed && activity.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() == true
        declined = !on
        alerts.enable(activity, on)
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission(), ::choose)
    var modifier: Modifier = Modifier
    if (alerts.enabled) {
        QuietButton("Stop room alerts", colour = Paint.ink) { alerts.enable(activity, false) }
    } else {
        val hint = "See updates on your lock screen. A new round can make a sound."
        val offer = "Tell me when something happens"
        fun request() {
            if (Build.VERSION.SDK_INT >= 33 &&
                activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) ask.launch(Manifest.permission.POST_NOTIFICATIONS) else choose(true)
        }
        if (declined) Text("Alerts are off. You can keep playing.", style = Type.small)
        if (waiting) {
            if (!declined) Text(hint, style = Type.small)
            QuietButton(offer, colour = Paint.ink, onClick = ::request)
        } else {
            // Keep the same action on the room message for TalkBack.
            modifier = Modifier.semantics {
                customActions = listOf(CustomAccessibilityAction(if (declined) offer else "$hint $offer") { request(); true })
            }
        }
    }
    message(modifier)
}
