package com.stephensookra.isaidduck

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.graphics.drawable.toDrawable
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.live.invite
import com.stephensookra.isaidduck.screens.About
import com.stephensookra.isaidduck.screens.AllLocked
import com.stephensookra.isaidduck.screens.CardPage
import com.stephensookra.isaidduck.screens.ChangeWords
import com.stephensookra.isaidduck.screens.Compare
import com.stephensookra.isaidduck.screens.Draw
import com.stephensookra.isaidduck.screens.LivePages
import com.stephensookra.isaidduck.screens.NearbyPages
import com.stephensookra.isaidduck.screens.OnlineCoachPages
import com.stephensookra.isaidduck.screens.Reveal
import com.stephensookra.isaidduck.screens.Start
import com.stephensookra.isaidduck.screens.WriteLastLine
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

// Android keeps the root intent in Recents even after setIntent. Give the link its own
// short-lived task and pass only a clean launch intent to the game.
class InviteActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val tag = intent.action == "android.nfc.action.NDEF_DISCOVERED"
        pending = Opened(intent.dataString.takeIf { tag || intent.action == Intent.ACTION_VIEW }.orEmpty(), tag)
        setIntent(Intent())
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finishAndRemoveTask()
    }

    companion object {
        private var pending: Opened? = null
        internal fun take() = pending.also { pending = null }
    }
}

private const val LEAVE_NEARBY = "Leave nearby play first."

class MainActivity : ComponentActivity() {
    private var uncover: (() -> Unit)? = null
    private val practiceRequest = mutableStateOf(false)

    private fun receive(from: Intent) {
        if (takeWidgetPractice(this, from)) practiceRequest.value = true
        val room = ViewModelProvider(this)[LiveRoom::class.java]
        InviteActivity.take()?.let {
            if (nearbyModel().session == null) room.receive(it, BuildConfig.ROOM_SITE)
            else {
                room.incoming = null
                room.invalid = LEAVE_NEARBY
            }
        }
    }

    override fun onPause() {
        if (Build.VERSION.SDK_INT < 33) {
            val content = requireNotNull(findViewById<android.view.View>(android.R.id.content))
            val previous = content.foreground
            content.foreground = Paint.paper.toArgb().toDrawable()
            uncover = { content.foreground = previous }
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        uncover?.invoke()
        uncover = null
        val room = ViewModelProvider(this)[LiveRoom::class.java]
        room.session?.player?.checkTime()
        val site = BuildConfig.ROOM_SITE.removeSuffix("/")
        if (site.isNotEmpty()) {
            val sessions = room.store(this).sessions(site)
            if (sessions.pending.isNotEmpty()) sessions.retryPending()
        }
    }

    public override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
        val tap = roundTap(this, intent)
        clearRoomAlerts(this)
        receive(intent)
        enableEdgeToEdge()
        val content = bundled()
        if (tap != null) restoreRoom(tap, content)
        setContent { Look { App(content, practiceRequest) } }
    }

    // A warm tap returns to the single room already displayed by this activity.
    private fun restoreRoom(tap: RoundTap, content: Content) {
        val room = ViewModelProvider(this)[LiveRoom::class.java]
        val nearby = nearbyModel()
        if (room.coach != null || room.session != null || nearby.session != null) return
        when (tap) {
            RoundTap.Nearby -> if (nearby.saved) nearby.join()
            RoundTap.Live -> {
                val store = room.store(this)
                val link = store.read()?.link ?: return
                val ticket = invite(link, BuildConfig.ROOM_SITE, BuildConfig.DEBUG) ?: return
                room.connect(content, store, LiveRoom.Incoming(link, ticket))
            }
        }
    }
}

private fun ComponentActivity.nearbyModel() =
    ViewModelProvider(this, viewModelFactory { initializer { NearbyModel(application) } })[NearbyModel::class.java]

/** The text of one file the build copied in. */
fun Context.shared(name: String) = assets.open(name).bufferedReader().use { it.readText() }

/** The made-up files from the website. */
fun Context.bundled() = Content.read(::shared)

@Composable
fun App(content: Content) = App(content, remember { mutableStateOf(false) })

@Composable
fun App(content: Content, practiceRequest: MutableState<Boolean>) {
    val activity = LocalActivity.current as ComponentActivity
    val words = remember(activity) { WordStore(activity.applicationContext) }
    val game = rememberSaveable(saver = Game.saver(content, words)) { Game(content, words) }
    DisposableEffect(activity, words, game) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) {
                game.keep()
                words.flush()
            }
        }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            words.flush()
        }
    }
    var joining by rememberSaveable { mutableStateOf(false) }
    val room = remember(activity) { ViewModelProvider(activity)[LiveRoom::class.java] }
    val nearby = remember(activity) { activity.nearbyModel() }
    var remind by rememberSaveable { mutableStateOf(true) }
    val session = nearby.session
    var pendingPractice by rememberSaveable { mutableStateOf(false) }
    var replacePractice by rememberSaveable { mutableStateOf(false) }
    var roomPracticePrompt by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(practiceRequest.value) {
        if (practiceRequest.value) {
            practiceRequest.value = false
            pendingPractice = true
        }
    }
    LaunchedEffect(pendingPractice, game.busy, game.coach, game.desk, game.open, room.coach, room.session, session, joining,
        room.incoming, room.invalid) {
        if (!pendingPractice || game.busy) return@LaunchedEffect
        if (room.incoming != null || room.invalid != null) return@LaunchedEffect
        if (room.coach != null || room.session != null || session?.discarding == false || joining) {
            pendingPractice = false
            roomPracticePrompt = true
        } else if (session?.discarding == true) {
            return@LaunchedEffect
        } else {
            remind = false
            pendingPractice = false
            val coach = game.coach
            val fresh = coach is View.Writing && coach.before == null && game.open.isEmpty() &&
                game.desk == Desk(goals = listOf(coach.opening.goal))
            when (practiceStart(roomOpen = false, finished = coach is View.Finished, fresh = fresh)) {
                PracticeStart.Start -> if (coach is View.Finished) game.startAgain()
                PracticeStart.Confirm -> replacePractice = true
                PracticeStart.Room -> roomPracticePrompt = true
            }
        }
    }
    if (replacePractice) AlertDialog(
        onDismissRequest = { replacePractice = false },
        title = { Text("Start over and replace this practice?") },
        confirmButton = { QuietButton("Start again") { replacePractice = false; game.startAgain() } },
        dismissButton = { QuietButton("Keep playing") { replacePractice = false } },
    )
    if (roomPracticePrompt) AlertDialog(
        onDismissRequest = { roomPracticePrompt = false },
        title = { Text("Leave this room first.") },
        confirmButton = { QuietButton("OK") { roomPracticePrompt = false } },
    )
    val screen = rememberBigScreen(when {
        session != null -> session.takeIf { it.coach }
        joining || room.session != null || room.coach != null -> null
        else -> game
    })
    if (game.busy) {
        LaunchedEffect(game) { game.readPending() }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Paint.ink) }
        return
    }
    val problem = room.invalid
    if (problem != null) {
        AlertDialog(
            onDismissRequest = { room.invalid = null },
            title = { Text(problem) },
            text = { if (problem != LEAVE_NEARBY) Text("Ask the coach for a player link.") },
            confirmButton = { QuietButton("OK") { room.invalid = null } },
        )
    }
    if (session != null) return CompositionLocalProvider(LocalBigScreen provides screen) {
        WithAlerts(session.alerts) { NearbyPages(game, session) }
    }
    val next = room.incoming
    if (problem == null && next != null) {
        fun join() {
            if (next.fromTag) {
                room.leave()
                room.link = next.link
            } else room.connect(content, room.store(activity), next)
            joining = true
        }
        val coach = game.coach
        if (room.session != null || room.coach != null || coach !is View.Writing || coach.before != null || game.desk.sentence != null) {
            AlertDialog(
                onDismissRequest = { room.incoming = null },
                title = { Text("Open this invite?") },
                text = { Text("You will leave this round.") },
                confirmButton = { QuietButton("Open invite", onClick = ::join) },
                dismissButton = { QuietButton("Stay") { room.incoming = null } },
            )
        } else LaunchedEffect(next) { join() }
    }
    room.coach?.let { return OnlineCoachPages(it, room::leave) }
    if (nearby.saved && remind && next == null && problem == null && room.session == null) {
        AlertDialog(
            onDismissRequest = { remind = false },
            title = { Text("Room with no internet") },
            text = { Text("You have a saved room.") },
            confirmButton = { QuietButton("Go back to your room") { nearby.join() } },
            dismissButton = { QuietButton("Leave it") { remind = false; nearby.discard() } },
        )
    }
    val live = joining || room.session != null
    val focus = LocalFocusManager.current
    val back = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()

    PredictiveBackHandler(enabled = !live && game.open.isNotEmpty()) { swipe ->
        try {
            swipe.collect { back.snapTo(it.progress) }
            game.back()
            back.snapTo(0f)
        } catch (stopped: CancellationException) {
            scope.launch { back.animateTo(0f) }
            throw stopped
        }
    }
    // Before Android 12, back on the first page would throw the round away. This keeps it, as newer phones do.
    BackHandler(enabled = Build.VERSION.SDK_INT < Build.VERSION_CODES.S && !live && game.open.isEmpty()) { activity.moveTaskToBack(true) }

    Box(Modifier.fillMaxSize()) {
        // The practice stays underneath until a room is joined, so Back finds every choice that was not locked yet.
        if (room.session == null) {
            Column(Modifier.fillMaxSize().then(if (live) Unseen else Modifier)) {
                SaveNotice(game.notices)
                Box(Modifier.fillMaxSize()) {
                    // The page behind shows only while a finger is swiping back to it.
                    if (back.value > 0) Box(Modifier.clearAndSetSemantics {}) { Screen(game, game.open.dropLast(1)) {} }
                    Box(
                        Modifier.graphicsLayer {
                            val away = back.value
                            scaleX = 1 - 0.1f * away
                            scaleY = 1 - 0.1f * away
                            translationX = away * 24.dp.toPx()
                            clip = away > 0
                            shape = RoundedCornerShape(32.dp)
                        },
                    ) {
                        val coach = game.coach
                        val begun = coach !is View.Finished && !(coach is View.Writing && coach.before == null)
                        CompositionLocalProvider(
                            LocalBigScreen provides screen,
                            LocalSeen provides !live,
                            LocalPracticeAction provides { action: PracticeAction ->
                                when (action) {
                                    PracticeAction.JoinRoom -> {
                                        focus.clearFocus()
                                        remind = true
                                        joining = true
                                    }
                                    PracticeAction.StartOver -> replacePractice = true
                                }
                            }.takeIf { begun },
                        ) {
                            Screen(game, game.open, nearby::host, { room.hostOnline(activity, content) }) {
                                remind = true
                                joining = true
                            }
                        }
                    }
                }
            }
        }
        if (live) {
            LivePages(content, { code ->
                joining = false
                remind = true
                nearby.join(code)
            }) { joining = false }
        }
    }
}

/** Kept, but not drawn, not read out and out of reach of a finger. */
private val Unseen = Modifier.clearAndSetSemantics {}.layout { page, space ->
    val kept = page.measure(space)
    layout(kept.width, kept.height) {}
}

@Composable
internal fun SaveNotice(notices: Notices) {
    val text = notices.line ?: return
    Row(
        Modifier.fillMaxWidth().background(Paint.sun)
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, style = Type.strong)
        QuietButton("OK", colour = Paint.ink, onClick = notices::dismiss)
    }
}

/** One page at a time, in the order of the loop. */
@Composable
private fun Screen(game: Game, open: List<Extra>, host: () -> Unit = {}, online: () -> Unit = {}, join: () -> Unit) {
    val coach = game.coach
    val player = game.player
    if (coach is View.CoachWaiting) Project(waitingPage(coach))
    when (open.lastOrNull()) {
        Extra.About -> return About(onClose = game::back)
        Extra.LastLine -> return WriteLastLine(game)
        Extra.Compare -> if (coach is View.Revealed && coach.before != null) return Compare(game, coach.before!!, coach.now)
        null -> Unit
    }
    when (coach) {
        is View.Writing -> key(coach.roundId) { coach.before.let { if (it == null) Start(game, coach, host, join, online) else ChangeWords(game, it) } }
        is View.CoachWaiting -> if (player == null) AllLocked(game) else key(coach.round.id, player.first) { Draw(game, player.first, player.second, coach.lockedCount) }
        is View.Revealed -> key(coach.now.id) { Reveal(game, coach.now, first = coach.before == null) }
        is View.Finished -> CardPage(game, coach)
        is View.WaitingForCoach, is View.Drawing -> error("The coach never sees a player's page")
    }
}
