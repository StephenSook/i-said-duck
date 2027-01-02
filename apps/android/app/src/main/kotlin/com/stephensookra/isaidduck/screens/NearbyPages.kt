package com.stephensookra.isaidduck.screens

import android.content.ClipData
import android.content.ClipDescription
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PersistableBundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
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
import com.stephensookra.isaidduck.room.live.LiveRound
import com.stephensookra.isaidduck.room.live.Reason
import com.stephensookra.isaidduck.room.live.ReasonRoom
import com.stephensookra.isaidduck.room.live.countNumber
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

private const val ROOM = NEARBY_ROOM
private const val NO_ARROW = "No arrow from you in this one."
private const val LATE_ARROW = "Your arrow did not reach the coach in time."

@Composable
internal fun NearbyPages(game: Game, session: NearbyModel.Session) {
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
                Lifecycle.Event.ON_STOP -> if (!session.alerts.enabled) session.active(false)
                else -> Unit
            }
        }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            session.active(false)
        }
    }
    val host = session.host
    val player = session.player
    val signed = player?.room?.roundJson
    val rounds = remember(game, session, signed) {
        val id = if (session.coach) (game.coach as? View.Writing)?.scene?.id else nearbyRound(signed)?.scene?.id
        val map = game.first.examples.firstOrNull { id != null && id in it.places } ?: game.first
        NearbyRounds(map, activity.shared(map.sceneFile), id)
    }
    if (granted) RoomAwake(host = host, player = player)
    val permissionBack = if (!granted && host != null) coachExit(host, session::close) else session::close
    when {
        !granted -> Page(ROOM, Paint.sun, null, footer = {}) {
            Text(if (session.coach) ROOM else ROOM_NOTICE)
            Text(if (Build.VERSION.SDK_INT < 31) "Allow location to find the room." else "Allow nearby devices to use Bluetooth.")
            SettingsButton()
            QuietButton("Back", onClick = permissionBack)
        }
        host != null -> key(session) { CoachScreen(rounds, host, session::coachAction, session::close, session::restart) }
        player != null -> PlayerScreen(rounds, player, session::playerAction, session::leave, session::close)
        else -> Page(ROOM, Paint.sun, null, footer = {}) {
            Text(if (session.coach) ROOM else ROOM_NOTICE)
            QuietButton("Back", onClick = session::close)
        }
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
private fun coachExit(view: DeskView, exit: () -> Unit): () -> Unit {
    var asking by rememberSaveable(view.card != null) { mutableStateOf(false) }
    val pending = view.cardsPending
    fun request() {
        if (pending || (view.card == null && (view.room?.phonesIn ?: 0) > 0)) asking = true else exit()
    }
    BackHandler { request() }
    if (asking) AlertDialog(
        onDismissRequest = { asking = false },
        title = { Text(if (pending) "Some phones do not have the last line yet." else "Leave and end the room for everyone?") },
        confirmButton = { QuietButton(if (pending) "Close anyway" else "End the room") { asking = false; exit() } },
        dismissButton = { QuietButton(if (pending) "Keep open" else "Stay") { asking = false } },
    )
    return ::request
}

@Composable
internal fun ShareSeat(code: String, label: String = "Send this code", spoken: String = label, onShare: () -> Boolean = { true }) {
    val context = LocalContext.current
    QuietButton(label, spoken = spoken) {
        if (!onShare()) return@QuietButton
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, code)
        // Keep Copy in the system chooser sensitive too.
        val sensitive = if (Build.VERSION.SDK_INT >= 33) ClipDescription.EXTRA_IS_SENSITIVE
            else "android.content.extra.IS_SENSITIVE"
        send.clipData = ClipData.newPlainText(null, code).apply {
            description.extras = PersistableBundle().apply { putBoolean(sensitive, true) }
        }
        context.startActivity(Intent.createChooser(send, null))
    }
}

@Composable
internal fun CoachScreen(
    rounds: NearbyRounds, view: DeskView, act: (CoachDesk.() -> Unit) -> Unit, exit: () -> Unit,
    restart: (() -> Unit)? = null,
) {
    val room = view.room
    val counted = rememberSaveable { mutableStateOf<String?>(null) }
    var index by rememberSaveable { mutableIntStateOf(0) }
    var writing by rememberSaveable { mutableStateOf(false) }
    var words by rememberSaveable { mutableStateOf(rounds.firstWords) }
    var previousGoals by rememberSaveable { mutableStateOf("") }
    var chosen by rememberSaveable { mutableStateOf(goalText(listOf(rounds.content.opening(rounds.first.scene.id).goal))) }
    val goals = remember(chosen) { openedGoals(chosen) }
    var finishing by rememberSaveable { mutableStateOf(false) }
    var scene by rememberSaveable { mutableStateOf(rounds.first.scene.id) }
    val signed = view.roundJson
    val round = remember(signed) { rounds.read(signed) }
    var coachGoal by rememberSaveable(round?.id) { mutableStateOf<String?>(null) }
    val record = rounds.content.scenes.first { it.scene.id == scene }
    val context = LocalContext.current.applicationContext
    var showDigits by rememberSaveable { mutableStateOf(false) }
    val requestExit = coachExit(view, exit)
    view.card?.let { card ->
        if (showDigits && room?.digits != null) {
            BackHandler { showDigits = false }
            return Page(ROOM, Paint.paleSky, null, footer = {}) {
                DigitCount(room.digits.orEmpty(), room.phonesIn)
                QuietButton("Back") { showDigits = false }
            }
        }
        LaunchedEffect(card) { saveWidgetLine(context, nearbyLine(card)) }
        return NearbyCardPage(CardCopy(card.text, rounds.habit(record), doneMeans = coachGoal), rounds.content.world, requestExit,
            digits = if (room?.digits != null) ({ showDigits = true }) else null)
    }
    var refusal by remember { mutableStateOf<Step.Refused?>(null) }
    val opening = rounds.content.opening(scene)
    fun choose(id: String) {
        val next = rounds.content.opening(id)
        scene = id
        if (next.first != opening.first) {
            words = next.words
            chosen = goalText(listOf(next.goal))
        }
        refusal = null
    }
    var noPhone by remember(view.readyPhones) { mutableStateOf(false) }
    val phase = view.phase
    if (room != null) waitingPage(phase, round?.wording)?.let { Project(it) }
    LaunchedEffect(phase) {
        if (phase == DeskPhase.DRAWING) writing = false
        if (phase == DeskPhase.SHOWN) showDigits = false
    }
    val checked = (writing || phase == DeskPhase.DRAWING || phase == DeskPhase.OPENING || phase == DeskPhase.SHOWN) &&
        phase != DeskPhase.CLOSED
    if (showDigits && checked && room != null) {
        BackHandler { showDigits = false }
        return Page(ROOM, Paint.paleSky, null, footer = {}) {
            DigitCount(room.digits.orEmpty(), room.phonesIn)
            QuietButton("Back") { showDigits = false }
        }
    }
    val missing = room?.missing.orEmpty()
    if (phase == DeskPhase.SHOWN && !writing && room != null && round != null) {
        val current = rounds.content.scenes.first { it.scene.id == round.scene.id }
        if (finishing) {
            fun back() { finishing = false }
            BackHandler(onBack = ::back)
            return NearbyLastLine(rounds, view, round, goals, act, ::back) { coachGoal = it }
        }
        val next = rounds.remaining(view.played + current.scene.id, current).firstOrNull()
        return NearbyReveal(rounds, signed, round, room.answersJson, room.seats.orEmpty(), room.refused,
            goals, null, room.phonesIn, counted, notice = { Notice(true, view.link, view.fault) }) {
            for (entry in room.reasons) {
                val reason = Json.decodeFromString<Reason>(entry.reasonJson)
                val basis = if (reason.basis == "chose-it") "I chose this" else "I took it this way"
                Text("Seat ${entry.seat}: \"${readable(reason.word)}\". $basis.", style = Type.small)
            }
            if (next == null) Text("You have played every round. Finish here.")
            else MainButton("Change the words") {
                previousGoals = chosen
                choose(next.scene.id)
                writing = true
            }
            QuietButton("Finish") {
                scene = current.scene.id
                finishing = true
            }
            QuietButton("Show the six digits") { showDigits = true }
            QuietButton("End room", onClick = requestExit)
        }
    }
    key(phase, writing) {
        Page(ROOM, Paint.paleSky, null, footer = {}) {
            Notice(true, view.link, view.fault)
            when {
                phase == DeskPhase.CLOSED -> Title("Start a new room.")
                phase == DeskPhase.JOINING -> {
                    Title("Seat ${index + 1}")
                    if (index + 1 in view.taken) {
                        Text("Seat taken.")
                    } else {
                        val code = view.codes[index]
                        SeatCode(code, "QR code for seat ${index + 1}")
                        ShareSeat(code)
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                        if (index < view.codes.lastIndex) QuietButton("Next seat") { index = (index + 1).coerceAtMost(view.codes.lastIndex) }
                        QuietButton("Back") { if (index == 0) requestExit() else index-- }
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
                    if (missing.isNotEmpty() && view.secondsLeft == 0 && restart != null) {
                        var asking by remember { mutableStateOf(false) }
                        QuietButton("Open a new room") { asking = true }
                        if (asking) AlertDialog(
                            onDismissRequest = { asking = false },
                            title = { Text("End this room and open a new one?") },
                            text = { Text("Everyone must join again.") },
                            confirmButton = { QuietButton("End the room") { asking = false; restart() } },
                            dismissButton = { QuietButton("Stay") { asking = false } },
                        )
                    }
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
                    TellMe(waiting = true)
                }
                writing -> {
                    if (phase == DeskPhase.SHOWN && round != null) {
                        fun back() {
                            scene = round.scene.id
                            words = round.wording
                            chosen = previousGoals
                            refusal = null
                            writing = false
                        }
                        BackHandler(onBack = ::back)
                        QuietButton("Back to the arrows", onClick = ::back)
                    }
                    PairChoice(rounds.content, rounds.remaining(view.played), opening, ::choose)
                    val notes = rounds.content.notes(record)
                    Card {
                        Text("Made-up round", style = Type.small)
                        MapPicture(rounds.content.world, record.scene, notes.spot, "They set up here",
                            Modifier.picture("They set up at ${rounds.content.world.nearestPlace(notes.spot.middle)}."))
                        Text(notes.text)
                        Text(notes.dates, style = Type.small)
                        if (goals == listOf(opening.goal)) Text(opening.why)
                        CoachSentence("Your sentence", words) { words = it; refusal = null }
                        Goals(goals) { chosen = goalText(it); refusal = null }
                        Fault(refusal)
                    }
                    if (room != null && room.phonesIn < 3) {
                        Text("With fewer than three players, each player opens their own arrow.")
                    }
                    if (noPhone) Text(NO_PHONE, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = Type.strong)
                    MainButton("Start the round") {
                        if (view.readyPhones == 0) {
                            refusal = null
                            noPhone = true
                            return@MainButton
                        }
                        refusal = rounds.checkWords(words, goals, room?.digits)
                        if (refusal == null) {
                            val next = rounds.make(record, words)
                            val marks = chosen
                            act {
                                if (record.scene.id !in state.played) {
                                    if (phase == DeskPhase.SHOWN) nextRound(next, marks) else startRound(next, marks)
                                }
                            }
                        }
                    }
                }
                phase == DeskPhase.SHOWN -> Text("Could not read this round.")
            }
            if (checked) QuietButton("Show the six digits") { showDigits = true }
            if (phase != DeskPhase.JOINING) QuietButton(if (phase == DeskPhase.CLOSED) "Back" else "End room", onClick = requestExit)
        }
    }
}

@Composable
private fun NearbyLastLine(
    rounds: NearbyRounds, view: DeskView, round: LiveRound, goals: List<Goal>,
    act: (CoachDesk.() -> Unit) -> Unit, back: () -> Unit, keepGoal: (String?) -> Unit,
) {
    val room = requireNotNull(view.room)
    val seats = room.seats.orEmpty()
    val moves = remember(room.answersJson, seats, round.id) { openedMoves(round.id, room.answersJson, seats) }
    val shown = remember(view.roundJson, goals, moves) { rounds.verdict(view.roundJson, round, goals, moves) }
    var draft by rememberSaveable(round.id, moves) { mutableStateOf<String?>(null) }
    var refusal by remember(shown) { mutableStateOf<Step.Refused?>(null) }
    val line = draft?.let { Json.decodeFromString<LastLine>(it) } ?: shown?.suggestedLine ?: LastLine()
    val empty = when {
        moves.isNotEmpty() -> Sentences.LEFT_OPEN
        seats.any { it != SeatState.NO_ANSWER } -> "No arrows opened."
        else -> "Nobody answered."
    }
    LastLineForm(shown, line, refusal, seats = moves.map { it.seat }, emptyTitle = empty, back = back,
        put = { draft = Json.encodeToString(it); refusal = null }) { plan ->
        refusal = if (shown == null && !plan.leftOpen) leaveOpenFault else shown?.finishFault(plan, nearby = true)
        if (refusal != null) return@LastLineForm false
        val refused = Seat.all.filter { seats.getOrNull(it.number - 1) == SeatState.REFUSED }.toSet()
        val decision = shown?.card(plan)
        val personal = decision?.personalLines(rounds.content.world, refused)
        val card = NearbyCard(decision?.text ?: LastLine(leftOpen = true).text, Seat.all.map { seat ->
            val index = seat.number - 1
            val own = when {
                personal != null -> personal[index]
                seat in refused -> "Your arrow was refused."
                moves.any { it.seat == seat } -> ""
                else -> NO_ARROW
            }
            // Only these words change. The job in the plan stays.
            if (seats.getOrNull(index) == SeatState.LOCKED_NOT_OPENED) own.replace(NO_ARROW, LATE_ARROW) else own
        })
        if (!card.safeToShare(round.id, room.digits, view.codes)) {
            refusal = Step.Refused("phase", "Keep the room code off the card.", "Take it out of your sentence.")
            return@LastLineForm false
        }
        val done = if (decision != null) {
            decision.shown?.doneMeans(decision.line)
        } else {
            rounds.cardGoal(view.roundJson, round, goals, room.answersJson, seats, card)
        }
        act {
            if (state.roundJson == view.roundJson && state.room?.answersJson == room.answersJson) {
                finish(card)
                if (state.card === card) keepGoal(done)
            }
        }
        true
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
    val counted = rememberSaveable { mutableStateOf<String?>(null) }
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
            val saved = savedSketch(room.drawingJson, view.tool?.takeIf { it.round == round.id })
            Game(content).apply {
                if (saved.fits(content, round.scene.dot(seat))) desk = Desk(sketch = saved)
                else notices.show(DRAWING_LOST)
                onLift = { sketch ->
                    val dot = round.scene.dot(seat)
                    val draft = sketch.draft(dot, round.page().notes, content.constants)
                    val drawing = if (draft.path.isEmpty()) draft.copy(path = listOf(dot)) else draft
                    act { if (state.room?.roundJson == signed) draw(draftText(drawing), ToolSetting(round.id, sketch.useAt)) }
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
                OneWord(round, ReasonRoom.Nearby) { submit(it) }
                QuietButton("Lock without a reason", colour = Paint.ink) { submit(null) }
                QuietButton("Back to my arrow", colour = Paint.ink) { pending = null }
            }
        }
        return key(round.id, seat) {
            val places by produceState<List<Place>?>(null, round.scene) {
                value = content.places[round.scene.id]?.takeIf { all -> all.all { it.routeFrom[seat]?.firstOrNull() == round.scene.dot(seat) } }
                    ?: withContext(Dispatchers.Default) { content.world.walks(round.scene, seat) }
            }
            Draw(pad, seat, View.Drawing(round.page(), null), 0, places, notice = {
                notice()
                Text("Made-up round", style = Type.small)
                SaveNotice(pad.notices)
            }) { draft ->
                pending = draftText(draft)
            }
        }
    }
    if (!view.stopped && (view.digitsConfirmed || view.card != null) && room?.digits != null && round != null && room.seats != null && view.shown) {
        val result = room.goals
        val goals = if (result is CoachGoals.Opened) openedGoals(result.goalsJson) else emptyList()
        view.card?.let { card ->
            // A late opening can change the seat list after the coach made this card.
            val personal = card.personal[seat.number - 1]
            val mine = if (room.locked) personal.replace(NO_ARROW, LATE_ARROW) else personal
            val record = rounds.content.scenes.find { it.scene.id == round.scene.id }
            if (record != null) {
                val done = remember(card, signed, goals, room.answersJson, room.seats) {
                    rounds.cardGoal(signed, round, goals, room.answersJson, room.seats.orEmpty(), card)
                }
                val copy = CardCopy(card.text, rounds.habit(record), doneMeans = done)
                return NearbyCardPage(copy, rounds.content.world, { leaving = true }, mine, fault = view.fault)
            }
            return Page(ROOM, Paint.night, null, footer = {}) {
                JobCard(null) {
                    view.fault?.let { Text(it, style = Type.strong) }
                    Text(mine, style = Type.quote)
                    Text(card.text)
                    Text(Sentences.MADE_UP, style = Type.small)
                    QuietButton("Leave it") { leaving = true }
                }
            }
        }
        return NearbyReveal(rounds, signed, round, room.answersJson, room.seats.orEmpty(), room.refused,
            goals, seat, room.phonesIn ?: 0, counted, notice = {
                notice()
                when (room.own) {
                    OwnArrow.NOT_PASSED_ON -> Text("Your arrow went out but the coach did not show it.")
                    OwnArrow.CHANGED -> Text("The arrow shown for your seat changed.")
                    OwnArrow.FINE -> Unit
                }
                when (result) {
                    is CoachGoals.Opened -> Unit
                    CoachGoals.Changed -> Text("The coach's answers changed.")
                    CoachGoals.NotOpened -> Text("The coach's answers have not opened.")
                }
            })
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
                else -> {
                    val missing = room.missing
                    TellMe(waiting = missing == null) {
                        if (missing != null) Text("Fewer than three phones signed.", it)
                    }
                    if (missing != null) {
                        var ask by remember { mutableStateOf(false) }
                        val label = if (room.locked) "Open mine now" else "Show the arrows"
                        if ((room.phonesIn ?: 0) >= 3 && missing.isNotEmpty()) Text("Missing seats: ${missing.joinToString()}.")
                        MainButton(label) { ask = true }
                        if (ask) AlertDialog(
                            onDismissRequest = { ask = false },
                            title = { Text(if (room.locked) "Open your arrow before three phones sign?" else "Show arrows before three phones sign?") },
                            confirmButton = {
                                QuietButton(if (room.locked) "Open my arrow" else "Show now") {
                                    ask = false
                                    act { if (state.room?.roundJson == signed && state.room?.missing == missing) openAnyway() }
                                }
                            },
                            dismissButton = { QuietButton("Wait") { ask = false } },
                        )
                    } else {
                        Title(if (room.locked) "Locked in" else "Round closed")
                        Text("\"${readable(round.wording)}\"", style = Type.quote)
                        Text("Waiting for the others.")
                        val draft = savedSketch(room.drawingJson).draft(round.scene.dot(seat))
                        if (room.locked && draft.path.isNotEmpty()) MapPicture(rounds.content.world, round.scene, round.notes.spot, "They set up here",
                            Modifier.picture("Your own arrow. They set up at ${rounds.content.world.nearestPlace(round.notes.spot.middle)}."), me = seat,
                            arrows = listOf(MapArrow(seat, draft.path, draft.stamp, hold = draft.hold)))
                    }
                }
            }
        }
    }
}

@Composable
private fun NearbyReveal(
    rounds: NearbyRounds, signed: String?, round: LiveRound, answers: String, seats: List<SeatState>,
    refused: List<RefusedArrow>, goals: List<Goal>, me: Seat?, phones: Int, counted: MutableState<String?>,
    notice: @Composable () -> Unit, actions: @Composable () -> Unit = {},
) {
    val moves = remember(answers, seats, round.id) { openedMoves(round.id, answers, seats) }
    val activity = LocalActivity.current as ComponentActivity
    if (counted.value != round.id && countTogether(phones, seats, moves) && motionEnabled(activity)) {
        return CountIn(round.id, me == null) { counted.value = round.id }
    }
    SideEffect { counted.value = round.id }
    val shown = remember(signed, goals, moves) { rounds.verdict(signed, round, goals, moves) }
    val table = remember(shown) { shown?.let { Table(rounds.content, it) } }
    val facts = remember(shown, seats) {
        val states = seats.mapIndexed { i, state -> Seat(i + 1) to state.name.lowercase().replace('_', '-') }.toMap()
        shown?.details?.copy(states = states)
    }
    val lines = seats.mapIndexed { i, status ->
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
        Seat(i + 1) to "Seat ${i + 1}: $line"
    }.toMap()
    val position = rememberSaveable(round.id, answers) { mutableDoubleStateOf(table?.end ?: 0.0) }
    val pen = remember(round.id, me) { if (me == null) Circles() else null }
    val paths = moves.map { MapArrow(it.seat, it.path, it.stamp, hold = it.hold) }
    if (pen != null) {
        if (facts != null && table != null) {
            Project(openPage(round.wording, round.scene, facts, table, position), pen, position, table.end)
        } else {
            val count = when {
                moves.isNotEmpty() -> "${moves.size} opened"
                seats.any { it != SeatState.NO_ANSWER } -> "No arrows opened"
                else -> "Nobody answered"
            }
            Project(BigPage.Open(round.wording, count, rounds.content.world, round.scene, round.notes.spot,
                paths, emptyList(), "They set up here"), pen)
        }
    }
    var tableOpen by rememberSaveable(round.id) { mutableStateOf(false) }
    if (tableOpen && table != null) {
        BackHandler { tableOpen = false }
        return TableScreen(table, solo = false, emptySeats = lines, notice = notice) { tableOpen = false }
    }
    Page(ROOM, if (me == null) Paint.paleSky else Paint.sun, null, footer = {}) {
        notice()
        when {
            facts != null -> ResultHeading(facts)
            moves.isNotEmpty() -> Title("The arrows")
            seats.any { it != SeatState.NO_ANSWER } -> Title("No arrows opened")
            else -> Title("Nobody answered")
        }
        Card {
            Text("\"${readable(round.wording)}\"", style = Type.quote)
            if (facts != null && table != null) {
                key(answers) { Replay(table, round.id, round.scene, facts, me, null, position, pen) }
                QuietButton(TableWords.OPEN) { tableOpen = true }
                Results(facts, alone = false, me = me)
            } else {
                MapPicture(rounds.content.world, round.scene, round.notes.spot, "They set up here",
                    Modifier.coachPen(pen).picture("Arrows and leave times"), me = me, arrows = paths,
                    missing = Seat.all.toSet() - moves.map { it.seat }.toSet())
                pen?.ClearButton()
            }
            for (line in lines.values) Text(line, style = Type.small)
        }
        actions()
    }
}

@Composable
internal fun CountIn(id: String, coach: Boolean, done: () -> Unit) {
    var number by remember(id) { mutableIntStateOf(3) }
    LaunchedEffect(id) {
        val start = withFrameMillis { it }
        while (number > 0) number = withFrameMillis { countNumber(it - start) }
        done()
    }
    Box(
        Modifier.fillMaxSize().background(Paint.paleSky).clickable(onClickLabel = "Show arrows", onClick = done)
            .semantics { contentDescription = PICK_UP; liveRegion = LiveRegionMode.Polite }
            .windowInsetsPadding(WindowInsets.safeDrawing).padding(16.dp),
        contentAlignment = Alignment.Center,
    ) {
        CountPrompt(number, if (coach) ROOM else ROOM_NOTICE)
    }
}

private const val PICK_UP = "Pick up your phones"

@Composable
internal fun CountPrompt(number: Int, nearbyNotice: String? = null) {
    Column(Modifier.fillMaxWidth().clearAndSetSemantics {
        if (nearbyNotice == null) {
            contentDescription = "$PICK_UP. 3, 2, 1."
            liveRegion = LiveRegionMode.Polite
        }
    }, horizontalAlignment = Alignment.CenterHorizontally) {
        if (nearbyNotice != null) Text(nearbyNotice, style = Type.small)
        Text(PICK_UP, style = Type.quote)
        Text(number.toString(), style = Type.title.copy(fontSize = 80.sp))
    }
}
