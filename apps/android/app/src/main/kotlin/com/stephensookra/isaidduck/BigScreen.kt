package com.stephensookra.isaidduck


import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.core.content.ContextCompat
import android.app.Presentation
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.Looper
import android.view.Display
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.progress

internal class BigScreen {
    var display by mutableStateOf<Display?>(null)
    var sharing by mutableStateOf(false)
    var picture by mutableStateOf<Projection?>(null)
}

internal val LocalBigScreen = staticCompositionLocalOf<BigScreen?> { null }

@Composable
internal fun ScreenButton(dark: Boolean) {
    val screen = LocalBigScreen.current ?: return
    if (screen.display == null) return
    val waiting = screen.picture?.page as? BigPage.Waiting
    if (screen.sharing && waiting != null && waiting.sentence == null) {
        Text("Your words stay off the big screen until you show the arrows.", style = Type.small)
    }
    QuietButton(if (screen.sharing) "Stop showing" else "Show on the big screen",
        colour = if (dark) Color.White else Paint.ink) { screen.sharing = !screen.sharing }
}

internal data class Projection(
    val page: BigPage, val pen: Circles?, val clock: DoubleState?, val end: Double,
)

@Composable
internal fun Project(page: BigPage, pen: Circles? = null, clock: DoubleState? = null, end: Double = 0.0) {
    val screen = LocalBigScreen.current ?: return
    DisposableEffect(screen) { onDispose { screen.picture = null } }
    SideEffect { screen.picture = Projection(page, pen, clock, end) }
}

@Composable
internal fun rememberBigScreen(owner: Any?): BigScreen? {
    if (owner == null) return null
    val activity = LocalActivity.current as ComponentActivity
    val manager = activity.getSystemService(DisplayManager::class.java) ?: return null
    val screen = remember(owner) { BigScreen() }
    DisposableEffect(activity, screen) {
        fun refresh() {
            // In desktop mode this app can already be on the second screen. It must not cover itself.
            val mine = ContextCompat.getDisplayOrDefault(activity).displayId
            val displays = manager.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION).filter { it.displayId != mine }
            val current = screen.display
            if (current != null && displays.any { it.displayId == current.displayId } && current.isValid) return
            screen.sharing = false
            screen.display = displays.firstOrNull { it.isValid }
        }
        val listener = object : DisplayManager.DisplayListener {
            override fun onDisplayAdded(displayId: Int) = refresh()
            override fun onDisplayChanged(displayId: Int) = refresh()
            override fun onDisplayRemoved(displayId: Int) = refresh()
        }
        manager.registerDisplayListener(listener, Handler(Looper.getMainLooper()))
        refresh()
        onDispose { manager.unregisterDisplayListener(listener) }
    }
    val display = screen.display
    // Keep a neutral page over Android's automatic phone mirror until the coach opts in.
    if (display != null) DisposableEffect(activity, display, screen) {
        var tv: Presentation? = null
        fun close() {
            val old = tv
            tv = null
            old?.dismiss()
        }
        fun show() {
            try {
                val window = Presentation(activity, display)
                tv = window
                window.window?.decorView?.apply {
                    setViewTreeLifecycleOwner(activity)
                    setViewTreeSavedStateRegistryOwner(activity)
                }
                window.setContentView(ComposeView(window.context).apply {
                    // A television reports its dots like a desk screen. People sit metres away, so the page is as tall as 400 dp.
                    val dots = Density(window.context.resources.displayMetrics.heightPixels / 400f)
                    setContent { CompositionLocalProvider(LocalDensity provides dots) { Look { Audience(if (screen.sharing) screen.picture else null) } } }
                })
                window.setOnDismissListener { if (tv === window) screen.display = null }
                window.show()
            } catch (_: WindowManager.InvalidDisplayException) {
                screen.display = null
            } catch (_: WindowManager.BadTokenException) {
                screen.display = null
            }
        }
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> show()
                Lifecycle.Event.ON_STOP -> close()
                else -> Unit
            }
        }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            close()
        }
    }
    return screen
}

@Composable
private fun Audience(picture: Projection?) {
    Column(Modifier.fillMaxSize().background(Paint.night).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally) {
        Tag("Made-up round")
        if (picture == null) {
            Text("Waiting for the coach.", color = Color.White, style = Type.quote)
            return@Column
        }
        when (val page = picture.page) {
            is BigPage.Last -> Card { Text(page.line, style = Type.quote) }
            is BigPage.Waiting -> Card {
                page.sentence?.let { Text(it, style = Type.quote) }
                Text(page.status, style = Type.quote)
            }
            is BigPage.Open -> Row(Modifier.weight(1f, fill = false), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
                Box(Modifier.weight(2f)) {
                    Card {
                        Text(page.sentence, style = Type.quote)
                        Title(page.count)
                    }
                }
                val clock = picture.clock
                val complete by remember(picture) { derivedStateOf {
                    clock == null || clock.doubleValue < 0 || clock.doubleValue >= picture.end
                } }
                MapPicture(page.world, page.scene, page.spot, page.spotWord,
                    Modifier.weight(3f).circleLayer(picture.pen), arrows = page.arrows,
                    missing = Seat.all.toSet() - page.arrows.map { it.seat }.toSet(),
                    progress = if (clock == null || complete) null else ({ seat ->
                        page.timing.first { it.seat == seat }.progress(clock.doubleValue)
                    }), drawn = { if (complete) 1f else 0f })
            }
        }
    }
}
