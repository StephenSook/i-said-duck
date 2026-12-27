package com.stephensookra.isaidduck.screens

import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.stephensookra.isaidduck.CoachCard
import com.stephensookra.isaidduck.Extra
import com.stephensookra.isaidduck.Fault
import com.stephensookra.isaidduck.Game
import com.stephensookra.isaidduck.JobCard
import com.stephensookra.isaidduck.MainButton
import com.stephensookra.isaidduck.Page
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.SentenceField
import com.stephensookra.isaidduck.Title
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.bigText
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Count
import com.stephensookra.isaidduck.room.LastLine
import com.stephensookra.isaidduck.room.Role.Coach
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.dates
import com.stephensookra.isaidduck.room.riotNotice
import com.stephensookra.isaidduck.room.share
import com.stephensookra.isaidduck.room.shareText
import com.stephensookra.isaidduck.room.Table
import com.stephensookra.isaidduck.room.stillTrue
import com.stephensookra.isaidduck.shared

@Composable
fun WriteLastLine(game: Game) {
    val met = Table(game.content, (game.coach as View.Revealed).now).met
    val line = game.desk.line
    fun put(new: LastLine) {
        game.desk = game.desk.copy(line = new)
    }
    Page(
        "The last line", Paint.paleSky, onAbout = { game.open(Extra.About) },
        footer = { MainButton("Make the card") { game.send(Coach) { ClientMsg.Finish(it, line) } } },
    ) {
        CoachCard(listOf("The last", "line")) {
            Text(if (met) "Write the job in one line." else "The words left this open. Leave it open on purpose or change the words.")
            if (!line.leftOpen) {
                SentenceField("Who checks it?", line.who) { put(line.copy(who = it)) }
                SentenceField("With what?", line.withWhat) { put(line.copy(withWhat = it)) }
                SentenceField("When?", line.`when`) { put(line.copy(`when` = it)) }
                SentenceField("Skip it if", line.skipIf) { put(line.copy(skipIf = it)) }
            }
            if (!met) Row(
                Modifier.fillMaxWidth().toggleable(line.leftOpen, role = Role.Switch) { put(line.copy(leftOpen = it)) }.heightIn(min = 48.dp),
                Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
            ) {
                Text("Leave this open on purpose", Modifier.weight(1f), style = Type.strong)
                Switch(
                    line.leftOpen, null,
                    colors = SwitchDefaults.colors(checkedTrackColor = Paint.deepSky, uncheckedTrackColor = Color.White, uncheckedThumbColor = Paint.ink, uncheckedBorderColor = Paint.ink),
                )
            }
            Fault(game.refusal)
        }
        QuietButton("Back to the arrows", onClick = game::backToArrows)
    }
}

@Composable
fun CardPage(game: Game, page: View.Finished) {
    val context = LocalContext.current
    val habit = page.habit
    Page(
        "Your card", Paint.night, onAbout = { game.open(Extra.About) },
        footer = { MainButton("Start again", Paint.sun, Paint.ink, onClick = game::startAgain) },
    ) {
        // Only a card that says "Seat 2", as the first one does, names one of the five.
        JobCard(Seat.all.find { !page.line.leftOpen && page.line.who.trim().equals("seat ${it.number}", ignoreCase = true) }) {
            Title(if (page.line.leftOpen) "Still open" else "One job, one person", 48.sp)
            Text(page.line.text, style = Type.quote)
            Text(habit.stillTrue)
            CountRow("Early matches", habit.early)
            CountRow("Later matches", habit.later)
            CountRow("Other teams", habit.others)
            Text("Made up, like every team and count in this copy.", style = Type.small)
            QuietButton("Share this card") {
                val card = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, shareText(page.line, habit))
                context.startActivity(Intent.createChooser(card, null))
            }
        }
    }
}

/** A count is never shown without its dates. */
@Composable
private fun CountRow(name: String, count: Count) {
    val numbers = @Composable {
        Column {
            Text(count.share, style = Type.strong)
            Text(count.dates, style = Type.small)
        }
    }
    val together = Modifier.semantics(mergeDescendants = true) {}
    if (bigText()) Column(together) { Text(name, style = Type.strong); numbers() }
    else Row(together, Arrangement.spacedBy(12.dp)) { Text(name, Modifier.widthIn(min = 132.dp), style = Type.strong); numbers() }
}

@Composable
fun About(onClose: () -> Unit) {
    val context = LocalContext.current
    val notice = remember { riotNotice(context.shared("NOTICE.md")).orEmpty() }
    Page("About I Said Duck", Paint.paper, onAbout = null, footer = { MainButton("Close", onClick = onClose) }) {
        Title("I Said Duck")
        Text("A coach writes one sentence. Five players each draw where they would go. All five arrows appear at once, so she sees if her words were clear.")
        Section("Made-up rounds only", "The map, the teams, the players, the counts and the dates are invented. No real match is shown.")
        Section("Alone, in this version", "You draw for all five seats. Nobody else has answered, and the app never makes up another person's arrow.")
        Section("Nothing leaves this phone", "The app cannot use the network. It has no accounts and collects nothing. It forgets the round when you close it.")
        Section("Notice", notice)
        Licence("Google Sans Flex", "OFL-GoogleSansFlex.txt")
        Licence("Nunito", "OFL-Nunito.txt")
    }
}

@Composable
private fun Section(name: String, text: String) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(name, Modifier.semantics { heading() }, style = Type.quote)
        Text(text)
    }
}

@Composable
private fun Licence(font: String, file: String) {
    val context = LocalContext.current
    var open by rememberSaveable { mutableStateOf(false) }
    QuietButton("Licence for $font", Modifier.semantics { stateDescription = if (open) "Open" else "Closed" }) { open = !open }
    if (open) Text(remember { context.shared(file) }, style = Type.small)
}
