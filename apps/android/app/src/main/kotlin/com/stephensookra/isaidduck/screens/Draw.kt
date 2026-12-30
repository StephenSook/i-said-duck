package com.stephensookra.isaidduck.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.stephensookra.isaidduck.Extra
import com.stephensookra.isaidduck.Fault
import com.stephensookra.isaidduck.Game
import com.stephensookra.isaidduck.MainButton
import com.stephensookra.isaidduck.MapArrow
import com.stephensookra.isaidduck.MapPicture
import com.stephensookra.isaidduck.DrawingPad
import com.stephensookra.isaidduck.Page
import com.stephensookra.isaidduck.Head
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.R
import com.stephensookra.isaidduck.Title
import com.stephensookra.isaidduck.Toggle
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.bigText
import com.stephensookra.isaidduck.fieldShape
import com.stephensookra.isaidduck.mapIn
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Draft
import com.stephensookra.isaidduck.room.Floor
import com.stephensookra.isaidduck.room.Follow
import com.stephensookra.isaidduck.room.Place
import com.stephensookra.isaidduck.room.Point
import com.stephensookra.isaidduck.room.Role.Player
import com.stephensookra.isaidduck.room.Round
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.Stroke
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.World
import com.stephensookra.isaidduck.room.drawingFault
import com.stephensookra.isaidduck.room.markedSpot
import com.stephensookra.isaidduck.room.middle
import com.stephensookra.isaidduck.room.toolPosition
import com.stephensookra.isaidduck.room.toolSteps
import com.stephensookra.isaidduck.room.live.Reason
import com.stephensookra.isaidduck.room.live.ReasonRoom
import com.stephensookra.isaidduck.room.live.wordChoices
import com.stephensookra.isaidduck.room.location
import com.stephensookra.isaidduck.room.nearestPlace
import com.stephensookra.isaidduck.room.showDragHint
import com.stephensookra.isaidduck.room.thereAt
import com.stephensookra.isaidduck.room.whole
import com.stephensookra.isaidduck.roomForPeople
import com.stephensookra.isaidduck.twoColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val times = (0..600).map { if (it == 0) "Right away" else if (it == 1) "After 1 second" else "After $it seconds" }
private val uses = toolSteps.map(::toolPosition)

/** One seat draws one arrow. The lists do the whole job without drawing. */
@Composable
fun Draw(
    game: Game, seat: Seat, page: View.Drawing, locked: Int,
    places: List<Place> = game.content.places.getValue(page.round.scene.id), skipGuess: (() -> Unit)? = null,
    recorded: (@Composable () -> Unit)? = null, notice: (@Composable () -> Unit)? = null,
    floor: Floor = game.content, onLock: ((Draft) -> Unit)? = null,
) {
    val haptics = LocalHapticFeedback.current
    val round = page.round
    val start = round.scene.players.first { it.seat == seat }
    val dot = start.at
    val guessing = skipGuess != null
    val title = if (recorded != null) "Recorded run" else if (guessing) "Where will seat ${seat.number} go? Only you see this guess." else "Seat ${seat.number} of 5"

    var wallHint by remember(game, round.id, seat) { mutableStateOf(false) }
    var asking by remember(round.id, seat) { mutableStateOf(false) }
    fun lock(draft: Draft, reason: Reason? = null) {
        val taken = game.send(Player(seat)) { ClientMsg.Lock(it, draft, reason) }
        haptics.performHapticFeedback(if (taken) HapticFeedbackType.Confirm else HapticFeedbackType.Reject)
    }
    if (asking && onLock == null) {
        Page(title, Paint.sun, onAbout = null, footer = {
            QuietButton("Back", colour = Paint.ink) { asking = false }
        }) {
            Text("\"${round.wording}\"", style = Type.quote)
            OneWord("${round.id}-${seat.number}", wordChoices(round.wording), ReasonRoom.Solo) {
                lock(game.desk.sketch.draft(dot, round.notes, floor.constants), it)
            }
        }
        return
    }

    var extra by remember(floor, round, seat) { mutableStateOf<Place?>(null) }
    LaunchedEffect(floor, round, seat) {
        extra = withContext(Dispatchers.Default) {
            floor.world.markedSpot(round.scene, seat, round.notes.spot, round.notes.spotLevel, floor.world.places)
        }
    }
    // The named places of a room arrive a moment later. A list that starts with the spot alone would be the wrong list.
    val waiting = places.isEmpty() && floor.world.places.isNotEmpty()
    val routes = if (waiting) places else places + listOfNotNull(extra)
    val wide = twoColumns()
    val picture: @Composable ColumnScope.() -> Unit = {
        DragHint(game, guessing)
        DrawMap(game, floor, round, seat, dot, guessing, Modifier.mapIn(this, wide)) { wallHint = it }
        Status(game, dot, guessing, wallHint)
    }
    Page(
        title, Paint.sun, onAbout = if (onLock == null) ({ game.open(Extra.About) }) else null, beside = if (wide) picture else null,
        footer = {
            MainButton(if (guessing) "Keep my guess" else "Lock my arrow") {
                val draft = game.desk.sketch.draft(dot, round.notes, floor.constants)
                if (onLock != null) {
                    game.refusal = floor.drawingFault(draft, dot, round.endsAt)
                    if (game.refusal == null) onLock(draft)
                    return@MainButton
                }
                lock(draft)
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            notice?.invoke()
            if (!guessing && recorded == null) SeatTitle(seat, locked, game::reveal)
            Text("\"${round.wording}\"", style = Type.quote)
            if (recorded != null) recorded()
            else if (skipGuess != null) {
                Text(title, style = Type.strong)
                QuietButton("Skip", colour = Paint.ink, onClick = skipGuess)
            } else if (onLock == null) Text("All five are you. Nobody else has answered.")
            else {
                Text(round.notes.text)
                if (round.notes.dates !in round.notes.text) Text(round.notes.dates, style = Type.small)
            }
            if (!wide) picture()
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val sketch by remember(game) { derivedStateOf { game.desk.sketch.copy(stroke = null) } }
            if (routes.isNotEmpty()) Pick("Go to", sketch.place ?: "Choose a place", routes.map { it.name }, hint = "Or choose a place.") { i ->
                wallHint = false
                val place = routes[i]
                game.sketch { walk(Stroke(place.routeFrom.getValue(seat)), place.name, place.level ?: 0) }
            }
            Toggle(if (guessing) "They stay" else Sentences.STAY, sketch.hold) {
                wallHint = false
                game.sketch { stay(it, start.level) }
            }
            Spacer(Modifier.heightIn(min = 4.dp))
            if (!sketch.hold) Pick("Leave", times[sketch.leaveAt], times.take(round.endsAt.toInt().coerceIn(times.indices) + 1)) { game.sketch { copy(leaveAt = it) } }
            if (!guessing) Pick("Ability", sketch.ability ?: "None", listOf("None") + Sentences.abilities) { game.sketch { copy(ability = Sentences.abilities.getOrNull(it - 1)) } }
            if (sketch.ability != null && !sketch.hold) {
                val position by remember(game, round, floor) {
                    derivedStateOf { toolPosition(game.desk.sketch.position(round.notes, floor.constants)) }
                }
                Pick("Use it", position, uses) { game.sketch { copy(useAt = toolSteps[it]) } }
            }
        }
        if (onLock == null) QuietButton("Lock with a reason", colour = Paint.ink) {
            game.refusal = floor.drawingFault(game.desk.sketch.draft(dot, round.notes, floor.constants), dot, round.endsAt)
            asking = game.refusal == null
        }
        // With very large text the map is far above the button, so the reason is said beside the button.
        if (bigText()) Fault(game.refusal)
    }
}

/** After the first lock she may stop early. The empty seats then say that nobody answered. */
@Composable
private fun SeatTitle(seat: Seat, locked: Int, onShow: () -> Unit) {
    BoxWithConstraints {
        // The face stays only when the title and the button still fit on one line with it.
        val face = roomForPeople() && maxWidth >= 324.dp * LocalDensity.current.fontScale
        FlowRow(Modifier.fillMaxWidth().heightIn(min = 48.dp), Arrangement.spacedBy(if (face) 8.dp else 16.dp, Alignment.Start), itemVerticalAlignment = Alignment.CenterVertically) {
            if (face) Head(seat)
            Title("Seat ${seat.number} of 5", if (face) 32.sp else 40.sp)
            if (locked > 0) {
                Spacer(Modifier.weight(1f))
                QuietButton("Show it now", colour = Paint.ink, spoken = "Show it now, with $locked of 5", onClick = onShow)
            }
        }
    }
}

// Only the hint needs to recompose when the first move hides it. Keep its space above the map.
@Composable
private fun DragHint(game: Game, guessing: Boolean) {
    val show by remember(game) {
        derivedStateOf { game.desk.sketch.let { showDragHint(it.stroke?.path?.size ?: 0, it.hold) } }
    }
    val drag = if (guessing) "Drag where they go" else "Drag where you go"
    if (show) Text(drag, style = Type.strong)
    else Box(Modifier.clearAndSetSemantics { contentDescription = drag }) {
        Text(drag, color = Color.Transparent, style = Type.strong)
    }
}

@Composable
private fun DrawMap(game: Game, floor: Floor, round: Round, seat: Seat, dot: Point, guessing: Boolean, modifier: Modifier, wallHint: (Boolean) -> Unit) {
    val world = floor.world
    val enemy = round.scene.players.firstOrNull { it.seat == null }?.let {
        "You know about one opponent, ${world.location(it.at)}. "
    }.orEmpty()
    // A finger can move many times before the next picture, so this always reads the newest line.
    fun line() = game.desk.sketch.stroke ?: Stroke(listOf(dot))
    val follow = remember(world) { Follow(world) }
    val reach = with(LocalDensity.current) { 56.dp.toPx() }
    val level = round.scene.players.first { it.seat == seat }.level
    fun put(line: Stroke) = game.sketch(dragging = true) { walk(line, level = level) }
    val who = if (guessing) "Guess for seat" else "You are seat"

    MapPicture(
        world, round.scene, round.notes.spot, "They set up here",
        modifier.testTag("map").picture(
            "Map of ${world.name}. $who ${seat.number}, ${world.location(dot)}. $enemy" +
                "They set up at ${world.nearestPlace(round.notes.spot.middle)}. Use the lists below to choose a place and a time.",
        ).systemGestureExclusion { map ->
            // The dot can be close to the edge, where a swipe would mean back.
            Rect(dot.on(map.size, world), reach)
        }.pointerInput(world, dot, reach, round.id, seat) {
            awaitEachGesture {
                val down = awaitFirstDown()
                wallHint(false)
                val near = (down.position - dot.on(size, world)).getDistance() <= reach
                if (!near) {
                    // Away from the dot a drag scrolls the page, and a tap needs a clear destination.
                    waitForUpOrCancellation()?.let {
                        game.sketch { tap(follow.begin(line(), it.position.onMap(size, world)), level) }
                        wallHint(line().touchedWall)
                    }
                    return@awaitEachGesture
                }
                down.consume()
                val metresPerPixel = world.size.w * density / size.width
                put(follow.begin(Stroke(listOf(dot)), down.position.onMap(size, world)))
                while (true) {
                    val touch = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                    var longer = line()
                    for (sample in touch.historical) {
                        longer = follow.move(longer, sample.position.onMap(size, world), metresPerPixel, sample.uptimeMillis - down.uptimeMillis)
                    }
                    if (touch.position != touch.previousPosition) {
                        longer = follow.move(longer, touch.position.onMap(size, world), metresPerPixel, touch.uptimeMillis - down.uptimeMillis)
                    }
                    if (longer !== line()) put(longer)
                    val up = touch.changedToUp()
                    touch.consume()
                    if (up) {
                        val tap = touch.position == down.position && longer.path.size == 1
                        wallHint(if (tap) longer.touchedWall else longer.stoppedShort(touch.position.onMap(size, world), world))
                        break
                    }
                }
                game.lifted()
            }
        },
        me = seat.takeUnless { guessing },
        pad = DrawingPad(seat) {
            val sketch = game.desk.sketch
            MapArrow(seat, sketch.stroke?.path ?: listOf(dot), sketch.draft(dot, round.notes, floor.constants).stamp, hold = sketch.hold, guess = guessing)
        },
    )
}

private fun Point.on(size: IntSize, world: World) = Offset((x / world.size.w * size.width).toFloat(), (y / world.size.h * size.height).toFloat())
private fun Offset.onMap(size: IntSize, world: World) = Point(x / size.width * world.size.w, y / size.height * world.size.h)

/** One line that always says where things stand. It has room for two lines from the start, so nothing jumps while someone draws. */
@Composable
private fun Status(game: Game, dot: Point, guessing: Boolean, wallHint: Boolean) {
    val refusal = game.refusal.takeIf { !bigText() }
    val message = remember(game, dot, guessing, wallHint) {
        derivedStateOf {
            val sketch = game.desk.sketch
            val stroke = sketch.stroke
            when {
                stroke?.path?.size == game.content.constants.maxPoints -> "Point limit reached. Start a shorter line."
                wallHint -> null
                sketch.hold -> if (guessing) "They stay on their dot." else Sentences.STAYING
                stroke != null && stroke.path.size > 1 -> {
                    val who = if (guessing) "They" else "You"
                    val there = sketch.draft(dot).thereAt(game.content.constants.runSpeed)
                    "$who leave at ${sketch.leaveAt} s and get there at ${there.whole} s."
                }
                else -> ""
            }
        }
    }.value
    val room = with(LocalDensity.current) { (Type.strong.fontSize * 2.8f).toDp() } + 24.dp
    val [why, fix] = Sentences.behindAWall
    Box(Modifier.fillMaxWidth().heightIn(min = room), Alignment.CenterStart) {
        // Reserve the actual wrap at large text sizes. Fault has its own live region.
        Text("$why $fix", Modifier.clearAndSetSemantics {}.padding(12.dp), color = Color.Transparent, style = Type.strong)
        when {
            refusal != null -> Fault(refusal)
            message == null -> Fault(why, fix)
            message.isNotEmpty() -> Text(message, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = Type.strong)
        }
    }
}

/** A name and a list that opens from the whole field. */
@Composable
internal fun Pick(name: String, value: String, options: List<String>, hint: String? = null, onPick: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val label = @Composable { Text(name, Modifier.widthIn(min = 64.dp).clearAndSetSemantics {}, style = Type.strong) }
    val field = @Composable { modifier: Modifier ->
        Box(modifier) {
            Row(
                Modifier.fillMaxWidth().clip(fieldShape).background(Color.White).border(2.dp, Paint.ink, fieldShape)
                    .clickable(role = Role.DropdownList) { open = true }
                    .semantics { contentDescription = if (hint == null) "$name, $value" else "$name, $value. $hint" }
                    .heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 8.dp),
                Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
            ) {
                Text(value, Modifier.weight(1f).clearAndSetSemantics {}, style = Type.strong)
                Image(painterResource(R.drawable.down), contentDescription = null)
            }
            DropdownMenu(
                open, { open = false }, Modifier.heightIn(max = 420.dp), shape = fieldShape, containerColor = Color.White,
                tonalElevation = 0.dp, shadowElevation = 0.dp, border = BorderStroke(2.dp, Paint.ink),
            ) {
                options.forEachIndexed { i, option ->
                    val on = option == value
                    DropdownMenuItem(
                        { Text(option, style = Type.strong) }, { open = false; onPick(i) },
                        Modifier.background(if (on) Paint.paleSun else Color.White).semantics { selected = on },
                    )
                }
            }
        }
    }
    if (bigText()) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) { label(); field(Modifier.fillMaxWidth()) }
    else Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) { label(); field(Modifier.weight(1f)) }
}
