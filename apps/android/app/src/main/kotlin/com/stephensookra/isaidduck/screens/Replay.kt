package com.stephensookra.isaidduck.screens

import android.animation.ValueAnimator
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.height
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
import com.stephensookra.isaidduck.BigPage
import com.stephensookra.isaidduck.Circles
import com.stephensookra.isaidduck.coachPen
import com.stephensookra.isaidduck.LocalSeen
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
    content: Floor, shown: LiveShown, details: RevealDetails, seat: Seat?, guess: MapArrow?, position: MutableDoubleState,
) {
    val table = remember(content, shown) { Table(content, shown, details) }
    Replay(table, shown.id, shown.scene, details, seat, guess, position)
}

internal fun RevealDetails.mapArrows() = arrows.map {
    MapArrow(it.seat, it.draft.path, it.draft.stamp, it.headAt, it.draft.hold)
}

@Composable
internal fun openPage(sentence: String, scene: PublicScene, details: RevealDetails, table: Table, time: DoubleState): BigPage.Open {
    val word by remember(table, time, details) { derivedStateOf {
        val second = time.doubleValue
        if (second < 0 || second >= table.end) details.spotWord else table.replayStatus(second)
    } }
    val count = listOfNotNull(details.planCount, details.feelLine).joinToString(" ")
    return BigPage.Open(sentence, count, table.world, scene, table.spot, details.mapArrows(), details.arrows, word)
}

@Composable
internal fun Replay(
    table: Table, id: String, scene: PublicScene, details: RevealDetails, seat: Seat?, guess: MapArrow?, position: MutableDoubleState,
    pen: Circles? = null,
) {
    val activity = LocalActivity.current as ComponentActivity
    var second by position

    // Show the same short introduction as solo. Only an explicit play starts the clock.
    val intro = remember(id) {
        Animatable(if (second < 0 && motionEnabled(activity)) 0f else 1f)
    }
    LaunchedEffect(intro) {
        if (intro.value < 1f) intro.animateTo(1f, tween(600, 250))
        if (second < 0) second = table.end
    }
    ReplayMap(table, scene, details, position, Modifier.coachPen(pen), seat, guess) { intro.value }
    pen?.ClearButton()
    ReplayControls(table, position)
}

@Composable
internal fun ReplayControls(table: Table, position: MutableDoubleState) {
    if (table.ribbons.isEmpty()) return
    val activity = LocalActivity.current as ComponentActivity
    val view = LocalView.current
    val haptics = LocalHapticFeedback.current
    var playing by remember(position) { mutableStateOf(false) }
    var second by position
    DisposableEffect(activity, position) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) playing = false
        }
        activity.lifecycle.addObserver(observer)
        onDispose { activity.lifecycle.removeObserver(observer) }
    }
    val seen = LocalSeen.current
    LaunchedEffect(seen) { if (!seen) playing = false }
    LaunchedEffect(playing, position, table) {
        if (!playing) return@LaunchedEffect
        var last = withFrameNanos { it }
        var nextTick = 0L
        while (playing && second < table.end) {
            val frame = withFrameNanos { it }
            if (!playing) break
            second = minOf(table.end, second + (frame - last) / 500_000_000.0)
            last = frame
            if (frame >= nextTick && table.tickAt(second) && view.isHapticFeedbackEnabled) {
                // The platform also checks the system touch feedback setting.
                haptics.performHapticFeedback(HapticFeedbackType.SegmentFrequentTick)
                nextTick = frame + 500_000_000L
            }
        }
        playing = false
    }

    val complete by remember(table, position) { derivedStateOf { second < 0 || second >= table.end } }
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
internal fun ReplayMap(
    table: Table, scene: PublicScene, details: RevealDetails, position: DoubleState, modifier: Modifier,
    seat: Seat? = null, guess: MapArrow? = null, entrance: () -> Float,
) {
    val second by position
    val complete by remember(table, position) { derivedStateOf { second < 0 || second >= table.end } }
    val status by remember(table, position) { derivedStateOf { table.replayStatus(second) } }
    ShownMap(
        table.world, scene, table.spot, details, modifier, me = seat, guess = guess,
        spotWord = if (complete) details.spotWord else status,
        clock = if (complete) null else ({ second }),
        drawn = { if (complete) entrance() else 0f },
    )
}

@Composable
private fun ReplayTime(table: Table, position: MutableDoubleState, seek: (Double) -> Unit) {
    val at = position.doubleValue.takeIf { it >= 0 } ?: table.end
    val status = table.replayStatus(at)
    Text("${seconds(at)}   $status", style = Type.strong, color = if (status == "Open") Paint.deepCoral else Paint.ink)
    Slider(
        at.toFloat(),
        { seek(if (it >= table.end.toFloat()) table.end else it.toDouble()) },
        Modifier.semantics(mergeDescendants = true) {
            contentDescription = "Replay time"
            val positions = table.ribbons.joinToString(". ") {
                "Seat ${it.arrow.seat.number}. ${TableWords.position(table.world, it, at)}"
            }
            stateDescription = "${seconds(at)}, $status. $positions"
        }.height(48.dp),
        valueRange = 0f..table.end.toFloat(),
    )
}
