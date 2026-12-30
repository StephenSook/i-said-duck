package com.stephensookra.isaidduck.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.stephensookra.isaidduck.BuildConfig
import com.stephensookra.isaidduck.Card
import com.stephensookra.isaidduck.CoachCard
import com.stephensookra.isaidduck.Extra
import com.stephensookra.isaidduck.Fault
import com.stephensookra.isaidduck.Game
import com.stephensookra.isaidduck.MainButton
import com.stephensookra.isaidduck.MapPicture
import com.stephensookra.isaidduck.Page
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.fieldShape
import com.stephensookra.isaidduck.mapIn
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Opening
import com.stephensookra.isaidduck.room.SceneRecord
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.Recording
import com.stephensookra.isaidduck.room.Role.Coach
import com.stephensookra.isaidduck.shared
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.openingRing
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.middle
import com.stephensookra.isaidduck.room.nearestPlace
import com.stephensookra.isaidduck.twoColumns

/** A map is one picture to the screen reader. The words say everything the picture shows. */
fun Modifier.picture(words: String) = clearAndSetSemantics {
    contentDescription = words
    role = Role.Image
}

@Composable
fun Start(game: Game, writing: View.Writing, host: () -> Unit, join: () -> Unit, online: () -> Unit = {}) {
    val context = LocalContext.current
    val original = writing.scene.id == game.first.scenes.first().scene.id
    val runs = remember(original, context) {
        if (!original) emptyList()
        else runCatching {
            val released = runCatching { context.shared("released.json") }.getOrNull()
            Recording.list(game.content, context.shared("recordings.json"), released)
        }.getOrNull()
    }
    var selected by remember(game) { mutableStateOf<Recording?>(null) }
    selected?.let { run ->
        PlayRecording(game.content, run, { context.shared("recorded-answers.json") }) { selected = null }
        return
    }
    val world = game.content.world
    val notes = writing.notes
    val desk = game.desk
    val wording = desk.sentence ?: writing.firstWords
    val wide = twoColumns()
    var playing by rememberSaveable { mutableStateOf(false) }
    val draw = remember { FocusRequester() }
    val play = remember { FocusRequester() }
    var returnTo by remember { mutableStateOf<FocusRequester?>(null) }
    if (playing) ExampleDialog(game.first) { tryIt ->
        playing = false
        returnTo = if (tryIt) draw else play
    }
    LaunchedEffect(returnTo) {
        val target = returnTo ?: return@LaunchedEffect
        withFrameNanos { }
        target.requestFocus()
        returnTo = null
    }
    val map: @Composable ColumnScope.() -> Unit = {
        MapPicture(
            world, writing.scene, notes.spot, writing.opening.openingRing,
            Modifier.mapIn(this, wide).picture("Map of ${world.name}. ${writing.opening.openingRing}. They set up at ${world.nearestPlace(notes.spot.middle)}."),
        )
    }
    Page(
        "${writing.opening.team} on ${game.content.mapName}.", Paint.sun, onAbout = { game.open(Extra.About) }, beside = if (wide) ({ Card { map() } }) else null,
        footer = {
            // The example and the way into a room stand here, so nobody has to scroll to find them.
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.focusRequester(draw).focusProperties { canFocus = true }) {
                    MainButton("Draw what you would do") { game.send(Coach) { ClientMsg.Seal(it, wording, desk.goals) } }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(24.dp, Alignment.CenterHorizontally)) {
                    if (original && desk.sentence == null) QuietButton("Play the example", Modifier.focusRequester(play).focusProperties { canFocus = true }, Paint.ink) { playing = true }
                    QuietButton("Join a room", colour = Paint.ink, onClick = join)
                }
            }
        },
    ) {
        CoachCard(listOf("Same words.", "Five", "ways."), 48.sp, wire = true) {
            Text(Sentences.INTRO)
            val maps = game.first.examples
            if (maps.size > 1) Pick("Map", game.content.mapName, maps.map { it.mapName }) {
                if (maps[it] !== game.content) game.choose(maps[it])
            }
            PairChoice(game.content, game.content.choices(), writing.opening) { game.choose(game.content, it) }
            if (!wide) map()
            Column(Modifier.semantics(mergeDescendants = true) {}) {
                Text(notes.text)
                if (desk.goals == listOf(writing.opening.goal)) Text(writing.opening.why)
                Text(notes.dates, style = Type.small)
                writing.estimate?.let { Text(it, style = Type.small) }
            }
            if (desk.sentence == null) {
                Text("The coach says: \"$wording\"", style = Type.quote)
            } else {
                CoachSentence("Your sentence", wording, game::editWords)
                Goals(game)
            }
            Fault(game.refusal)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            if (desk.sentence == null) QuietButton("Use my words", colour = Paint.ink) { game.editWords(wording) }
            QuietButton("Play with no internet", colour = Paint.ink, onClick = host)
            if (BuildConfig.ROOM_SITE.isNotBlank()) QuietButton("Coach a room online", colour = Paint.ink, onClick = online)
        }
        if (runs == null) Text(Recording.REFUSAL)
        else if (runs.isNotEmpty()) {
            Text("Choose a recording", style = Type.strong)
            for (run in runs) QuietButton(run.label + " \"" + run.round.wording + "\"") { selected = run }
        }
    }
}

@Composable
internal fun PairChoice(map: Content, choices: List<SceneRecord>, selected: Opening, pick: (String) -> Unit) {
    if (choices.size < 2) return
    val labels = choices.map { map.opening(it.scene.id).label }
    Pick(if (selected.place == null) "Opponent" else "Way in", selected.label, labels) { index ->
        val id = choices[index].scene.id
        if (map.opening(id).first != selected.first) pick(id)
    }
}

/** What the coach marks before anyone draws. No player sees it before the reveal. */
@Composable
internal fun Goals(game: Game) = Goals(game.desk.goals, game::editGoals)

@Composable
internal fun Goals(picked: List<Goal>, edit: (List<Goal>) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Answers you would be happy with", style = Type.strong)
        for (goal in Goal.entries) {
            val on = goal in picked
            ChoiceRow(on, Modifier.toggleable(on, role = Role.Checkbox) { checked ->
                edit(Goal.entries.filter { if (it == goal) checked else it in picked })
            }) {
                Checkbox(on, null, colors = CheckboxDefaults.colors(checkedColor = Paint.ink, uncheckedColor = Paint.ink))
                Text(goal.say)
            }
        }
        if (picked.isEmpty()) Text("Choose at least one answer.", style = Type.strong)
    }
}

/** A row that is easy to hit. The picked one is yellow with a thick line, so colour is never the only sign. */
@Composable
fun ChoiceRow(picked: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val line = if (picked) Modifier.border(BorderStroke(3.dp, Paint.ink), fieldShape) else Modifier
    Row(
        Modifier.fillMaxWidth().clip(fieldShape).background(if (picked) Paint.paleSun else Paint.paper).then(line).then(modifier).heightIn(min = 48.dp).padding(12.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) { content() }
}
