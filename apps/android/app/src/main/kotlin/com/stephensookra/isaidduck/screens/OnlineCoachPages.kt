package com.stephensookra.isaidduck.screens

import android.content.ClipData
import android.content.ClipboardManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.LocalSaveableStateRegistry
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.stephensookra.isaidduck.*
import com.stephensookra.isaidduck.room.Floor
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.Step
import com.stephensookra.isaidduck.room.Table
import com.stephensookra.isaidduck.room.dates
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.room.middle
import com.stephensookra.isaidduck.room.nearestPlace
import com.stephensookra.isaidduck.room.readable
import com.stephensookra.isaidduck.room.share
import kotlinx.coroutines.delay
import kotlin.time.Duration.Companion.milliseconds

@Composable
internal fun OnlineCoachPages(coach: OnlineCoach, leave: () -> Unit) {
    val activity = LocalActivity.current as ComponentActivity
    DisposableEffect(activity, coach) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> coach.active(true)
                Lifecycle.Event.ON_RESUME -> coach.checkTime()
                Lifecycle.Event.ON_STOP -> coach.active(false)
                else -> Unit
            }
        }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            coach.active(false)
        }
    }
    BackHandler(onBack = leave)
    val state = coach.state
    val maps = coach.maps
    RoomAwake(live = state.status)
    val fault = state.fault?.let { Step.Refused(it.field, it.why, it.fix) }
    val page = state.coachPage
    val view = state.view
    val floor = coach.floor
    val liveList = (page != null || view is View.Revealed) && !state.canRejoin
    val canShare = ((coach.ready || liveList) && page !is CoachPage.Lobby) || coach.finishedSession?.screenLink != null
    var sharing by remember(canShare) { mutableStateOf(false) }
    val controls: @Composable () -> Unit = {
        Column(Modifier.fillMaxWidth().background(Paint.sun)) {
            if (maps != null) LiveBar(state, leave)
            if (coach.saveFailed) Text("Could not save the room. Keep the app open.", Modifier.padding(horizontal = 16.dp))
            if (canShare) QuietButton("Seats and big screen", Modifier.padding(horizontal = 16.dp)) { sharing = true }
        }
    }
    val scroll = bigText()
    CompositionLocalProvider(
        LocalMadeUp provides coach.madeUp,
        LocalSaveableStateRegistry provides null,
        LocalPageControls provides if (scroll) controls else null,
    ) {
        if (sharing) CompositionLocalProvider(LocalPageControls provides null) {
            androidx.compose.ui.window.Dialog(onDismissRequest = { sharing = false }) {
                Page("Seats and big screen", Paint.paleSky, null, footer = {
                    MainButton("Back") { sharing = false }
                }) {
                    Fault(fault)
                    Invitations(coach, null)
                }
            }
        }
        Column(Modifier.fillMaxSize().background(Paint.sun)
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
            if (!scroll) controls()
            if (view is View.Revealed && maps != null && floor != null && !state.canRejoin && !coach.expired) {
                key(view.now.id) { CoachResult(coach, maps, floor, view, fault) }
            } else key(page?.javaClass, view?.javaClass, state.canRejoin) {
                Page("Live room", if (view is View.Finished) Paint.night else Paint.paleSky, null, footer = {
                    // Below the keyboard and long pages the main button would be out of sight.
                    if (page is CoachPage.Waiting) ShowButton(coach, page)
                    else if (page is CoachPage.Writing && floor != null) StartButton(coach, page)
                }) {
                    Fault(fault)
                    when {
                        coach.opening -> Text("Opening a room.")
                        maps == null -> {
                            if (coach.ticket != null) {
                                Title("Your saved room")
                                MainButton("Go back to your room", onClick = coach::resume)
                                Text("A new room replaces the key on this phone.")
                            }
                            MainButton("Open a new room", onClick = coach::create)
                            QuietButton("Back", onClick = leave)
                            SavedSessionList(coach.sessions)
                        }
                        coach.expired -> Text("These match rounds are over.")
                        state.canRejoin -> MainButton("Join again", onClick = coach::rejoin)
                        state.status == Status.Closed -> Text("This room has closed.")
                        state.status == Status.Elsewhere -> Text("This room is open on another device.")
                        state.status == Status.Failed -> if (fault == null) Text("Could not open the room.")
                        page is CoachPage.Lobby -> Seats(coach, page)
                        page is CoachPage.Waiting -> Waiting(page)
                        view is View.Finished -> {
                            JobCard(null) {
                                Title("Your last line")
                                Text(view.line, style = Type.quote)
                                view.doneMeans?.let { Text(it) }
                                view.feelLine?.let { Text(it) }
                                Text(Sentences.CARD_GUIDE, style = Type.small)
                                ShareTextButton(view.shareText + if (coach.madeUp) "\n${Sentences.MADE_UP}" else "")
                            }
                            coach.finishedSession?.let { SaveSession(it) }
                        }
                        coach.mapStatus == MapStatus.Failed -> {
                            Text("This app cannot show this map.")
                            MainButton("Try again", onClick = maps::retry)
                        }
                        page is CoachPage.Writing && floor != null -> Writing(coach, floor, page)
                        coach.mapStatus == MapStatus.Loading -> Text("Getting the map.")
                        else -> Text("Joining")
                    }
                }
            }
        }
    }
}

@Composable
private fun Seats(coach: OnlineCoach, page: CoachPage.Lobby) {
    val joined = coach.state.coachSeats.orEmpty().size
    Title(if (joined == 5) "All five are in" else "Open the five seats")
    Text("$joined of 5 joined", Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    var expanded by remember { mutableStateOf(true) }
    QuietButton("Seats and big screen") { expanded = !expanded }
    if (expanded) Invitations(coach, page)
    RoundChoices(coach, page.habits)
}

@Composable
private fun Invitations(coach: OnlineCoach, page: CoachPage.Lobby?) {
    var selected by remember { mutableIntStateOf(0) }
    if (page == null && coach.saveFailed) Text("Could not save the room. Keep the app open.")
    val seats = coach.state.coachSeats
    val ticket = coach.ticket
    val available = coach.invitations
    var asking by remember { mutableIntStateOf(0) }
    var showing by remember { mutableStateOf<View.Lobby.Place?>(null) }
    if (ticket != null && coach.state.status != Status.Online) Text("Reconnecting")
    if (ticket != null) for (seat in Seat.all) {
        val number = seat.number
        val pending = coach.state.pendingCode == seat
        val place = available.find { it.seat == seat }
        val taken = seats?.contains(number) == true && coach.state.status == Status.Online
        val unsure = seats == null && selected != number && ticket.mayBeTaken(seat)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(if (taken) "Seat $number taken" else if (unsure) "Seat $number may be taken" else "Seat $number",
                Modifier.align(Alignment.CenterVertically))
            QuietButton(if (pending) "Sending" else "New code",
                spoken = if (pending) "Sending for seat $number" else "New code for seat $number", enabled = coach.ready) {
                asking = number
            }
        }
        if (!coach.ready) continue
        val visible = place ?: showing?.takeIf { it.seat == seat && selected == number } ?: continue
        val link = ticket.link(visible) ?: continue
        Card {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                if (place != null) ShareSeat(link, "Share seat $number") { coach.offer(number) }
                QuietButton(if (selected == number) "Hide code" else "Show code",
                    spoken = if (selected == number) "Hide code" else "Show code for seat $number") {
                    if (selected != number && !coach.offer(number)) return@QuietButton
                    selected = if (selected == number) 0 else number
                    showing = place
                }
            }
            if (selected == number) {
                val room = ticket.invite.room.toList().joinToString(" ")
                SeatCode(link, "QR code for seat $number. Room $room. Code ${ticket.spokenCode(visible)}", follow = true)
            }
        }
    }
    val number = asking
    if (number != 0) androidx.compose.material3.AlertDialog(
        onDismissRequest = { asking = 0 },
        title = {
            Text(if (number in seats.orEmpty()) "Make a new code for seat $number? The old phone leaves the seat."
                else "Make a new code for seat $number? The old code will stop working.")
        },
        confirmButton = { QuietButton("Make a new code", enabled = coach.ready) {
            asking = 0
            selected = number
            showing = null
            coach.send(CoachAction.NewCode(Seat(number)))
        } },
        dismissButton = { QuietButton("Keep it") { asking = 0 } },
    )
    LaunchedEffect(seats, coach.state.status, coach.state.fault) {
        if (coach.state.status != Status.Online || coach.state.fault != null ||
            (coach.state.pendingCode == null && selected in seats.orEmpty())) selected = 0
    }
    val screen = if (coach.ready) coach.ticket?.screenLink else coach.finishedSession?.screenLink
    screen?.let { link ->
        Card {
            Text("Big screen", style = Type.strong)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                ShareSeat(link, "Share big screen link", "Share the big screen link")
                QuietButton(if (selected == -1) "Hide code" else "Show code",
                    spoken = if (selected == -1) "Hide code" else "Show code for the big screen") {
                    selected = if (selected == -1) 0 else -1
                }
            }
            if (selected == -1) SeatCode(link, "Big screen QR code", follow = true)
            Text("Open this on a TV or a laptop. Everybody can look at it.")
        }
    }
}

@Composable
private fun RoundChoices(coach: OnlineCoach, choices: List<CoachPage.Choice>, picked: () -> Unit = {}) {
    Title("Pick a round")
    for (choice in choices) {
        MainButton("${choice.team}, ${choice.map}, ${choice.side}, ${choice.ability}",
            detail = "${choice.early.share}, ${choice.early.dates}", enabled = coach.ready) {
            coach.send(CoachAction.Pick(choice.id))
            picked()
        }
    }
    if (choices.isEmpty()) Text("No round is ready.")
}

@Composable
private fun Writing(coach: OnlineCoach, floor: Floor, page: CoachPage.Writing) {
    val choices = coach.state.coachHabits
    if (choices != null) {
        var picking by remember { mutableStateOf(false) }
        QuietButton(if (picking) "Cancel" else "Pick another round") { picking = !picking }
        if (picking) RoundChoices(coach, choices) { picking = false }
    }
    Card {
        MapPicture(floor.world, page.scene, page.notes.spot, "They set up here",
            Modifier.picture("They set up at ${floor.world.nearestPlace(page.notes.spot.middle)}."))
        Text(readable(page.notes.text), Modifier.semantics { heading() })
        key(page.roundId, page.scene.id) {
            CoachSentence(if (page.before == null) "Your sentence" else "Change the words", coach.words) {
                if (coach.state.coachPage === page) coach.edit(it, coach.goals)
            }
        }
        Goals(coach.goals) { coach.edit(coach.words, it) }
    }
}

@Composable
private fun StartButton(coach: OnlineCoach, page: CoachPage.Writing) =
    MainButton("Start the round", enabled = coach.ready && coach.words.isNotBlank() && coach.goals.isNotEmpty()) {
        coach.send(CoachAction.Seal(page.roundId, coach.words, coach.goals))
    }

@Composable
private fun open(page: CoachPage.Waiting): Boolean {
    val ready by produceState(page.ready(System.currentTimeMillis()), page) {
        value = page.ready(System.currentTimeMillis())
        delay((page.opensAt - System.currentTimeMillis()).coerceAtLeast(0L).milliseconds)
        value = true
    }
    return ready || page.lockedCount == 5
}

@Composable
private fun ShowButton(coach: OnlineCoach, page: CoachPage.Waiting) =
    MainButton("Show the arrows", enabled = coach.ready && open(page)) {
        coach.send(CoachAction.Reveal(page.round.id))
    }

@Composable
private fun Waiting(page: CoachPage.Waiting) {
    val count = "${page.lockedCount} of 5 locked"
    Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) { Title(count) }
    Text(page.round.wording, style = Type.quote)
    Text("${page.reasonCount} of ${page.lockedCount} said why.")
    page.lockLine?.let { Text(it, style = Type.small) }
    if (!open(page)) Text("You can show it when all five lock, or after 30 seconds.")
}

@Composable
private fun CoachResult(coach: OnlineCoach, maps: LiveMaps, floor: Floor, view: View.Revealed, fault: Step.Refused?) {
    val now = view.now
    val seats = now.answers.map { it.seat }
    val position = remember { mutableDoubleStateOf(-1.0) }
    var table by remember { mutableStateOf(false) }
    if (table) {
        BackHandler { table = false }
        return TableScreen(remember(floor, now) { Table(floor, now) }, solo = false) { table = false }
    }
    if (coach.finishing) {
        BackHandler { coach.finishing = false }
        val details = remember(floor, now) { now.details(floor) }
        var localFault by remember { mutableStateOf<Step.Refused?>(null) }
        return LastLineForm(null, coach.line ?: details.suggestedLine, localFault ?: fault, online = details, busy = !coach.ready,
            seats = seats, back = { coach.finishing = false }, put = { coach.line = it; localFault = null }) { plan ->
            val seat = plan.assignedSeat
            if (seat != null && seat !in seats) {
                localFault = Step.Refused("who", "Choose only seats that answered.", "Choose one seat.")
                false
            } else {
                coach.send(CoachAction.Finish(now.id, plan))
                true
            }
        }
    }
    Page("Live room", Paint.paleSky, null, footer = {}) {
        Fault(fault)
        LiveReveal(maps, floor, view, coach.state, position, { table = true }, correction = {
            CoachRead(seats, now.coachReading != null, enabled = coach.ready) { reading ->
                coach.send(CoachAction.ReadRound(now.id, reading))
            }
        }) {
            var advancing by remember(now.id) { mutableStateOf(false) }
            if (now.id != "round-6") MainButton("Change the words", enabled = coach.ready) { advancing = true }
            if (advancing) androidx.compose.material3.AlertDialog(
                onDismissRequest = { advancing = false },
                title = { Text("Start a new round and leave these arrows?") },
                confirmButton = { QuietButton("Change the words", enabled = coach.ready) {
                    advancing = false
                    coach.send(CoachAction.Next(now.id))
                } },
                dismissButton = { QuietButton("Stay") { advancing = false } },
            )
            MainButton("Write the last line", enabled = coach.ready) { coach.finishing = true }
        }
    }
}

@Composable
private fun SavedSessionList(sessions: SavedSessions) {
    var selected by remember { mutableStateOf<SessionPanel?>(null) }
    val page = selected
    if (sessions.unreadable) Text("Could not read your saved sessions.")
    for (room in sessions.finished) key(room) {
        Text(sessions.label(room), style = Type.strong)
        SaveSession(room)
    }
    val count = sessions.pending.size
    if (count > 0) {
        Text("Try again before the room closes or you may lose the delete key.")
        val retry = if (count == 1) "One room may be saved. Try again." else "$count rooms may be saved. Try again."
        QuietButton(retry, enabled = !sessions.busy, onClick = sessions::retryPending)
    }
    val said = if (sessions.busy) "Trying again." else sessions.reason
    if (said.isNotEmpty()) Text(said, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    if (count > 0) {
        var forgetting by remember { mutableStateOf(false) }
        if (forgetting) {
            Text("Forget waiting and finished rooms? You may lose the chance to delete a pending save.")
            MainButton("Forget rooms", onClick = sessions::forgetWaiting)
            QuietButton("Cancel") { forgetting = false }
        } else QuietButton("Forget rooms") { forgetting = true }
    }
    if (page != null) {
        BackHandler { selected = null }
        key(page) { SaveSession(page) }
        if (sessions.pages.isNotEmpty()) QuietButton("Saved sessions") { selected = null }
    } else if (sessions.pages.isNotEmpty()) {
        Text("Saved sessions", Modifier.semantics { heading() }, style = Type.quote)
        for (saved in sessions.pages) {
            QuietButton(saved.receipt?.name() ?: continue) {
                selected = saved
                saved.open()
            }
        }
    }
}

@Composable
private fun SaveSession(page: SessionPanel) {
    val context = LocalContext.current
    val browser = LocalUriHandler.current
    val link = page.link
    val target = remember { FocusRequester() }
    val focus = Modifier.focusRequester(target)
    var move by remember { mutableStateOf(false) }
    LaunchedEffect(link, page.confirm, page.gone, page.busy) {
        if (move && !page.busy) {
            if (link != null || page.gone) target.requestFocus()
            move = false
        }
    }
    Card {
        Text(if (link == null) "Let someone new try it" else "Saved for someone new",
            Modifier.semantics { heading() }, style = Type.quote)
        if (page.discarded) {
            Text("Room removed.")
        } else if (page.gone) {
            Text("This session is gone. The link no longer works.",
                focus.focusable().semantics { liveRegion = LiveRegionMode.Polite })
        } else if (link != null) {
            SelectionContainer {
                QuietButton(link) {
                    runCatching { browser.openUri(link) }.onFailure { page.note = "No browser is available." }
                }
            }
            SeatCode(link, "Code for the saved session")
            Text("They draw first, then see the saved answers. Return to this app to delete the session.")
            if (!page.stored) Text("Storage is off. Keep this page open to delete the session.")
            MainButton("Copy the link") {
                val copied = runCatching {
                    val clipboard = requireNotNull(context.getSystemService(ClipboardManager::class.java))
                    clipboard.setPrimaryClip(ClipData.newPlainText("I Said Duck", link))
                }
                page.note = if (copied.isSuccess) "Link copied." else "Select the link and copy it by hand."
            }
            ShareSeat(link, "Share the link")
            if (page.confirm) {
                fun keep() { move = true; page.confirm = false }
                BackHandler { if (!page.busy) keep() }
                val question = "Delete this session? Its link will stop working."
                Text(question, Modifier.semantics { paneTitle = question })
                MainButton("Yes, delete it", enabled = !page.busy) { move = true; page.remove() }
                QuietButton("Keep it", focus, enabled = !page.busy, onClick = ::keep)
            } else {
                QuietButton("Delete this session", focus, enabled = !page.busy) {
                    page.note = ""
                    move = true
                    page.confirm = true
                }
            }
        } else {
            if (page.unsent) {
                Text("Save or throw this room away within 24 hours of opening it.")
                var asking by remember { mutableStateOf(false) }
                if (asking) {
                    Text("Throw away this room?")
                    QuietButton("Throw away") { page.discard() }
                    QuietButton("Keep it") { asking = false }
                } else QuietButton("Throw away") { asking = true }
            }
            Text("Anyone with the link can read your words. If they hold a name, do not save.")
            if (page.waiting != null && !page.busy) {
                Text("Try again before the room closes or you may lose the delete key.")
            }
            MainButton("Save for someone new", enabled = !page.busy) { move = true; page.saveFromTap() }
        }
        if (page.note.isNotEmpty()) Text(page.note, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    }
}
