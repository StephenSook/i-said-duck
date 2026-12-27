package com.stephensookra.isaidduck

import android.content.Context
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.screens.About
import com.stephensookra.isaidduck.screens.AllLocked
import com.stephensookra.isaidduck.screens.CardPage
import com.stephensookra.isaidduck.screens.ChangeWords
import com.stephensookra.isaidduck.screens.Compare
import com.stephensookra.isaidduck.screens.Draw
import com.stephensookra.isaidduck.screens.LivePages
import com.stephensookra.isaidduck.screens.Reveal
import com.stephensookra.isaidduck.screens.Start
import com.stephensookra.isaidduck.screens.WriteLastLine
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val content = bundled()
        setContent { Look { App(content) } }
    }
}

/** The text of one file the build copied in. */
fun Context.shared(name: String) = assets.open(name).bufferedReader().use { it.readText() }

/** The made-up files from the website. */
fun Context.bundled() = Content.read(::shared)

@Composable
fun App(content: Content) {
    val game = rememberSaveable(saver = Game.saver(content)) { Game(content) }
    if (game.busy) {
        LaunchedEffect(game) { game.readPending() }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Paint.ink) }
        return
    }
    var joining by rememberSaveable { mutableStateOf(false) }
    if (joining) return LivePages(content) { joining = false }
    val back = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()

    PredictiveBackHandler(enabled = game.open.isNotEmpty()) { swipe ->
        try {
            swipe.collect { back.snapTo(it.progress) }
            game.back()
            back.snapTo(0f)
        } catch (stopped: CancellationException) {
            scope.launch { back.animateTo(0f) }
            throw stopped
        }
    }
    // Before Android 12, back on the first page would throw the round away. This keeps it, as newer phones do.
    val activity = LocalActivity.current
    BackHandler(enabled = Build.VERSION.SDK_INT < Build.VERSION_CODES.S && game.open.isEmpty()) { activity?.moveTaskToBack(true) }

    Box(Modifier.fillMaxSize()) {
        // The page behind shows only while a finger is swiping back to it.
        if (back.value > 0) Box(Modifier.clearAndSetSemantics {}) { Screen(game, game.open.dropLast(1)) {} }
        Box(
            Modifier.graphicsLayer {
                val away = back.value
                scaleX = 1 - 0.1f * away
                scaleY = 1 - 0.1f * away
                translationX = away * 24.dp.toPx()
                clip = away > 0
                shape = RoundedCornerShape(32.dp)
            },
        ) { Screen(game, game.open) { joining = true } }
    }
}

/** One page at a time, in the order of the loop. */
@Composable
private fun Screen(game: Game, open: List<Extra>, join: () -> Unit) {
    val coach = game.coach
    val player = game.player
    when (open.lastOrNull()) {
        Extra.About -> return About(onClose = game::back)
        Extra.LastLine -> return WriteLastLine(game)
        Extra.Compare -> if (coach is View.Revealed && coach.before != null) return Compare(game, coach.before!!, coach.now)
        null -> Unit
    }
    when (coach) {
        is View.Writing -> key(coach.roundId) { coach.before.let { if (it == null) Start(game, coach, join) else ChangeWords(game, it) } }
        is View.CoachWaiting -> if (player == null) AllLocked(game) else key(coach.round.id, player.first) { Draw(game, player.first, player.second, coach.lockedCount) }
        is View.Revealed -> key(coach.now.id) { Reveal(game, coach.now, first = coach.before == null) }
        is View.Finished -> CardPage(game, coach)
        is View.WaitingForCoach, is View.Drawing -> error("The coach never sees a player's page")
    }
}
