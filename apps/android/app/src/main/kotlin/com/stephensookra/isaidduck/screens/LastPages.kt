package com.stephensookra.isaidduck.screens

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.print.PrintManager
import android.widget.Toast
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import com.stephensookra.isaidduck.BuildConfig
import com.stephensookra.isaidduck.CardPrintAdapter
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
import com.stephensookra.isaidduck.room.GoalResult
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.TableWords
import com.stephensookra.isaidduck.room.text
import com.stephensookra.isaidduck.room.stillTrue
import com.stephensookra.isaidduck.shared

@Composable
fun WriteLastLine(game: Game) {
    val now = (game.coach as View.Revealed).now
    val line = game.desk.line ?: now.suggestedLine
    val fault = game.refusal
    val target = if (fault?.field == "who") line.missingField else fault?.field
    var attempt by remember { mutableIntStateOf(0) }
    fun put(new: LastLine) {
        game.desk = game.desk.copy(line = new)
        game.refusal = null
    }
    @Composable
    fun Field(key: String, input: @Composable () -> Unit) {
        val focus = remember { FocusRequester() }
        val sight = remember { BringIntoViewRequester() }
        Column(Modifier.focusRequester(focus).bringIntoViewRequester(sight), Arrangement.spacedBy(12.dp)) {
            input()
            if (target == key && fault != null) {
                Fault(fault.why, fault.fix)
                LaunchedEffect(attempt) {
                    focus.requestFocus()
                    sight.bringIntoView()
                }
            }
        }
    }
    Page(
        "The last line", Paint.paleSky, onAbout = { game.open(Extra.About) },
        footer = { MainButton("Make the card") {
            if (!game.send(Coach) { ClientMsg.Finish(it, line) }) attempt++
        } },
    ) {
        CoachCard(listOf("The last", "line")) {
            Text(if (game.desk.needsNewCard) "The card rules changed. Make this card again." else Sentences.CARD_GUIDE)
            if (!now.reading.canAssign) {
                if (game.desk.needsNewCard) Text(line.text)
                Text(Sentences.LEFT_OPEN, style = Type.strong)
            } else if (now.result == GoalResult.Uncertain) {
                Text("${TableWords.UNSURE} ${Sentences.CHOOSE_JOB}", style = Type.strong)
            }
            if (now.reading.canAssign) Field("who") {
                if (now.result != GoalResult.Uncertain) {
                    SentenceField("Who checks it?", line.who) { put(line.copy(who = it)) }
                }
                if (!line.leftOpen && (now.result == GoalResult.Uncertain || line.assignedSeat == null)) {
                    val seats = Seat.all.map { "Seat ${it.number}" }
                    Pick(Sentences.WHICH_SEAT, line.assignedSeat?.let { "Seat ${it.number}" } ?: Sentences.CHOOSE_SEAT, seats) {
                        put(line.copy(who = seats[it]))
                    }
                }
            }
            if (now.reading.canAssign) Field("withWhat") { SentenceField("With what?", line.withWhat) { put(line.copy(withWhat = it)) } }
            if (now.reading.canAssign) Field("when") { SentenceField("When?", line.`when`) { put(line.copy(`when` = it)) } }
            if (now.reading.canAssign) Field("skipIf") { SentenceField("Skip it if", line.skipIf) { put(line.copy(skipIf = it)) } }
            if (now.result != GoalResult.Met) Field("leftOpen") {
                Row(
                    Modifier.fillMaxWidth().toggleable(line.leftOpen, role = Role.Switch) { put(line.copy(leftOpen = it)) }.heightIn(min = 48.dp),
                    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
                ) {
                    Text(Sentences.LEAVE_OPEN, Modifier.weight(1f), style = Type.strong)
                    Switch(
                        line.leftOpen, null,
                        colors = SwitchDefaults.colors(checkedTrackColor = Paint.deepSky, uncheckedTrackColor = Color.White, uncheckedThumbColor = Paint.ink, uncheckedBorderColor = Paint.ink),
                    )
                }
            }
            if (target == "phase" || target == "roundId" || target == "role") Fault(fault)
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
        JobCard(page.line.assignedSeat) {
            Title(if (page.line.leftOpen) "Still open" else "One job, one person", 48.sp)
            Text(page.text, style = Type.quote)
            Text(habit.stillTrue)
            CountRow("Early matches", habit.early)
            CountRow("Later matches", habit.later)
            CountRow("Other teams", habit.others)
            Text("Made up, like every team and count in this copy.", style = Type.small)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                QuietButton("Share this card") {
                    val card = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, page.shareText)
                    context.startActivity(Intent.createChooser(card, null))
                }
                val activity = LocalActivity.current
                if (page.shown != null && activity?.packageManager?.hasSystemFeature(PackageManager.FEATURE_PRINTING) == true) {
                    activity.getSystemService(PrintManager::class.java)?.let { printer ->
                        QuietButton("Print") {
                            printer.print("I Said Duck", CardPrintAdapter(page, game.content.world), null)
                        }
                    }
                }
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
        Section("Play alone", "Draw for all five seats offline.")
        Section("Live room", "The room gets your seat number, arrow, times and the word you tap. Nobody types a name.")
        Text("The room makes your key. This phone sends it back each time you rejoin.")
        Text("The room empties after 24 hours. If the coach saves the session, a copy stays.")
        if (BuildConfig.ROOM_SITE.isNotBlank()) {
            QuietButton("Privacy policy") {
                val url = "${BuildConfig.ROOM_SITE}/privacy"
                try {
                    context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
                } catch (_: ActivityNotFoundException) {
                    Toast.makeText(context, "Open $url in a browser.", Toast.LENGTH_LONG).show()
                }
            }
        }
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
