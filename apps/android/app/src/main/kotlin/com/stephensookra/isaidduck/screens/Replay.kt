package com.stephensookra.isaidduck.screens

import android.animation.ValueAnimator
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.stephensookra.isaidduck.MapArrow
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.TableWords.seconds
import com.stephensookra.isaidduck.room.live.LiveShown

internal fun motionEnabled(activity: ComponentActivity) = ValueAnimator.areAnimatorsEnabled() &&
    Settings.Global.getFloat(activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0

@Composable
internal fun Replay(
    content: Content, shown: LiveShown, details: RevealDetails, seat: Seat?, guess: MapArrow?, position: MutableDoubleState,
) {
    val table = remember(content, shown) { Table(content, shown, details) }
    Replay(table, shown.id, shown.scene, details, seat, guess, position)
}

@Composable
internal fun Replay(
    table: Table, id: String, scene: PublicScene, details: RevealDetails, seat: Seat?, guess: MapArrow?, position: MutableDoubleState,
) {
    val activity = LocalActivity.current as ComponentActivity
    val view = LocalView.current
    val haptics = LocalHapticFeedback.current
    val currentTable by rememberUpdatedState(table)
    var playing by remember(id) { mutableStateOf(false) }
    var second by position

    // Show the same short introduction as solo. Only an explicit play starts the clock.
    val intro = remember(id) {
        Animatable(if (second < 0 && motionEnabled(activity)) 0f else 1f)
    }
    LaunchedEffect(intro) {
        if (intro.value < 1f) intro.animateTo(1f, tween(600, 250))
        if (second < 0) second = table.end
    }
    DisposableEffect(activity, id) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) playing = false
        }
        activity.lifecycle.addObserver(observer)
        onDispose { activity.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(playing, id) {
        if (!playing) return@LaunchedEffect
        var last = withFrameNanos { it }
        var nextTick = 0L
        while (playing && second < table.end) {
            val frame = withFrameNanos { it }
            if (!playing) break
            second = minOf(table.end, second + (frame - last) / 500_000_000.0)
            last = frame
            if (frame >= nextTick && currentTable.tickAt(second) && view.isHapticFeedbackEnabled) {
                // The platform also checks the system touch feedback setting.
                haptics.performHapticFeedback(HapticFeedbackType.SegmentFrequentTick)
                nextTick = frame + 500_000_000L
            }
        }
        playing = false
    }

    val complete by remember(table) { derivedStateOf { second < 0 || second >= table.end } }
    val status by remember(table) { derivedStateOf { table.replayStatus(second) } }
    ShownMap(
        table.world, scene, table.spot, details, me = seat, guess = guess,
        spotWord = if (complete) details.spotWord else status,
        clock = if (complete) null else ({ second }),
        drawn = { if (second < 0) intro.value else if (complete) 1f else 0f },
    )
    if (table.ribbons.isEmpty()) return
    ReplayTime(table, position) {
        playing = false
        second = it
    }
    QuietButton(if (playing) "Pause" else if (complete) "Play it back" else "Play") {
        if (complete) second = 0.0
        playing = !playing
    }
}

@Composable
private fun ReplayTime(table: Table, position: MutableDoubleState, seek: (Double) -> Unit) {
    val at = position.doubleValue.takeIf { it >= 0 } ?: table.end
    val status = table.replayStatus(at)
    Text("${seconds(at)}   $status", style = Type.strong, color = if (status == "Open") Paint.deepCoral else Paint.ink)
    Slider(
        at.toFloat(),
        { seek(if (it >= table.end.toFloat()) table.end else it.toDouble()) },
        Modifier.heightIn(min = 48.dp).semantics {
            contentDescription = "Replay time"
            val positions = table.ribbons.joinToString(". ") {
                "Seat ${it.arrow.seat.number}. ${TableWords.position(table.world, it, at)}"
            }
            stateDescription = "${seconds(at)}, $status. $positions"
        },
        valueRange = 0f..table.end.toFloat(),
    )
}
