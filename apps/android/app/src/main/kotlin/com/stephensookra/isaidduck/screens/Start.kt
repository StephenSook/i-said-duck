package com.stephensookra.isaidduck.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import com.stephensookra.isaidduck.SentenceField
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.fieldShape
import com.stephensookra.isaidduck.mapIn
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.Role.Coach
import com.stephensookra.isaidduck.room.Sentences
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
fun Start(game: Game, writing: View.Writing, join: () -> Unit) {
    val world = game.content.world
    val notes = writing.notes
    val desk = game.desk
    val wording = desk.sentence ?: writing.firstWords
    val wide = twoColumns()
    val map: @Composable ColumnScope.() -> Unit = {
        MapPicture(
            world, writing.scene, notes.spot, notes.early,
            Modifier.mapIn(this, wide).picture("Map of ${world.name}. They set up at ${world.nearestPlace(notes.spot.middle)}."),
        )
    }
    Page(
        "I Said Duck", Paint.sun, onAbout = { game.open(Extra.About) }, beside = if (wide) ({ Card { map() } }) else null,
        footer = { MainButton("Draw what you would do") { game.send(Coach) { ClientMsg.Seal(it, wording, desk.goals) } } },
    ) {
        CoachCard(listOf("Same words.", "Five", "ways."), 48.sp, wire = true) {
            Text(Sentences.INTRO)
            if (!wide) map()
            Column(Modifier.semantics(mergeDescendants = true) {}) {
                Text(notes.text)
                Text(notes.dates, style = Type.small)
                writing.estimate?.let { Text(it, style = Type.small) }
            }
            if (desk.sentence == null) {
                Text("The coach says: \"$wording\"", style = Type.quote)
                QuietButton("Use my words") { game.desk = desk.copy(sentence = wording) }
            } else {
                SentenceField("Your sentence", wording) { game.desk = desk.copy(sentence = it) }
                Goals(game)
            }
            Fault(game.refusal)
            if (BuildConfig.DEBUG || BuildConfig.ROOM_SITE.isNotBlank()) QuietButton("Join a room", onClick = join)
        }
    }
}

/** What the coach marks before anyone draws. No player sees it before the reveal. */
@Composable
internal fun Goals(game: Game) {
    val picked = game.desk.goals
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Answers you would be happy with", style = Type.strong)
        for (goal in Goal.entries) {
            val on = goal in picked
            ChoiceRow(on, Modifier.toggleable(on, role = Role.Checkbox) { checked ->
                game.desk = game.desk.copy(goals = Goal.entries.filter { if (it == goal) checked else it in picked })
                game.refusal = null
            }) {
                Checkbox(on, null, colors = CheckboxDefaults.colors(checkedColor = Paint.ink, uncheckedColor = Paint.ink))
                Text(goal.say)
            }
        }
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
