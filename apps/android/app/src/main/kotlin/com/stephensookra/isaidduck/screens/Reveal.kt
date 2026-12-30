package com.stephensookra.isaidduck.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.stephensookra.isaidduck.Card
import com.stephensookra.isaidduck.CoachCard
import com.stephensookra.isaidduck.CrowdCard
import com.stephensookra.isaidduck.Extra
import com.stephensookra.isaidduck.Fault
import com.stephensookra.isaidduck.Game
import com.stephensookra.isaidduck.MainButton
import com.stephensookra.isaidduck.MapArrow
import com.stephensookra.isaidduck.MapPicture
import com.stephensookra.isaidduck.Page
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.Circles
import com.stephensookra.isaidduck.coachPen
import com.stephensookra.isaidduck.Project
import com.stephensookra.isaidduck.room.Table
import com.stephensookra.isaidduck.Tag
import com.stephensookra.isaidduck.Title
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.bigText
import com.stephensookra.isaidduck.mapIn
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Kind
import com.stephensookra.isaidduck.room.Point
import com.stephensookra.isaidduck.room.PublicScene
import com.stephensookra.isaidduck.room.RevealDetails
import com.stephensookra.isaidduck.room.Role.Coach
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.Shown
import com.stephensookra.isaidduck.Toggle
import com.stephensookra.isaidduck.room.CoachReading
import com.stephensookra.isaidduck.room.TableWords
import com.stephensookra.isaidduck.room.World
import com.stephensookra.isaidduck.room.jobChange
import com.stephensookra.isaidduck.room.whatChanged
import com.stephensookra.isaidduck.room.missingLine
import com.stephensookra.isaidduck.room.location
import com.stephensookra.isaidduck.room.progress
import com.stephensookra.isaidduck.twoColumns

@Composable
fun AllLocked(game: Game) = Page(
    "Five arrows locked", Paint.sun, onAbout = { game.open(Extra.About) },
    five = true, footer = { MainButton("Show all five", onClick = game::reveal) },
) {
    Title("Five arrows locked", 48.sp)
    Text("Same sentence, five seats. Now see them together.", style = Type.quote)
}

/** All arrows at the same moment, with the second each one arrives. The marked goals are checked only after reveal. */
@Composable
fun Reveal(game: Game, now: Shown, first: Boolean) {
    fun table(open: Boolean) {
        game.desk = game.desk.copy(table = open)
        game.keep()
    }
    val pen = remember(now.id) { Circles() }
    val replay = remember(now) { Table(game.content, now) }
    val position = remember(now) { mutableDoubleStateOf(replay.end) }
    Project(openPage(now.wording, now.scene, now.details, replay, position), pen, position, replay.end)
    if (game.desk.table) {
        BackHandler { table(false) }
        return TableScreen(game.content, now) { table(false) }
    }
    val haptics = LocalHapticFeedback.current
    val drawn = remember { Animatable(if (game.desk.seen) 1f else 0f) }
    LaunchedEffect(Unit) {
        // Where the phone's owner removed animations, this ends at once.
        drawn.animateTo(1f, tween(600, 250, FastOutSlowInEasing))
        if (!game.desk.seen) haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
        game.desk = game.desk.copy(seen = true)
    }
    val title = now.details.title
    val wide = twoColumns()
    val map: @Composable ColumnScope.() -> Unit = {
        ReplayMap(replay, now.scene, now.details, position, Modifier.mapIn(this, wide).coachPen(pen)) { drawn.value }
    }
    Page(
        title, Paint.paleSky, onAbout = { game.open(Extra.About) }, beside = if (wide) ({ CrowdCard { map() } }) else null,
        footer = {
            if (first) MainButton("Change the words") { game.send(Coach) { ClientMsg.Next(it) } } else MainButton("Put both side by side") { game.open(Extra.Compare) }
        },
    ) {
        ResultHeading(now.details)
        if (!wide) CrowdCard { map() }
        pen.ClearButton()
        Text("\"${now.wording}\"", style = Type.strong)
        ReplayControls(replay, position)
        QuietButton(TableWords.OPEN) { table(true) }
        Card {
            if (now.missing.isEmpty()) Tag(TableWords.ALL)
            else Text(now.details.groupLine(alone = true), style = Type.small)
            Results(now.details, alone = true)
            now.details.feelLine?.let { Text(it) }
        }
        CoachRead(now.arrows.map { it.seat }, now.coachReading != null) { reading ->
            game.send(Coach) { ClientMsg.ReadRound(now.id, reading) }
        }
        if (first) QuietButton(now.lastAction) { game.open(Extra.LastLine) }
    }
}

private enum class Choice(val label: String) {
    One("One seat"), Many("Two or more seats"), Nobody("Nobody"), Unsure("I cannot tell"),
}

@Composable
internal fun CoachRead(answered: List<Seat>, corrected: Boolean, enabled: Boolean = true, save: (CoachReading?) -> Unit) {
    if (answered.isEmpty()) return
    var open by remember { mutableStateOf(false) }
    val button = remember { FocusRequester() }
    fun close() {
        open = false
        button.requestFocus()
    }
    QuietButton(if (corrected) "Use our reading" else "I read it differently", Modifier.focusRequester(button), enabled = enabled) {
        if (corrected) save(null) else if (open) close() else open = true
    }
    LaunchedEffect(corrected) { if (corrected && open) close() }
    if (!open || corrected) return
    BackHandler { if (enabled) close() }
    val question = remember { FocusRequester() }
    LaunchedEffect(Unit) { question.requestFocus() }
    var choice by remember { mutableStateOf<Choice?>(null) }
    var seats by remember { mutableStateOf(emptyList<Seat>()) }
    val ready = when (choice) {
        Choice.One -> seats.size == 1
        Choice.Many -> seats.size >= 2
        Choice.Nobody, Choice.Unsure -> true
        null -> false
    }
    Column(Modifier.onPreviewKeyEvent {
        if (it.key == Key.Escape) { if (enabled) close(); true } else false
    }) {
        Card {
            val title = "Who clears the spot?"
            Text(title, Modifier.focusRequester(question).focusable().semantics { heading(); paneTitle = title }, style = Type.strong)
            for (item in Choice.entries) {
                Toggle(item.label, choice == item, enabled = enabled && (item != Choice.Many || answered.size >= 2)) {
                    if (item != choice) {
                        choice = item
                        seats = emptyList()
                    }
                }
            }
            if (choice == Choice.One || choice == Choice.Many) {
                Text(if (choice == Choice.One) Sentences.WHICH_SEAT else "Which seats?", Modifier.semantics { heading() }, style = Type.strong)
                for (seat in answered) {
                    Toggle("Seat ${seat.number}", seat in seats, enabled = enabled) { on ->
                        seats = when {
                            choice == Choice.One -> listOf(seat)
                            on -> seats + seat
                            else -> seats - seat
                        }
                    }
                }
            }
            MainButton("Use my reading", enabled = enabled && ready) {
                save(CoachReading(if (choice == Choice.Unsure) null else seats.sortedBy { it.number }))
            }
            QuietButton("Cancel", enabled = enabled) { close() }
        }
    }
}

@Composable
internal fun ResultHeading(details: RevealDetails, detail: String? = null, announce: Boolean = true) {
    Column(Modifier.semantics(mergeDescendants = true) { if (announce) liveRegion = LiveRegionMode.Polite }) {
        if (details.coachReading != null) Text(Sentences.COACH_CREDIT, style = Type.small)
        Title(details.title)
    }
    if (details.coachReading == null && details.callLine != null) Text(details.headline(false), style = Type.quote)
    (details.countLine ?: detail)?.let { Text(it) }
}

@Composable
internal fun ShownMap(
    world: World, scene: PublicScene, spot: List<Point>, details: RevealDetails,
    modifier: Modifier = Modifier, me: Seat? = null, guess: MapArrow? = null,
    spotWord: String = details.spotWord, clock: (() -> Double)? = null,
    progress: ((Seat) -> Double)? = null, drawn: () -> Float = { 1f },
) {
    val arrows = details.mapArrows()
    val extra = guess?.let {
        val move = if (it.hold) "is to stay" else "ends ${world.location(it.path.last())}"
        " Your guess for seat ${it.seat.number} $move."
    }.orEmpty()
    MapPicture(
        world, scene, spot, spotWord, modifier.picture(details.spoken + extra), me = me,
        arrows = arrows + listOfNotNull(guess), missing = details.missing.toSet(), drawn = drawn,
        progress = progress ?: clock?.let { time -> { who -> details.arrows.first { it.seat == who }.progress(time()) } },
    )
}

@Composable
internal fun Results(details: RevealDetails, alone: Boolean, me: Seat? = null) {
    if (details.arrows.isNotEmpty()) {
        val headline = details.headline(alone)
        if ((details.callLine == null || details.coachReading != null) && headline.isNotEmpty()) Text(headline, style = Type.quote)
        if (!details.stayedPut) {
            val explain = rememberSaveable { mutableStateOf(false) }
            QuietButton("What counts as one plan?") { explain.value = !explain.value }
            if (explain.value) Text(Sentences.RULE, style = Type.small)
        }
        PlanTable(details, me)
        if (details.closeCall == null && details.countLine == null && details.spotLine != headline) Text(details.spotLine, style = Type.strong)
        if (details.showVerdict && details.goalLine != headline) Text(details.goalLine)
        details.ourLine?.let { Text(it, style = Type.small) }
    }
    details.missingLine?.let { Text(it) }
}

@Composable
private fun PlanTable(details: RevealDetails, me: Seat?) {
    val stacked = bigText()
    Column(verticalArrangement = Arrangement.spacedBy(if (stacked) 12.dp else 6.dp)) {
        if (!stacked) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
            Text("Who", Modifier.weight(1f), style = Type.small)
            Text("Goes to", Modifier.weight(1.3f), style = Type.small)
            Text(Sentences.HEADER, Modifier.weight(1f), textAlign = TextAlign.End, style = Type.small)
        }
        for (plan in details.plans) {
            val prefix = if (plan.seats.size == 1) "Seat " else "Seats "
            val who = prefix + plan.seats.joinToString { it.number.toString() + if (it == me) " (you)" else "" }
            val together = Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}
            if (stacked) Column(together) {
                Text(who, style = Type.strong)
                Text(plan.place)
                if (plan.detail.isNotEmpty()) Text(plan.detail, style = Type.small)
                if (plan.time.isNotEmpty()) Text("${Sentences.HEADER} ${plan.time}", style = Type.strong)
            } else Row(together, Arrangement.spacedBy(8.dp)) {
                Text(who, Modifier.weight(1f), style = Type.strong)
                Column(Modifier.weight(1.3f)) {
                    Text(plan.place)
                    if (plan.detail.isNotEmpty()) Text(plan.detail, style = Type.small)
                }
                Text(plan.time, Modifier.weight(1f), textAlign = TextAlign.End, style = Type.strong)
            }
        }
    }
}

@Composable
fun ChangeWords(game: Game, before: Shown) {
    val examples = before.rewords
    val sentence = game.desk.sentence ?: examples.initial
    val selected = examples.who.firstOrNull { it.words == sentence }
    fun put(words: String) {
        game.editWords(words)
    }
    Page(
        "Change the words", Paint.paleSky, onAbout = { game.open(Extra.About) },
        footer = { MainButton("Try it on a similar round") { game.send(Coach) { ClientMsg.Seal(it, sentence, game.desk.goals) } } },
    ) {
        androidx.activity.compose.BackHandler { game.cancelRewrite() }
        QuietButton("Back to the arrows", onClick = game::cancelRewrite)
        CoachCard(listOf("Change", "the words")) {
            Text("You said: \"${before.wording}\"")
            Column(Modifier.selectableGroup(), Arrangement.spacedBy(8.dp)) {
                examples.who.firstOrNull()?.let { first ->
                    SentenceChoice("Say who", selected != null) { put(selected?.words ?: first.words) }
                    Pick("Seat to name", selected?.let { "Seat ${it.seat.number}" } ?: "Pick a seat",
                        examples.who.map { "Seat ${it.seat.number}" }) { put(examples.who[it].words) }
                }
                examples.whenWords?.let { words ->
                    SentenceChoice("Say when", sentence == words, words) { put(words) }
                }
                SentenceChoice("Same words again", sentence == before.wording, before.wording) { put(before.wording) }
            }
            CoachSentence("New sentence", sentence, ::put)
            Column {
                Text(whatChanged(sentence, before.wording), style = Type.small)
                Text("Say who. Say when. Say what to do if it changes.", style = Type.small)
            }
            Goals(game)
            Fault(game.refusal)
        }
    }
}

@Composable
private fun SentenceChoice(label: String, picked: Boolean, words: String? = null, select: () -> Unit) {
    ChoiceRow(picked, Modifier.selectable(picked, role = Role.RadioButton, onClick = select)) {
        RadioButton(picked, null, colors = RadioButtonDefaults.colors(Paint.ink, Paint.ink))
        Column {
            Text(label, style = Type.strong)
            if (words != null) Text("\"$words\"")
        }
    }
}

@Composable
fun Compare(game: Game, before: Shown, now: Shown) {
    val wide = twoColumns()
    Page(
        if (now.kind == Kind.SameWords) "Same words again" else "Side by side", Paint.paleSky, onAbout = { game.open(Extra.About) }, widest = 1240.dp,
        footer = { MainButton(now.lastAction) { game.open(Extra.LastLine) } },
    ) {
        val control = game.control
        Text(jobChange(before.details, now.details, control?.details), style = Type.quote)
        val attempts = listOfNotNull(before, control, now)
        if (wide) {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                for (attempt in attempts) Box(Modifier.weight(1f)) { Card { Side(game, attempt) } }
            }
        } else {
            for (attempt in attempts) Card { Side(game, attempt) }
        }
        val rounds = when (now.scene.id) {
            before.scene.id -> "The first and last maps show the same round again."
            control?.scene?.id -> "The last two maps show the same round again."
            else -> "Two similar rounds, not the same one."
        }
        val change = if (now.kind == Kind.SameWords) Sentences.UNCHANGED else Sentences.NO_CLAIM
        Text("$rounds This shows how the test works. $change")
        if (game.canChangeWords) {
            QuietButton("Change the words again") { game.send(Coach) { ClientMsg.Next(it) } }
        } else Text("That was the last round.", style = Type.strong)
    }
}

@Composable
private fun Side(game: Game, shown: Shown) {
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(fontWeight = FontWeight.Black)) { append("${shown.kind.say}.") }
            append(" \"${shown.wording}\"")
        },
        Modifier.semantics { heading() },
    )
    ShownMap(game.content.world, shown.scene, shown.notes.spot, shown.details)
    Text(shown.details.planCount, style = Type.strong)
    if (shown.coachReading != null) Text(Sentences.COACH_CREDIT, style = Type.small)
    shown.details.callLine?.let { Text(it) }
    shown.details.feelLine?.let { Text(it) }
    shown.details.ourLine?.let { Text(it) }
    if (shown.details.closeCall != null) Text(shown.details.goalLine)
    Text(shown.details.groupLine(alone = true), style = Type.small)
    shown.missingLine?.let { Text(it) }
}
