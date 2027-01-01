package com.stephensookra.isaidduck.screens

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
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
import androidx.compose.runtime.rememberCoroutineScope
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
import com.stephensookra.isaidduck.BigPage
import com.stephensookra.isaidduck.Project
import com.stephensookra.isaidduck.finishedLine
import com.stephensookra.isaidduck.saveWidgetLine
import com.stephensookra.isaidduck.BuildConfig
import com.stephensookra.isaidduck.CardCopy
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
import com.stephensookra.isaidduck.Toggle
import com.stephensookra.isaidduck.cardPicture
import com.stephensookra.isaidduck.bigText
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.counts
import com.stephensookra.isaidduck.room.LastLine
import com.stephensookra.isaidduck.room.RevealDetails
import com.stephensookra.isaidduck.room.Role.Coach
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Shown
import com.stephensookra.isaidduck.room.Step
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.riotNotice
import com.stephensookra.isaidduck.room.World
import com.stephensookra.isaidduck.room.GoalResult
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.TableWords
import com.stephensookra.isaidduck.room.text
import com.stephensookra.isaidduck.room.stillTrue
import com.stephensookra.isaidduck.room.title
import com.stephensookra.isaidduck.room.oldPlan
import com.stephensookra.isaidduck.room.lockLine
import com.stephensookra.isaidduck.room.playerLines
import com.stephensookra.isaidduck.shared
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun WriteLastLine(game: Game) {
    val context = LocalContext.current
    val now = (game.coach as View.Revealed).now
    val line = game.desk.line ?: now.suggestedLine
    LastLineForm(now, line, game.refusal, game.desk.needsNewCard,
        onAbout = { game.open(Extra.About) }, back = game::backToArrows, put = {
            game.desk = game.desk.copy(line = it)
            game.keep()
            game.refusal = null
        }) { plan ->
        val sent = game.send(Coach) { ClientMsg.Finish(it, plan) }
        if (sent) saveWidgetLine(context, finishedLine(game.coach))
        sent
    }
}

@Composable
internal fun LastLineForm(
    now: Shown?, line: LastLine, fault: Step.Refused?, redo: Boolean = false,
    online: RevealDetails? = null, busy: Boolean = false,
    seats: List<Seat> = Seat.all, emptyTitle: String = "Nobody answered.",
    onAbout: (() -> Unit)? = null, back: () -> Unit, put: (LastLine) -> Unit, submit: (LastLine) -> Boolean,
) {
    val result = online?.result ?: now?.result ?: GoalResult.Missed
    val reason = when {
        online != null -> if (online.arrows.isEmpty()) emptyTitle else online.finishReason
        now == null -> emptyTitle
        else -> now.reading.reason
    }
    val canAssign = online?.canAssign ?: (now?.reading?.canAssign == true)
    val team = online?.team ?: now?.team
    val together = team != null && !line.pickOne
    val plan = line.cardJob(team, line.pickOne)
    val target = if (fault?.field == "who") plan.missingField ?: "who" else fault?.field
    var attempt by remember { mutableIntStateOf(0) }
    @Composable
    fun Input(label: String, value: String, change: (String) -> LastLine) {
        SentenceField(label, value) { if (it.length <= 60 || it.length < value.length) put(change(it)) }
    }
    @Composable
    fun Field(key: String, input: @Composable () -> Unit) {
        val focus = remember { FocusRequester() }
        val sight = remember { BringIntoViewRequester() }
        Column(Modifier.focusRequester(focus).bringIntoViewRequester(sight), Arrangement.spacedBy(12.dp)) {
            input()
            if (online == null && target == key && fault != null) {
                Fault(fault.why, fault.fix)
                LaunchedEffect(attempt) {
                    focus.requestFocus()
                    sight.bringIntoView()
                }
            }
        }
    }
    Page(
        now?.lastAction ?: Sentences.FINISH, Paint.paleSky, onAbout = onAbout,
        footer = { MainButton("Make the card", enabled = !busy) {
            if (!submit(plan)) attempt++
        } },
    ) {
        CoachCard(if (canAssign) listOf("Write the", "last line") else listOf("Finish with", "these words")) {
            Text(if (redo) "The card rules changed. Make this card again." else Sentences.CARD_GUIDE)
            if (!canAssign) {
                if (redo) Text(line.text)
                Text(Sentences.unassigned(result, reason), style = Type.strong)
            } else if (result == GoalResult.Uncertain) {
                Text("${reason ?: TableWords.UNSURE} ${Sentences.CHOOSE_JOB}", style = Type.strong)
            }
            team?.let {
                if (together) Text(it.line + ".", style = Type.strong)
                Toggle("Give one player the job instead", line.pickOne) { put(line.copy(pickOne = it)) }
            }
            if (canAssign && !together) Field("who") {
                if (result != GoalResult.Uncertain) {
                    Input("Who checks it?", line.who) { line.copy(who = it) }
                }
                if (!line.leftOpen && (result == GoalResult.Uncertain || line.assignedSeat == null)) {
                    val labels = seats.map { "Seat ${it.number}" }
                    Pick(Sentences.WHICH_SEAT, line.assignedSeat?.let { "Seat ${it.number}" } ?: Sentences.CHOOSE_SEAT, labels) {
                        put(line.copy(who = labels[it]))
                    }
                }
            }
            if (canAssign && !together) Field("withWhat") { Input("With what?", line.withWhat) { line.copy(withWhat = it) } }
            if (canAssign) Field("when") { Input("When?", line.`when`) { line.copy(`when` = it) } }
            if (canAssign) Field("skipIf") { Input(if (together) "Change this if" else "Skip it if", line.skipIf) { line.copy(skipIf = it) } }
            if (result != GoalResult.Met) Field("leftOpen") {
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
            if (online != null || target == "phase" || target == "roundId" || target == "role") Fault(fault)
        }
        QuietButton("Back to the arrows", onClick = back)
    }
}

@Composable
fun CardPage(game: Game, page: View.Finished) {
    val card = remember(page) { CardCopy(page) }
    Project(BigPage.Last(listOfNotNull(card.text, page.shown?.details?.feelLine).joinToString("\n")))
    Page(
        page.title, Paint.night, onAbout = { game.open(Extra.About) },
        footer = { CopyButton(card) },
    ) {
        JobCard(page.line.assignedSeat) {
            Title(page.title, 48.sp)
            Text(page.text, style = Type.quote)
            for (line in card.caption) Text(line)
            page.oldPlan?.let { Text(it) }
            CardCounts(card)
            Text(Sentences.PLAYERS, Modifier.semantics { heading() }, style = Type.strong)
            for (row in page.playerLines(game.content.world)) Text(row)
            Text(Sentences.CARD_GUIDE, style = Type.small)
            Text(page.lockLine, style = Type.small)
            Text(Sentences.MADE_UP, style = Type.small)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                if (game.canSwitch) QuietButton("Another team", onClick = game::anotherTeam)
                QuietButton("Start again", onClick = game::startAgain)
                ShareButtons(card, game.content.world)
            }
        }
    }
}

@Composable
internal fun NearbyCardPage(
    card: CardCopy, world: World, exit: () -> Unit, mine: String? = null,
    digits: (() -> Unit)? = null, fault: String? = null,
) {
    if (mine == null) Project(BigPage.Last(card.text))
    Page(card.title, Paint.night, onAbout = null, footer = { CopyButton(card) }) {
        JobCard(null) {
            fault?.let { Text(it, style = Type.strong) }
            if (mine == null) {
                Text(card.title, style = Type.small)
                Title("Read this out loud.")
            } else if (mine.isNotEmpty()) {
                Text(mine, Modifier.semantics { heading() }, style = Type.quote)
            }
            Text(card.text, style = Type.quote)
            for (line in card.caption) Text(line)
            CardCounts(card)
            Text(Sentences.CARD_GUIDE, style = Type.small)
            Text(Sentences.MADE_UP, style = Type.small)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                ShareButtons(card, world)
                if (digits != null) QuietButton("Show the six digits", onClick = digits)
                QuietButton(if (mine == null) "Back" else "Leave it", onClick = exit)
            }
        }
    }
}

@Composable
private fun CardCounts(card: CardCopy) {
    Text(Sentences.COUNTS, Modifier.semantics { heading() }, style = Type.strong)
    Text(card.habit.stillTrue)
    for (count in card.habit.counts) CountRow(count.name, count.words, count.dates)
}

@Composable
private fun CopyButton(card: CardCopy) {
    val context = LocalContext.current
    MainButton("Copy for team chat", Paint.sun, Paint.ink) {
        context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText("I Said Duck", card.shareText))
        if (android.os.Build.VERSION.SDK_INT < 33) Toast.makeText(context, "Copied.", Toast.LENGTH_SHORT).show()
    }
}

@Composable
internal fun ShareTextButton(text: String) {
    val context = LocalContext.current
    QuietButton("Share this card") {
        val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        context.startActivity(Intent.createChooser(intent, null))
    }
}

@Composable
private fun ShareButtons(card: CardCopy, world: World) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    ShareTextButton(card.shareText)
    if (card.solo != null && card.solo.shown == null) return
    QuietButton("Share as picture") {
        scope.launch {
            try {
                val picture = withContext(Dispatchers.IO) { cardPicture(context, card, world) }
                context.startActivity(Intent.createChooser(picture, null))
            } catch (_: IOException) {
                Toast.makeText(context, "Could not save the picture.", Toast.LENGTH_SHORT).show()
            } catch (_: ActivityNotFoundException) {
                Toast.makeText(context, "Could not share the picture.", Toast.LENGTH_SHORT).show()
            }
        }
    }
    val activity = LocalActivity.current
    if (activity?.packageManager?.hasSystemFeature(PackageManager.FEATURE_PRINTING) == true) {
        activity.getSystemService(PrintManager::class.java)?.let { printer ->
            QuietButton("Print") {
                printer.print("I Said Duck", CardPrintAdapter(card, world), null)
            }
        }
    }
}

/** A count is never shown without its dates. */
@Composable
private fun CountRow(name: String, words: String, dates: String) {
    val numbers = @Composable {
        Column {
            Text(words, style = Type.strong)
            Text(dates, style = Type.small)
        }
    }
    val together = Modifier.semantics(mergeDescendants = true) {}
    if (bigText()) Column(together) { Text(name, style = Type.strong); numbers() }
    else Row(together, Arrangement.spacedBy(12.dp)) { Text(name, Modifier.widthIn(min = 74.dp), style = Type.strong); numbers() }
}

private const val ISSUES = "https://github.com/StephenSook/i-said-duck/issues"

@Composable
private fun BrowserLink(label: String, url: String) {
    val context = LocalContext.current
    var missing by remember { mutableStateOf(false) }
    QuietButton(label) {
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
            missing = false
        } catch (_: ActivityNotFoundException) {
            missing = true
        }
    }
    if (missing) Text("No browser is available.")
}

@Composable
fun About(onClose: () -> Unit) {
    val context = LocalContext.current
    val notice = remember { riotNotice(context.shared("NOTICE.md")).orEmpty() }
    Page("About I Said Duck", Paint.paper, onAbout = null, footer = { MainButton("Close", onClick = onClose) }) {
        Title("I Said Duck")
        Text("A coach writes one sentence. Five players each draw where they would go. All five arrows appear at once, so the coach can compare the plans.")
        Section("Where maps come from", "Practice and rooms with no internet use made-up maps. A live room can use public match data. If the app gets a map from the site, it keeps that map, your drawing and your last line in memory only.")
        Section("Play alone", "Draw for all five seats offline. This phone keeps your practice round and drafts until you start again.")
        Section("Home screen", "Only solo and nearby cards update the widget. It shows the last line. A live coach card leaves it unchanged.")
        Section("Room with no internet", "Bluetooth links the phones. This phone keeps the final card with your saved room until you leave it. On older phones, Android asks for location to find the room.")
        Text("With room alerts on, Bluetooth can stay connected while the screen is locked.")
        Text("Scan a code or paste it. The app reads camera frames in memory and does not save them.")
        Text("Your seat and round stay in a private file on this phone. Leave it to erase the file. Closing the app keeps it. The coach keeps the room in memory.")
        Section("Live room", "The room gets your seat number, arrow, times and the word you tap. Nobody types a name.")
        Text("The room makes your key. This phone sends it back each time you rejoin.")
        Text("A new code stops the old key from working. The next phone in that seat can see its locked arrow.")
        Text("Your reason and any guess go to the room too. The room empties 24 hours after it opens. If the coach saves a session, that copy stays until the coach deletes it. The coach's device keeps the link and the delete key until then.")
        Text("This phone keeps your room key, seat codes, seats taken, invites shown and unsent words and answers for up to 24 hours. A new room replaces an open one. Finished rooms stay until you save them, throw them away or the 24 hours end. If a save gets no answer, this phone keeps that key for up to 24 hours and retries when you open the app. If the room closes first, you may lose the delete key. Up to four saves can wait. Forget rooms removes them.")
        Text("This phone keeps links and keys for each seat in up to four rooms. For maps packed in the app, it also keeps drawings and waiting answers. A fifth replaces the oldest. Each expires 24 hours after its last save. The app removes your seat when it sees the room end.")
        Text("For those maps, this phone keeps your latest seat number and final instructions for 24 hours. Open Join a room and tap Remove last line. The app clears expired saves when it reads them. Clear app storage in Settings to erase all app data.")
        Section("Be kind", "Words in a room come from people you know. If somebody writes something bad, leave the room and tell us.")
        BrowserLink("Report a problem", ISSUES)
        if (BuildConfig.ROOM_SITE.isNotBlank()) BrowserLink("Privacy policy", "${BuildConfig.ROOM_SITE}/privacy")
        Section("Notice", notice)
        Licence("Google Sans Flex", "OFL-GoogleSansFlex.txt")
        Licence("Nunito", "OFL-Nunito.txt")
        Text("Version ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})", style = Type.small)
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
