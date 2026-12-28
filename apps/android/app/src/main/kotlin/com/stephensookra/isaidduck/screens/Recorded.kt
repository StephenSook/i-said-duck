package com.stephensookra.isaidduck.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import com.stephensookra.isaidduck.Card
import com.stephensookra.isaidduck.Game
import com.stephensookra.isaidduck.MainButton
import com.stephensookra.isaidduck.MapArrow
import com.stephensookra.isaidduck.MapPicture
import com.stephensookra.isaidduck.Page
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Draft
import com.stephensookra.isaidduck.room.RecordedResult
import com.stephensookra.isaidduck.room.Recording
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.World
import com.stephensookra.isaidduck.room.jobChange
import com.stephensookra.isaidduck.room.nearestPlace
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun PlayRecording(content: Content, run: Recording, answers: () -> String, close: () -> Unit) {
    BackHandler(onBack = close)
    val pad = remember(run) { Game(content) }
    val scope = rememberCoroutineScope()
    var loading by remember(run) { mutableStateOf(false) }
    var result by remember(run) { mutableStateOf<Result<RecordedResult>?>(null) }
    fun play(draft: Draft?) {
        if (loading) return
        loading = true
        scope.launch {
            result = withContext(Dispatchers.Default) { runCatching { run.play(answers(), draft) } }
            loading = false
        }
    }

    val finished = result
    if (finished == null) {
        if (loading) CircularProgressIndicator()
        else Draw(pad, Seat(1), View.Drawing(run.round, null), 0, recorded = {
            Text(run.label, Modifier.semantics { heading() }, style = Type.strong)
            QuietButton("Skip drawing, show the five") { play(null) }
            QuietButton("Back", onClick = close)
        }, onLock = ::play)
        return
    }
    Page("Recorded run", Paint.paleSky, onAbout = null, footer = { MainButton("Back", onClick = close) }) {
        val session = finished.getOrNull()
        if (session == null) Text(Recording.REFUSAL)
        else {
            Text(session.heading, Modifier.semantics { heading() }, style = Type.quote)
            if (session.rounds.size > 1) {
                Text(jobChange(session.rounds.first().shown.details, session.rounds.last().shown.details), style = Type.quote)
            }
            session.rounds.forEachIndexed { i, part ->
                RoundPicture(content.world, part)
                if (i == 0) {
                    val mine = session.mine
                    if (mine == null) Text("You skipped this one.")
                    else Visitor(content.world, run, mine)
                    if (session.rounds.size > 1) Text("They tried again", Modifier.semantics { heading() }, style = Type.quote)
                }
            }
        }
    }
}

@Composable
private fun RoundPicture(world: World, part: RecordedResult.Part) {
    val shown = part.shown
    val facts = shown.details
    val line = facts.countLine ?: facts.headline(false)
    Column(Modifier.semantics { isTraversalGroup = true }) {
        Card {
            Text(part.title, Modifier.semantics { heading() }, style = Type.button)
            Text(part.label, style = Type.small)
            Text("\"${shown.wording}\"", style = Type.quote)
            ShownMap(world, shown.scene, shown.notes.spot, facts, Modifier.fillMaxWidth())
            Text(facts.title, style = Type.strong)
            facts.callLine?.let { Text(it) }
            Text(line)
            if (facts.showVerdict && line != facts.goalLine) Text(facts.goalLine)
            if (part.seen) Text("They saw this round before.")
            if (part.reasons.isNotEmpty()) Text(Sentences.PLAYERS_SAID, style = Type.strong)
            for ((who, reason) in part.reasons) {
                val why = if (reason.basis == "chose-it") "I chose this" else "I took it this way"
                Text("Seat ${who.number}, \"${reason.word}\". $why.", style = Type.small)
            }
        }
    }
}

@Composable
private fun Visitor(world: World, run: Recording, draft: Draft) {
    val arrow = MapArrow(Seat(1), draft.path, draft.stamp, hold = draft.hold)
    val action = if (draft.hold) "You stay here." else "You end near ${world.nearestPlace(draft.path.last())}."
    Card {
        Text("You", Modifier.semantics { heading() }, style = Type.button)
        MapPicture(world, run.round.scene, run.round.notes.spot, "They set up here",
            Modifier.fillMaxWidth().picture("Your arrow. $action"), me = arrow.seat, arrows = listOf(arrow))
    }
}
