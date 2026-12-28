package com.stephensookra.isaidduck.screens

import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.stephensookra.isaidduck.*
import com.stephensookra.isaidduck.core.CoachGoals
import com.stephensookra.isaidduck.core.OwnArrow
import com.stephensookra.isaidduck.core.RefusedArrow
import com.stephensookra.isaidduck.core.SeatState
import com.stephensookra.isaidduck.nearby.*
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.LiveAnswer
import com.stephensookra.isaidduck.room.live.LiveRound
import com.stephensookra.isaidduck.room.live.Reason
import kotlinx.serialization.json.Json

private const val ROOM = "Room with no internet"

@Composable
internal fun NearbyPages(content: Content, session: NearbyModel.Session) {
    val activity = LocalActivity.current as ComponentActivity
    BackHandler { if (!session.leaving) session.close() }
    if (session.leaving) return Page(ROOM, Paint.sun, null, footer = {}) { Text(if (session.coach) ROOM else ROOM_NOTICE) }
    if (session.discarding) {
        val target = session.target
        if (target != null) return LeavePage(target.seat, session.player?.fault, session::leave, session::close)
        return Page(ROOM, Paint.sun, null, footer = {}) {
            Text(ROOM_NOTICE)
            if (session.readFailed) Text("Could not read the saved room. Reopen the app.")
            QuietButton("Back", onClick = session::close)
        }
    }
    val permissions = remember(session) { nearbyPermissions(session.coach) }
    fun allowed() = permissions.all { activity.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
    var granted by remember { mutableStateOf(allowed()) }
    var asked by rememberSaveable { mutableStateOf(false) }
    val request = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        granted = allowed()
    }
    LaunchedEffect(session) {
        if (!granted && !asked) {
            asked = true
            request.launch(permissions.toTypedArray())
        }
    }
    DisposableEffect(activity, session, granted) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> if (granted && allowed()) session.active(true)
                Lifecycle.Event.ON_RESUME -> granted = allowed()
                Lifecycle.Event.ON_STOP -> session.active(false)
                else -> Unit
            }
        }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            session.active(false)
        }
    }
    val rounds = remember(content) { NearbyRounds(content, activity.shared("scenes.json")) }
    val host = session.host
    val player = session.player
    when {
        !granted -> Page(ROOM, Paint.sun, null, footer = {}) {
            Text(if (session.coach) ROOM else ROOM_NOTICE)
            Text(if (Build.VERSION.SDK_INT < 31) "Allow location to find the room." else "Allow nearby devices to use Bluetooth.")
            SettingsButton()
            QuietButton("Back", onClick = session::close)
        }
        host != null -> CoachScreen(rounds, host, session::coachAction, session::close)
        player != null -> PlayerScreen(rounds, player, session::playerAction, session::leave, session::close)
        else -> Page(ROOM, Paint.sun, null, footer = {}) { Text(if (session.coach) ROOM else ROOM_NOTICE) }
    }
}

@Composable
private fun LeavePage(seat: Int?, fault: String?, leave: () -> Unit, keep: () -> Unit) {
    BackHandler(onBack = keep)
    Page(ROOM, Paint.sun, null, footer = {}) {
        Text(ROOM_NOTICE, style = Type.small)
        Title(if (seat == null) "Leave the damaged room saved on this phone?" else "Leave the room you saved as seat $seat?")
        if (fault != null) Text(fault)
        MainButton("Leave that room", onClick = leave)
        QuietButton("Keep it", colour = Paint.ink, onClick = keep)
    }
}

@Composable
private fun SettingsButton() {
    val context = LocalContext.current
    QuietButton("Open settings", colour = Paint.ink) {
        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()))
    }
}

@Composable
private fun Notice(coach: Boolean, link: LinkState, fault: String?) {
    Text(if (coach) ROOM else ROOM_NOTICE, style = Type.small)
    val line = fault ?: when (link) {
        LinkState.CONNECTING -> if (coach) "Starting Bluetooth." else "Looking for the coach."
        LinkState.RETRYING -> "Connection lost. Trying again."
        LinkState.PAUSED -> "Unlock this phone. Trying again."
        else -> null
    }
    if (line != null) {
        Text(line, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = Type.strong)
        if (line.startsWith("Allow ")) SettingsButton()
    }
}

private fun count(n: Int) = if (n == 1) "1 phone is in." else "$n phones are in."

@Composable
private fun DigitCount(digits: String, phones: Int) {
    Text(count(phones), style = Type.strong)
    FlowRow(Modifier.fillMaxWidth().clearAndSetSemantics {
        contentDescription = digits.toList().joinToString(" ")
        heading()
    }, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        for (group in digits.chunked(3)) Text(group, style = Type.title.copy(fontSize = 62.sp))
    }
}

@Composable
private fun Digits(digits: String, phones: Int, coach: Boolean, yes: () -> Unit, no: () -> Unit) {
    DigitCount(digits, phones)
    if (coach) Text("Read these out loud. Each player checks them.")
    MainButton(if (coach) "They all match" else "They match", onClick = yes)
    QuietButton("They do not match", colour = Paint.ink, onClick = no)
}

private fun seatNames(seats: List<Int>): String = if (seats.size == 1) "seat ${seats.first()}"
    else "seats ${seats.dropLast(1).joinToString()} and ${seats.last()}"

@Composable
internal fun CoachScreen(
    rounds: NearbyRounds, view: DeskView, act: (CoachDesk.() -> Unit) -> Unit, exit: () -> Unit,
) {
    val room = view.room
    var index by rememberSaveable { mutableIntStateOf(0) }
    var writing by rememberSaveable { mutableStateOf(false) }
    var words by rememberSaveable { mutableStateOf(rounds.firstWords) }
    var chosen by rememberSaveable { mutableStateOf(goalText(listOf(Goal.OneClears))) }
    val goals = remember(chosen) { openedGoals(chosen) }
    var last by rememberSaveable { mutableStateOf<String?>(null) }
    var scene by rememberSaveable { mutableStateOf(rounds.first.scene.id) }
    val record = rounds.content.scenes.first { it.scene.id == scene }
    var refusal by remember { mutableStateOf<Step.Refused?>(null) }
    var noPhone by remember(view.lines) { mutableStateOf(false) }
    var showDigits by rememberSaveable { mutableStateOf(false) }
    val phase = view.phase
    LaunchedEffect(phase) { if (phase == DeskPhase.DRAWING) writing = false }
    val checked = (writing || phase == DeskPhase.DRAWING || phase == DeskPhase.OPENING || phase == DeskPhase.SHOWN) &&
        phase != DeskPhase.CLOSED && last == null
    if (showDigits && checked && room != null) {
        BackHandler { showDigits = false }
        return Page(ROOM, Paint.paleSky, null, footer = {}) {
            DigitCount(room.digits.orEmpty(), room.phonesIn)
            QuietButton("Back") { showDigits = false }
        }
    }
    val missing = room?.missing.orEmpty()
    key(phase, writing, last) {
        Page(ROOM, Paint.paleSky, null, footer = {}) {
            Notice(true, view.link, view.fault)
            when {
                last != null -> JobCard(null) {
                    Title("Read this out loud.")
                    Text(last.orEmpty(), style = Type.quote)
                }
                phase == DeskPhase.CLOSED -> Title("Start a new room.")
                phase == DeskPhase.JOINING -> {
                    Title("Seat ${index + 1}")
                    SeatCode(view.codes[index], index + 1)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                        if (index < view.codes.lastIndex) QuietButton("Next seat") { index = (index + 1).coerceAtMost(view.codes.lastIndex) }
                        QuietButton("Back") { if (index == 0) exit() else index-- }
                    }
                    val phones = room?.phonesIn ?: 0
                    Text(count(phones), Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    if (missing.isNotEmpty()) {
                        val who = seatNames(missing).replaceFirstChar { it.uppercase() }
                        val device = if (missing.size == 1) "phone" else "phones"
                        Text("$who left. Their $device can come back until everyone is in.", style = Type.small)
                    }
                    MainButton("Everyone is in", enabled = phones > 0) { act { closeJoining() } }
                }
                phase == DeskPhase.KEYS -> {
                    Text(if (missing.isEmpty()) "Waiting for the phones." else "Waiting for ${seatNames(missing)}.")
                }
                phase == DeskPhase.DIGITS && !writing -> {
                    if (room != null) Digits(room.digits.orEmpty(), room.phonesIn, true, { writing = true }, { act { close() } })
                }
                phase == DeskPhase.DRAWING || phase == DeskPhase.OPENING -> {
                    if (room != null) Title("${room.lockedCount} of ${room.phonesIn} locked")
                    if (view.secondsLeft > 0) Text("${view.secondsLeft} seconds left")
                    if (phase == DeskPhase.DRAWING) {
                        MainButton("Close the round", enabled = view.secondsLeft == 0) { act { closeRound() } }
                    } else if (view.secondsLeft == 0) {
                        MainButton("Go on without them") { act { goOn() } }
                    } else Text("Waiting for arrows.")
                }
                writing -> {
                    val notes = rounds.content.notes(record)
                    Card {
                        Text("Made-up round", style = Type.small)
                        MapPicture(rounds.content.world, record.scene, notes.spot, "They set up here",
                            Modifier.picture("They set up at ${rounds.content.world.nearestPlace(notes.spot.middle)}."))
                        Text(notes.text)
                        Text(notes.dates, style = Type.small)
                        SentenceField("Your sentence", words) { words = it; refusal = null }
                        Goals(goals) { chosen = goalText(it); refusal = null }
                        Fault(refusal)
                    }
                    if (noPhone) Text(NO_PHONE, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = Type.strong)
                    MainButton("Start the round") {
                        if (view.lines == 0) {
                            refusal = null
                            noPhone = true
                            return@MainButton
                        }
                        refusal = rounds.checkWords(words, goals)
                        if (refusal == null) {
                            val next = rounds.make(record, words)
                            val marks = chosen
                            act { if (phase == DeskPhase.SHOWN) nextRound(next, marks) else startRound(next, marks) }
                        }
                    }
                }
                phase == DeskPhase.SHOWN && room != null -> {
                    val signed = view.roundJson
                    val round = remember(signed) { rounds.read(signed) }
                    if (round != null) {
                        Arrows(rounds, signed, round, room.answersJson, room.seats.orEmpty(), room.refused, goals, null)
                        for (entry in room.reasons) {
                            val reason = Json.decodeFromString<Reason>(entry.reasonJson)
                            val basis = if (reason.basis == "chose-it") "I chose this" else "I took it this way"
                            Text("Seat ${entry.seat}: \"${readable(reason.word)}\". $basis.", style = Type.small)
                        }
                    } else Text("Could not read this round.")
                    MainButton("Change the words") {
                        scene = record.similarId
                        writing = true
                    }
                    QuietButton("Finish") {
                        last = round?.wording ?: words.trim()
                        act { close() }
                    }
                }
            }
            if (checked) QuietButton("Show the six digits") { showDigits = true }
            if (phase != DeskPhase.JOINING) QuietButton(if (last != null || phase == DeskPhase.CLOSED) "Back" else "End room", onClick = exit)
        }
    }
}

@Composable
internal fun PlayerScreen(
    rounds: NearbyRounds, view: PlayerView, act: (PlayerRoom.() -> Unit) -> Unit, leave: () -> Unit,
    back: () -> Unit = {},
) {
    val seat = view.seat?.let(::Seat)
    if (seat == null || view.savedConflict) return Page(ROOM, Paint.sun, null, footer = {}) {
        Notice(false, view.link, view.fault)
        if (view.savedConflict) MainButton("Open your saved room") { act { comeBack() } }
        QuietButton("Back", colour = Paint.ink, onClick = back)
    }
    var leaving by remember { mutableStateOf(false) }
    if (leaving) return LeavePage(seat.number, view.fault, leave) { leaving = false }
    val room = view.room
    val signed = room?.roundJson
    val round = remember(signed) { rounds.read(signed) }
    val notice: @Composable () -> Unit = {
        Notice(false, view.link, view.fault)
        room?.warnings?.forEach { if (it.text != view.fault) Text(it.text, style = Type.strong) }
        if (room?.twoLists == true) Text("The coach sent two lists for this round.")
        QuietButton("Leave it", colour = Paint.ink) { leaving = true }
    }
    if (!view.stopped && view.digitsConfirmed && round != null && room != null &&
        !room.locked && !view.closed && room.seats == null && room.missing == null
    ) {
        val content = rounds.content
        val pad = remember(round.id, seat) {
            val saved = savedSketch(room.drawingJson)
            Game(content).apply {
                if (saved.fits(content, round.scene.dot(seat))) desk = Desk(sketch = saved)
                else notices.show(DRAWING_LOST)
                onLift = { sketch ->
                    val dot = round.scene.dot(seat)
                    val draft = sketch.draft(dot)
                    val drawing = if (draft.path.isEmpty()) draft.copy(path = listOf(dot)) else draft
                    act { if (state.room?.roundJson == signed) draw(draftText(drawing)) }
                }
            }
        }
        var pending by rememberSaveable(round.id) { mutableStateOf<String?>(null) }
        val arrow = pending
        if (arrow != null) {
            fun submit(reason: Reason?) {
                act { if (state.room?.roundJson == signed) lock(arrow, reason?.let { Json.encodeToString(it) }) }
            }
            BackHandler { pending = null }
            return Page(ROOM, Paint.sun, null, footer = {}) {
                notice()
                Title("One question, then it locks")
                Text("\"${readable(round.wording)}\"", style = Type.quote)
                OneWord(round) { submit(it) }
                QuietButton("Lock without a reason", colour = Paint.ink) { submit(null) }
                QuietButton("Back to my arrow", colour = Paint.ink) { pending = null }
            }
        }
        val places = remember(round.scene, seat) {
            content.places[round.scene.id]?.takeIf { all -> all.all { it.routeFrom[seat]?.firstOrNull() == round.scene.dot(seat) } }
                ?: content.world.walks(round.scene, seat)
        }
        return key(round.id) {
            Draw(pad, seat, View.Drawing(round.page(), null), 0, places, notice = {
                notice()
                Text("Made-up round", style = Type.small)
                SaveNotice(pad.notices)
            }) { draft ->
                pending = draftText(draft)
            }
        }
    }
    key(round?.id, view.digitsConfirmed, room?.locked, room?.seats != null, view.shown) {
        Page(ROOM, Paint.sun, null, footer = {}) {
            notice()
            when {
                view.stopped || room == null -> Unit
                room.digits == null -> {
                    Text("Waiting for the coach.")
                    if (view.unsure) {
                        Text("Is your seat counted on the coach's screen? If not, look again.",
                            Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                        QuietButton("Look again", colour = Paint.ink) { act { lookAgain() } }
                    }
                }
                !view.digitsConfirmed -> Digits(room.digits.orEmpty(), room.phonesIn ?: 0, false, { act { sameDigits() } }, { leaving = true })
                round == null -> Text(if (signed == null) "Waiting for the coach's words." else "Could not read this round.")
                room.seats != null && view.shown -> {
                    when (room.own) {
                        OwnArrow.NOT_PASSED_ON -> Text("Your arrow went out but the coach did not show it.")
                        OwnArrow.CHANGED -> Text("The arrow shown for your seat changed.")
                        OwnArrow.FINE -> Unit
                    }
                    val goals = when (val result = room.goals) {
                        is CoachGoals.Opened -> openedGoals(result.goalsJson)
                        CoachGoals.Changed -> { Text("The coach's answers changed."); emptyList() }
                        CoachGoals.NotOpened -> { Text("The coach's answers have not opened."); emptyList() }
                    }
                    Arrows(rounds, signed, round, room.answersJson, room.seats.orEmpty(), room.refused, goals, seat)
                }
                else -> {
                    val missing = room.missing
                    if (missing != null) {
                        var ask by remember { mutableStateOf(false) }
                        val label = if (room.locked) "Open mine now" else "Show the arrows"
                        Text("Fewer than three phones signed.")
                        if (missing.isNotEmpty()) Text("Missing seats: ${missing.joinToString()}.")
                        QuietButton(label) { ask = true }
                        if (ask) AlertDialog(
                            onDismissRequest = { ask = false },
                            title = { Text(if (room.locked) "Open your arrow before three phones sign?" else "Show arrows before three phones sign?") },
                            confirmButton = {
                                QuietButton(label) {
                                    ask = false
                                    act { if (state.room?.roundJson == signed && state.room?.missing == missing) openAnyway() }
                                }
                            },
                            dismissButton = { QuietButton("Wait") { ask = false } },
                        )
                    }
                    if (room.locked || missing == null) {
                        Title(if (room.locked) "Locked in" else "Round closed")
                        Text("\"${readable(round.wording)}\"", style = Type.quote)
                        Text("Waiting for the others.")
                        val draft = savedSketch(room.drawingJson).draft(round.scene.dot(seat))
                        if (room.locked && draft.path.isNotEmpty()) MapPicture(rounds.content.world, round.scene, round.notes.spot, "They set up here",
                            Modifier.picture("Your own arrow"), me = seat,
                            arrows = listOf(MapArrow(seat, draft.path, draft.stamp, hold = draft.hold)))
                    }
                }
            }
        }
    }
}

@Composable
private fun Arrows(
    rounds: NearbyRounds, signed: String?, round: LiveRound, answers: String, seats: List<SeatState>,
    refused: List<RefusedArrow>, goals: List<Goal>, me: Seat?,
) {
    val moves = remember(answers, round.id) {
        nearbyJson.decodeFromString<List<LiveAnswer>>(answers).filter { it.roundId == round.id }.sortedBy { it.seat.number }
    }
    val facts = remember(signed, goals, moves, seats) {
        val states = seats.mapIndexed { i, state -> Seat(i + 1) to state.name.lowercase().replace('_', '-') }.toMap()
        rounds.verdict(signed, round, goals, moves)?.copy(states = states)
    }
    if (facts != null) ResultHeading(facts) else Title(if (moves.isEmpty()) "No arrows yet" else "The arrows")
    Card {
        Text("\"${readable(round.wording)}\"", style = Type.quote)
        if (facts != null) {
            ShownMap(rounds.content.world, round.scene, round.notes.spot, facts, me = me)
            Results(facts, alone = false, me = me)
        } else {
            val paths = moves.map { MapArrow(it.seat, it.path, it.stamp, hold = it.hold) }
            MapPicture(rounds.content.world, round.scene, round.notes.spot, "They set up here",
                Modifier.picture("Arrows and leave times"), me = me, arrows = paths,
                missing = Seat.all.toSet() - moves.map { it.seat }.toSet())
        }
        for ((i, status) in seats.withIndex()) {
            val move = moves.firstOrNull { it.seat.number == i + 1 }
            val line = when (status) {
                SeatState.NO_ANSWER -> "did not lock"
                SeatState.LOCKED_NOT_OPENED -> "locked but not opened"
                SeatState.DID_NOT_MATCH -> "answer did not match"
                SeatState.REFUSED -> "arrow refused. " + refused.firstOrNull { it.seat == i + 1 }?.why.orEmpty()
                SeatState.OPENED_LATE, SeatState.ANSWERED -> {
                    val late = if (status == SeatState.OPENED_LATE) "opened late. " else ""
                    late + when {
                        move == null -> "No arrow"
                        move.hold -> "Stays put"
                        else -> "Leaves at ${move.leaveAt.whole} s. Ends ${rounds.content.world.location(move.path.last())}"
                    }
                }
            }
            Text("Seat ${i + 1}: $line", style = Type.small)
        }
    }
}
