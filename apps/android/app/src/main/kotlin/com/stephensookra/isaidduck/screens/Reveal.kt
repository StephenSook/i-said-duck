package com.stephensookra.isaidduck.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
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
import com.stephensookra.isaidduck.SentenceField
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
import com.stephensookra.isaidduck.room.goalLine
import com.stephensookra.isaidduck.room.TableWords
import com.stephensookra.isaidduck.room.World
import com.stephensookra.isaidduck.room.whatChanged
import com.stephensookra.isaidduck.room.spoken
import com.stephensookra.isaidduck.room.missingLine
import com.stephensookra.isaidduck.room.nearestPlace
import com.stephensookra.isaidduck.room.progress
import com.stephensookra.isaidduck.room.whole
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
    val table = rememberSaveable(now.id) { mutableStateOf(false) }
    if (table.value) {
        BackHandler { table.value = false }
        return TableScreen(game.content, now) { table.value = false }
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
        ShownMap(game.content.world, now.scene, now.notes.spot, now.details, Modifier.mapIn(this, wide)) { drawn.value }
        Text("\"${now.wording}\"", style = Type.strong)
        QuietButton(TableWords.OPEN) { table.value = true }
    }
    Page(
        title, Paint.paleSky, onAbout = { game.open(Extra.About) }, beside = if (wide) ({ CrowdCard { map() } }) else null,
        footer = {
            if (first) MainButton("Change the words") { game.send(Coach) { ClientMsg.Next(it) } } else MainButton("Put both side by side") { game.open(Extra.Compare) }
        },
    ) {
        Title(title)
        if (!wide) CrowdCard { map() }
        Card {
            if (now.missing.isEmpty()) Tag(TableWords.ALL)
            else Text(now.details.groupLine(alone = true), style = Type.small)
            Results(now.details)
        }
        if (first) QuietButton("Finish with these words") { game.open(Extra.LastLine) }
    }
}

@Composable
internal fun ShownMap(
    world: World, scene: PublicScene, spot: List<Point>, details: RevealDetails,
    modifier: Modifier = Modifier, me: Seat? = null, guess: MapArrow? = null,
    spotWord: String = details.spotWord, clock: (() -> Double)? = null, drawn: () -> Float = { 1f },
) {
    val arrows = details.arrows.map { MapArrow(it.seat, it.draft.path, it.draft.stamp, it.thereAt, it.draft.hold) }
    val extra = guess?.let {
        val move = if (it.hold) "is to stay" else "ends near ${world.nearestPlace(it.path.last())}"
        " Your guess for seat ${it.seat.number} $move."
    }.orEmpty()
    MapPicture(
        world, scene, spot, spotWord, modifier.picture(details.spoken + extra), me = me,
        arrows = arrows + listOfNotNull(guess), missing = details.missing.toSet(), drawn = drawn,
        progress = clock?.let { time -> { who -> details.arrows.first { it.seat == who }.progress(time()) } },
    )
}

@Composable
internal fun Results(details: RevealDetails) {
    if (details.arrows.isEmpty()) {
        details.missingLine?.let { Text(it) }
        return
    }
    Text(details.spotLine, style = Type.strong)
    Text(details.goalLine)
    ArrowTable(details.arrows, details.missingLine)
    Text("The coach hoped for: ${details.goals.joinToString(", or ") { it.say.replaceFirstChar(Char::lowercase) }}.", style = Type.small)
}

/** The same facts as the picture, for large text and for the screen reader. */
@Composable
private fun ArrowTable(arrows: List<Shown.Arrow>, missingLine: String?) {
    Column(verticalArrangement = Arrangement.spacedBy(if (bigText()) 12.dp else 4.dp)) {
        if (bigText()) {
            for (arrow in arrows) Text(arrow.spoken)
        } else {
            Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, Arrangement.spacedBy(8.dp)) {
                Text("Ends near", Modifier.weight(1f), style = Type.small)
                Text("Leaves", Modifier.widthIn(min = 56.dp), textAlign = TextAlign.End, style = Type.small)
                Text("There", Modifier.widthIn(min = 56.dp), textAlign = TextAlign.End, style = Type.small)
            }
            for (arrow in arrows) Row(Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = arrow.spoken }, Arrangement.spacedBy(8.dp)) {
                val tool = arrow.draft.stamp?.let { ", ${it.ability.lowercase()}" }.orEmpty()
                Text(
                    buildAnnotatedString {
                        withStyle(SpanStyle(fontWeight = FontWeight.ExtraBold)) { append("Seat ${arrow.seat.number}") }
                        append(if (arrow.draft.hold) tool else "  ${arrow.endsNear}$tool")
                    },
                    Modifier.weight(1f),
                )
                if (arrow.draft.hold) {
                    Text(Sentences.STAYS, Modifier.widthIn(min = 120.dp), textAlign = TextAlign.End)
                } else {
                    Text("${arrow.draft.leaveAt.whole} s", Modifier.widthIn(min = 56.dp), textAlign = TextAlign.End)
                    Text("${arrow.thereAt.whole} s", Modifier.widthIn(min = 56.dp), textAlign = TextAlign.End, style = Type.strong)
                }
            }
        }
        missingLine?.let { Text(it) }
    }
}

@Composable
fun ChangeWords(game: Game, before: Shown) {
    val options = Sentences.rewords + ("Same words again" to before.wording)
    val sentence = game.desk.sentence ?: options.first().second
    fun put(words: String) {
        game.desk = game.desk.copy(sentence = words)
    }
    Page(
        "Change the words", Paint.paleSky, onAbout = { game.open(Extra.About) },
        footer = { MainButton("Try it on a similar round") { game.send(Coach) { ClientMsg.Seal(it, sentence, game.desk.goals) } } },
    ) {
        CoachCard(listOf("Change", "the words")) {
            Text("You said: \"${before.wording}\"")
            Column(Modifier.selectableGroup(), Arrangement.spacedBy(8.dp)) {
                for ((say, words) in options) {
                    val picked = sentence == words
                    ChoiceRow(picked, Modifier.selectable(picked, role = Role.RadioButton) { put(words) }) {
                        RadioButton(picked, null, colors = RadioButtonDefaults.colors(Paint.ink, Paint.ink))
                        Column {
                            Text(say, style = Type.strong)
                            Text("\"$words\"")
                        }
                    }
                }
            }
            SentenceField("Or write your own", sentence, ::put)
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
fun Compare(game: Game, before: Shown, now: Shown) {
    val wide = twoColumns()
    Page(
        "Side by side", Paint.paleSky, onAbout = { game.open(Extra.About) }, widest = 1240.dp,
        footer = { MainButton("Write the last line") { game.open(Extra.LastLine) } },
    ) {
        if (wide) {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Box(Modifier.weight(1f)) { Card { Side(game, before) } }
                Box(Modifier.weight(1f)) { Card { Side(game, now) } }
            }
        } else {
            Card { Side(game, before) }
            Card { Side(game, now) }
        }
        val rounds = if (before.scene.id == now.scene.id) "The first and last maps show the same round again." else "Two similar rounds, not the same one."
        val change = if (now.kind == Kind.SameWords) Sentences.UNCHANGED else Sentences.NO_CLAIM
        Text("$rounds All ${before.arrows.size + now.arrows.size} arrows were you. This shows how the test works. $change")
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
    Text(shown.details.groupLine(alone = true), style = Type.small)
    Text(shown.details.spotLine)
    Text(shown.goalLine, style = Type.strong)
    shown.missingLine?.let { Text(it) }
}
