package com.stephensookra.isaidduck.screens

import android.animation.ValueAnimator
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.stephensookra.isaidduck.*
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.ExampleFrame
import com.stephensookra.isaidduck.room.PlayExample
import com.stephensookra.isaidduck.room.World
import kotlinx.coroutines.launch

@Composable
internal fun ExampleDialog(content: Content, close: (Boolean) -> Unit) {
    val activity = LocalActivity.current as ComponentActivity
    val story = remember(content) { PlayExample(content, activity.shared("example.json")) }
    val resolver = activity.contentResolver
    fun motionOff() = !ValueAnimator.areAnimatorsEnabled() ||
        Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

    var still by remember { mutableStateOf(motionOff()) }
    var paused by rememberSaveable { mutableStateOf(false) }
    var elapsed by rememberSaveable { mutableLongStateOf(0L) }
    val frame by remember { derivedStateOf { ExampleFrame(if (still) 13800 else (elapsed / 1_000_000).toInt()) } }
    val done by remember { derivedStateOf { frame.done } }

    DisposableEffect(activity) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) paused = true
            if (event == Lifecycle.Event.ON_RESUME) still = motionOff()
        }
        val scale = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) {
                still = motionOff()
                if (still) paused = true
            }
        }
        resolver.registerContentObserver(Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE), false, scale)
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            resolver.unregisterContentObserver(scale)
        }
    }
    LaunchedEffect(paused, done, still) {
        if (paused || done || still) return@LaunchedEffect
        var last = withFrameNanos { it }
        while (!paused && !frame.done) {
            val now = withFrameNanos { it }
            if (!paused && !still) elapsed += now - last
            last = now
        }
    }

    Dialog(onDismissRequest = { close(false) }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        val scroll = rememberScrollState()
        val scope = rememberCoroutineScope()
        Column(
            Modifier.widthIn(max = 600.dp).padding(12.dp).verticalScroll(scroll).semantics { paneTitle = "Example" },
        ) {
            Card {
                // One stable description, so TalkBack does not follow every arrow as it moves.
                val label: @Composable (Modifier) -> Unit = { size ->
                    Row(size.clearAndSetSemantics {
                        heading()
                        contentDescription = "Made up. " + listOf(story.before, story.after).joinToString(" ") {
                            listOfNotNull(it.wording, it.details.title, it.details.callLine, it.details.countLine ?: it.details.requestLine(false))
                                .joinToString(" ")
                        }
                    }, Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                        Tag("Example")
                        Text("made up", style = Type.strong)
                    }
                }
                val exit: @Composable () -> Unit = { QuietButton("Close") { close(false) } }
                if (bigText()) {
                    label(Modifier)
                    exit()
                } else Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                    label(Modifier.weight(1f, fill = false))
                    exit()
                }
                if (still) Picture(content.world, story) { ExampleFrame(5800) }
                Picture(content.world, story) { frame }
                if (!still) {
                    QuietButton(if (done) "Play again" else if (paused) "Resume" else "Pause") {
                        if (done) {
                            elapsed = 0L
                            paused = false
                            scope.launch { scroll.scrollTo(0) }
                        } else paused = !paused
                    }
                }
                if (done) MainButton("Try it yourself") { close(true) }
            }
        }
    }
}

@Composable
private fun Picture(world: World, story: PlayExample, frame: () -> ExampleFrame) {
    // Only the map's draw pass needs each frame.
    val second by remember(frame) { derivedStateOf { frame().second } }
    val changing by remember(frame) { derivedStateOf { frame().changing } }
    val settled by remember(frame) { derivedStateOf { frame().settled } }
    val shown = if (second) story.after else story.before
    Column(Modifier.clearAndSetSemantics {}, Arrangement.spacedBy(8.dp)) {
        Text(buildAnnotatedString {
            append('"')
            if (changing) {
                withStyle(SpanStyle(Paint.deepCoral, textDecoration = TextDecoration.LineThrough)) {
                    append(story.before.wording.substringBefore(' '))
                }
                append(' ')
                withStyle(SpanStyle(Paint.deepSky, textDecoration = TextDecoration.Underline)) {
                    append(shown.wording.substringBefore(',') + ",")
                }
                append(shown.wording.substringAfter(','))
            } else append(shown.wording)
            append('"')
        }, style = Type.quote)
        ShownMap(
            world, shown.scene, shown.notes.spot, shown.details,
            spotWord = if (settled) shown.details.spotWord else "They set up here",
            progress = { frame().share(it) }, drawn = { if (settled) 1f else 0f },
        )
        Column(Modifier.alpha(if (settled) 1f else 0f)) {
            ResultHeading(shown.details, shown.details.requestLine(false))
        }
    }
}
