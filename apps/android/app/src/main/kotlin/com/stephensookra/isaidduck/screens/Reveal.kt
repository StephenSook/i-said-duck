package com.stephensookra.isaidduck.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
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
import com.stephensookra.isaidduck.Extra
import com.stephensookra.isaidduck.Fault
import com.stephensookra.isaidduck.Game
import com.stephensookra.isaidduck.MainButton
import com.stephensookra.isaidduck.MapArrow
import com.stephensookra.isaidduck.MapPicture
import com.stephensookra.isaidduck.Page
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.R
import com.stephensookra.isaidduck.SentenceField
import com.stephensookra.isaidduck.Tag
import com.stephensookra.isaidduck.Title
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.bigText
import com.stephensookra.isaidduck.mapIn
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Role.Coach
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.Shown
import com.stephensookra.isaidduck.room.Table
import com.stephensookra.isaidduck.room.TableWords
import com.stephensookra.isaidduck.room.whatChanged
import com.stephensookra.isaidduck.room.spoken
import com.stephensookra.isaidduck.room.missingLine
import com.stephensookra.isaidduck.room.whole
import com.stephensookra.isaidduck.twoColumns

@Composable
fun AllLocked(game: Game) = Page(
    "Five arrows locked", Paint.sun, onAbout = { game.open(Extra.About) },
    footer = { MainButton("Show all five") { game.send(Coach) { ClientMsg.Reveal(it) } } },
) {
    Title("Five arrows locked", 48.sp)
    Text("Same sentence, five seats. Now see them together.", style = Type.quote)
    Image(
        painterResource(R.drawable.coach_and_five), contentDescription = "A coach duck and five players.",
        Modifier.widthIn(max = 520.dp).fillMaxWidth().align(Alignment.CenterHorizontally), contentScale = ContentScale.FillWidth,
    )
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
    val count = now.arrows.size
    val title = if (count == 5) "All five arrows" else if (count == 1) "One arrow" else "$count arrows"
    val wide = twoColumns()
    val map: @Composable ColumnScope.() -> Unit = {
        ShownMap(game, now, Modifier.mapIn(this, wide)) { drawn.value }
        Text("\"${now.wording}\"", style = Type.strong)
        QuietButton(TableWords.OPEN) { table.value = true }
    }
    Page(
        title, Paint.paleSky, onAbout = { game.open(Extra.About) }, beside = if (wide) ({ Card { map() } }) else null,
        footer = {
            if (first) MainButton("Change the words") { game.send(Coach) { ClientMsg.Next(it) } } else MainButton("Put both side by side") { game.open(Extra.Compare) }
        },
    ) {
        Title(title)
        if (!wide) Card { map() }
        Card {
            Tag(if (count == 1) "This one was you" else if (count == 5) "All five are you" else "All $count were you")
            val met = remember(now) { Table(game.content, now).met }
            Text(if (met) "This plan matches an answer you marked." else "The words left this open.")
            ArrowTable(now)
            Text("The coach hoped for: ${now.goals.joinToString(", or ") { it.say.replaceFirstChar(Char::lowercase) }}.", style = Type.small)
        }
        if (first) QuietButton("Finish with these words") { game.open(Extra.LastLine) }
    }
}

@Composable
private fun ShownMap(game: Game, shown: Shown, modifier: Modifier = Modifier, drawn: () -> Float = { 1f }) = MapPicture(
    game.content.world, shown.scene, shown.notes.spot, "They set up here", modifier.picture(shown.spoken),
    arrows = shown.arrows.map { MapArrow(it.seat, it.draft.path, it.draft.stamp, it.thereAt, it.draft.hold) }, missing = shown.missing.toSet(), drawn = drawn,
)

/** The same facts as the picture, for large text and for the screen reader. */
@Composable
private fun ArrowTable(shown: Shown) {
    Column(verticalArrangement = Arrangement.spacedBy(if (bigText()) 12.dp else 4.dp)) {
        if (bigText()) {
            for (arrow in shown.arrows) Text(arrow.spoken)
        } else {
            Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, Arrangement.spacedBy(8.dp)) {
                Text("Ends near", Modifier.weight(1f), style = Type.small)
                Text("Leaves", Modifier.widthIn(min = 56.dp), textAlign = TextAlign.End, style = Type.small)
                Text("There", Modifier.widthIn(min = 56.dp), textAlign = TextAlign.End, style = Type.small)
            }
            for (arrow in shown.arrows) Row(Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = arrow.spoken }, Arrangement.spacedBy(8.dp)) {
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
        shown.missingLine?.let { Text(it) }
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
        footer = { MainButton("Try it on a similar round") { game.send(Coach) { ClientMsg.Seal(it, sentence, before.goals) } } },
    ) {
        Title("Change the words")
        Card {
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
        Text("Two similar rounds, not the same one. All ${before.arrows.size + now.arrows.size} arrows were you. This shows how the test works. It does not show that new words help.")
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
    ShownMap(game, shown)
    shown.missingLine?.let { Text(it) }
}
