package com.stephensookra.isaidduck.screens

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.LocalSaveableStateRegistry
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import com.stephensookra.isaidduck.*
import com.stephensookra.isaidduck.nearby.BadCode
import com.stephensookra.isaidduck.nearby.readCode
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Floor
import com.stephensookra.isaidduck.room.Place
import com.stephensookra.isaidduck.room.RevealDetails
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.Table
import com.stephensookra.isaidduck.room.TableWords
import com.stephensookra.isaidduck.room.View.Drawing
import com.stephensookra.isaidduck.room.jobChange
import com.stephensookra.isaidduck.room.middle
import com.stephensookra.isaidduck.room.nearestPlace
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.room.readable

@Composable
internal fun LivePages(content: Content, nearby: (String) -> Unit = {}, back: () -> Unit) {
    val activity = LocalActivity.current as ComponentActivity
    val room = remember(activity) { ViewModelProvider(activity)[LiveRoom::class.java] }
    val store = room.store(activity)
    val session = room.session
    fun leave() {
        room.leave()
        back()
    }
    if (session == null) {
        BackHandler { leave() }
        return Join(room, content, store, nearby, ::leave)
    }
    val state = session.state
    RoomAwake(live = state.status.takeIf { state.fault == null })
    val drawing = state.view as? View.Drawing
    val started by remember(session) {
        derivedStateOf { session.pad.desk.sketch.let { it.stroke != null || it.hold } }
    }
    val unfinished = drawing != null && drawing.mine == null && state.pending == null && started
    var asking by rememberSaveable(drawing?.round?.id, unfinished) { mutableStateOf(false) }
    fun requestBack() {
        if (unfinished) asking = true else leave()
    }
    BackHandler { requestBack() }
    if (asking && unfinished && room.incoming == null && room.invalid == null) {
        AlertDialog(
            onDismissRequest = { asking = false },
            title = { Text("Leave the room?", style = Type.quote) },
            text = {
                val message = when {
                    session.temporary -> "You will lose this drawing."
                    session.saveFailed -> SAVE_FAILED
                    else -> "Use your link to come back to this room."
                }
                Text(message, style = Type.body)
            },
            confirmButton = { QuietButton("Leave", onClick = ::leave) },
            dismissButton = { QuietButton("Stay") { asking = false } },
        )
    }
    Column(Modifier.fillMaxSize().background(Paint.sun).windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
        SaveNotice(session.notices)
        WithAlerts(session.alerts) { LiveView(session, ::requestBack) }
    }
}

@Composable
internal fun LiveBar(state: SeatState, back: () -> Unit) {
    val status = when (state.status) {
        Status.Joining -> "Joining"
        Status.Online -> if (state.pending != null || state.sending) "Sending" else "Connected"
        Status.Retrying -> if (state.held) "Offline. Will send when back." else "Reconnecting"
        Status.Closed -> "Room closed"
        Status.Elsewhere -> "This seat is open elsewhere."
        Status.Failed -> if (state.seat == null) "Could not join" else "Disconnected"
        Status.Finished -> "Finished"
    }
    val seat = state.seat?.let { "Seat ${it.number}" }
    val announce = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
    val large = bigText()
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (large) Text(listOfNotNull("Live room", seat).joinToString(" / "), Modifier.weight(1f), style = Type.strong)
            else Text(listOfNotNull("Live room", status, seat).joinToString(" / "), announce.weight(1f), style = Type.strong)
            QuietButton("Back", colour = Paint.ink, onClick = back)
        }
        if (large) Text(status, announce.fillMaxWidth(), style = Type.strong)
    }
}

internal val inviteMask = VisualTransformation { text ->
    if (text.isEmpty()) TransformedText(text, OffsetMapping.Identity)
    else {
        val shown = AnnotatedString("Code pasted")
        TransformedText(shown, object : OffsetMapping {
            override fun originalToTransformed(offset: Int) = (offset.toLong() * shown.length / text.length).toInt()
            override fun transformedToOriginal(offset: Int) = (offset.toLong() * text.length / shown.length).toInt()
        })
    }
}

@Composable
private fun Join(room: LiveRoom, content: Content, store: SeatStore, nearby: (String) -> Unit, back: () -> Unit) {
    val activity = LocalActivity.current as ComponentActivity
    val closed = !BuildConfig.DEBUG && BuildConfig.ROOM_SITE.isEmpty()
    var instructions by remember(store) { mutableStateOf(store.instructions()) }
    val saved = remember(store) { if (closed) null else store.read()?.link }
    var fault by remember { mutableStateOf<String?>(null) }
    fun connect(link: String, allowed: Boolean) {
        val ticket = invite(link, BuildConfig.ROOM_SITE, BuildConfig.DEBUG) ?: return
        if (allowed) room.connect(content, store, LiveRoom.Incoming(ticket.playerLink, ticket))
        else fault = "Allow local network access to join."
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { connect(room.link, it) }
    fun join(link: String) {
        if (link.startsWith("isaidduck-nearby:")) {
            room.link = ""
            try {
                if (readCode(link).isBlank()) throw BadCode()
                nearby(link)
            } catch (bad: BadCode) {
                fault = bad.message
            }
            return
        }
        if (closed && !isPracticeCode(link)) {
            fault = "Live rooms are not open yet."
            return
        }
        val ticket = invite(link, BuildConfig.ROOM_SITE, BuildConfig.DEBUG)
        if (ticket == null) {
            fault = linkError(link, BuildConfig.ROOM_SITE)
            return
        }
        room.link = ticket.playerLink
        if (ticket.local && Build.VERSION.SDK_INT >= 37 &&
            activity.checkSelfPermission(Manifest.permission.ACCESS_LOCAL_NETWORK) != PackageManager.PERMISSION_GRANTED
        ) permission.launch(Manifest.permission.ACCESS_LOCAL_NETWORK)
        else connect(room.link, true)
    }
    Page("Join a room", Paint.sun, null, footer = {
        MainButton("Join") { join(room.link.trim()) }
    }) {
        Title("Join a room")
        Text(if (closed) "Room with no internet" else "Live room or room with no internet")
        SaveNotice(store.notices)
        if (saved != null) QuietButton("Return to room", colour = Paint.ink) { join(saved) }
        ScanCode {
            val scanned = it.trim()
            val marked = fromTag(scanned, BuildConfig.ROOM_SITE)
            if (marked == null) join(scanned) else {
                room.link = marked
                fault = null
            }
        }
        SentenceField("Invite link", room.link, inviteMask) {
            room.link = it
            fault = null
        }
        Text("Paste your code or player link here.", style = Type.small)
        WriteTag(room.link)
        fault?.let { Fault(it, if (it == PRACTICE_CODE) "Ask for a live room code." else "Scan or paste the code again.") }
        instructions?.let { line ->
            Card {
                Text("Seat ${line.seat.number}, your last line", style = Type.strong)
                Text(line.mine?.let(::readable) ?: line.line, style = Type.quote)
                if (line.mine != null) Text("For everyone: ${line.line}")
                QuietButton("Remove last line") {
                    store.removeInstructions()
                    instructions = store.instructions()
                }
            }
        }
        QuietButton("Back", colour = Paint.ink, onClick = back)
    }
}

@Composable
internal fun LiveView(session: Session, back: (() -> Unit)? = null) {
    val registry = if (session.temporary) null else LocalSaveableStateRegistry.current
    CompositionLocalProvider(LocalMadeUp provides session.madeUp, LocalSaveableStateRegistry provides registry) {
        // A value that was first shown without a registry is never saved later. Start again when the map is known.
        key(session.temporary) { RoundView(session, back) }
    }
}

@Composable
private fun RoundView(session: Session, back: (() -> Unit)?) {
    val state = session.state
    if (session.player.matchEnded) {
        return Page("Live room", Paint.sun, null, footer = {
            if (back != null) MainButton("Try the made-up rounds", onClick = back)
        }) { Text("These match rounds are over.", style = Type.strong) }
    }
    val seat = state.seat
    val view = state.view
    val shown = (view as? View.Revealed)?.now
    val position = rememberSaveable(session, shown?.id) { mutableDoubleStateOf(-1.0) }
    var tableOpen by rememberSaveable(session, shown?.id) { mutableStateOf(false) }
    if (state.canRejoin) {
        if (back != null) LiveBar(state, back)
        return Page("Live room", Paint.sun, null, footer = {
            MainButton("Join again", onClick = session.player::rejoin)
        }) { Text("Could not read the room.", style = Type.strong) }
    }
    if (view !is View.Finished && session.mapStatus != MapStatus.Ready) {
        if (back != null) LiveBar(state, back)
        return MapWait(session)
    }
    val floor = session.maps.floor ?: session.pad.content
    if (shown != null && tableOpen) {
        BackHandler { tableOpen = false }
        val table = remember(shown, floor) { Table(floor, shown) }
        return TableScreen(table, solo = false) { tableOpen = false }
    }
    if (back != null) LiveBar(state, back)
    val send = session.player::submit
    val round = when (view) {
        is View.Drawing -> view.round.takeIf { view.mine == null }
        is View.Guessing -> view.round.takeIf { view.myGuess == null }
        else -> null
    }
    if (round != null && seat != null && state.pending == null) {
        val target = (view as? View.Guessing)?.aboutSeat ?: seat
        return key(round.id, round.scene, target, view is View.Guessing) {
            val places by produceState<List<Place>?>(null, session) {
                value = session.places(floor, round.scene, target)
            }
            val skip = if (view is View.Guessing) ({ send(ClientMsg.Skip(round.id)) }) else null
            Draw(session.pad, target, Drawing(round.page(), null), 0, places, skip, floor = floor) { draft ->
                val move = session.pad.desk.sketch.liveMove(draft)
                if (view is View.Guessing) send(ClientMsg.Guess(round.id, target, move))
                else send(ClientMsg.Lock(round.id, move))
            }
        }
    }
    val tone = when (view) {
        is View.Finished -> Paint.night
        is View.Revealed -> Paint.paleSky
        else -> Paint.sun
    }
    key(view?.javaClass, (view as? View.Revealed)?.now?.id) {
        Page("Live room", tone, null, footer = {}) {
            Fault(session.pad.refusal)
            val online = state.status == Status.Online
            val waiting = view?.waitingForRoom == true
            when (view) {
                null -> if (state.status == Status.Failed && state.fault == null) Text("The room did not answer. Check your connection.")
                is View.Lobby, View.Waiting -> {
                    TellMe(waiting, online)
                    Title("You are seat ${seat?.number}")
                    Text("Waiting for the coach's words.")
                }
                is View.Drawing -> {
                    Title(if (view.mine == null) "Arrow ready" else "Locked in")
                    TellMe(waiting, online) {
                        Text("\"${readable(view.round.wording)}\"", it, style = Type.quote)
                    }
                    if (state.pending != null) Text("Waiting for the room to confirm.")
                    else if (view.myReason == null) OneWord(view.round, ReasonRoom.Live) { send(ClientMsg.Say(view.round.id, it)) }
                    else {
                        Text("Waiting for the others.")
                        view.mine?.let { mine ->
                            MapPicture(
                                floor.world, view.round.scene, view.round.notes.spot, "They set up here",
                                Modifier.picture("Your own arrow. They set up at ${floor.world.nearestPlace(view.round.notes.spot.middle)}."), me = mine.seat,
                                arrows = listOf(MapArrow(mine.seat, mine.path, mine.stamp, hold = mine.hold)),
                            )
                        }
                    }
                }
                is View.Guessing -> {
                    Title("Locked in")
                    TellMe(waiting, online) {
                        Text("\"${readable(view.round.wording)}\"", it, style = Type.quote)
                    }
                    Text(if (view.myGuess != null) "Your guess is kept on this page. Waiting for the others." else "Waiting for the room to confirm.")
                }
                is View.Revealed -> LiveReveal(session.maps, floor, view, state, position, { tableOpen = true })
                is View.Finished -> JobCard(seat) {
                    Title("Your last line")
                    Text(view.mine?.let(::readable) ?: view.line, style = Type.quote)
                    if (view.mine != null) Text("For everyone: ${view.line}")
                    view.doneMeans?.let { Text(it) }
                    view.feelLine?.let { Text(it) }
                    Text(Sentences.CARD_GUIDE, style = Type.small)
                    if (view.feelLine != null) {
                        val label = if (LocalMadeUp.current) "\n${Sentences.MADE_UP}" else ""
                        ShareTextButton(view.shareText + label)
                    }
                }
            }
        }
    }
}

@Composable
private fun MapWait(session: Session) {
    Page("Live room", Paint.sun, null, footer = {}) {
        val waiting = session.mapStatus == MapStatus.Loading
        Text(if (waiting) "Getting the map." else "This app cannot show this map.",
            Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = Type.strong)
        if (!waiting) {
            MainButton("Try again", onClick = session.maps::retry)
            Text("If it fails again, ask the coach to open a new room.")
        }
    }
}

@Composable
internal fun OneWord(round: LiveRound, room: ReasonRoom, send: (Reason) -> Unit) {
    OneWord(round.id, round.choices, room, send)
}

@Composable
internal fun OneWord(id: String, choices: List<String>, room: ReasonRoom, send: (Reason) -> Unit) {
    var word by rememberSaveable(id, room) { mutableStateOf("") }
    var feel by remember(id, room) { mutableStateOf<String?>(null) }
    Text("Which word did you act on?", style = Type.strong)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (choice in choices) Toggle(choice, word == choice) { word = choice }
    }
    if (room.askFeel) {
        Text("Were you sure?", style = Type.strong)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Toggle("Sure", feel == "sure", checkMark = true) { feel = if (it) "sure" else null }
            Toggle("Guessing", feel == "guessing", checkMark = true) { feel = if (it) "guessing" else null }
        }
    }
    MainButton("I took it this way", enabled = word.isNotEmpty(), detail = "I thought the words meant this.") {
        send(room.reason(word, "took-it-this-way", feel))
    }
    MainButton("I chose this", enabled = word.isNotEmpty(), detail = "I picked the move myself.") {
        send(room.reason(word, "chose-it", feel))
    }
}

@Composable
internal fun LiveReveal(
    maps: LiveMaps, content: Floor, view: View.Revealed, state: SeatState, position: MutableDoubleState,
    openTable: () -> Unit, correction: @Composable () -> Unit = {}, actions: @Composable () -> Unit = {},
) {
    val number = state.countdown
    if (number != null) return CountPrompt(number)
    val seat = state.seat
    val now = view.now
    val details = remember(now, content) { now.details(content) }
    ResultHeading(details, announce = view.before == null)
    Card {
        Text("\"${readable(now.wording)}\"", style = Type.quote)
        val dashed = state.guess?.takeUnless { it.aboutSeat in details.missing }?.let { MapArrow(it.aboutSeat, it.draft.path, null, hold = it.draft.hold, guess = true) }
        Replay(content, now, details, seat, dashed, position)
        if (dashed != null) Text("The dashed line is your guess for seat ${dashed.seat.number}. It does not count toward the result.", style = Type.small)
        QuietButton(TableWords.OPEN, onClick = openTable)
        Text(details.groupLine(alone = false), style = Type.small)
        Results(details, alone = false, me = seat)
        if (now.reasons.isNotEmpty()) Text(Sentences.PLAYERS_SAID, style = Type.strong)
        details.feelLine?.let { Text(it) }
        for ([who, reason] in now.reasons) {
            val basis = if (reason.basis == "chose-it") "I chose this" else "I took it this way"
            Text("Seat ${who.number}: \"${readable(reason.word)}\". $basis.", style = Type.small)
        }
    }
    correction()
    Comparison(maps, view, details, seat)
    actions()
}

@Composable
private fun Comparison(maps: LiveMaps, view: View.Revealed, details: RevealDetails, seat: Seat?) {
    val before = view.before ?: return
    val control = view.control
    val old = maps.earlier(before) ?: return
    val repeat = control?.let(maps::earlier)
    val first = remember(before, old) { before.details(old) }
    val same = remember(control, repeat) { if (control != null && repeat != null) control.details(repeat) else null }
    Text(jobChange(first, details, same), Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = Type.quote)
    Earlier(old, "Before", before, first, seat)
    if (control != null && same != null && repeat != null) Earlier(repeat, "Same words again", control, same, seat)
}

@Composable
private fun Earlier(content: Floor, label: String, round: LiveShown, facts: RevealDetails, seat: Seat?) {
    Card {
        Text("$label. \"${readable(round.wording)}\"", style = Type.strong)
        ShownMap(content.world, round.scene, round.notes.spot, facts, me = seat)
        facts.ourLine?.let { Text(it, style = Type.small) }
        facts.feelLine?.let { Text(it) }
        facts.missingLine?.let { Text(it) }
    }
}
