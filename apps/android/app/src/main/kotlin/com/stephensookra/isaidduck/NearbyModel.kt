package com.stephensookra.isaidduck

import android.app.Application
import androidx.core.content.ContextCompat
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import com.stephensookra.isaidduck.nearby.*

/** The activity can turn while the coach still owns the same room and codes. */
internal class NearbyModel(private val app: Application) : ViewModel() {
    private val main = ContextCompat.getMainExecutor(app)
    private val file = nearbyFile(app)
    var saved by mutableStateOf(file.exists())
        private set
    var session by mutableStateOf<Session?>(null)
        private set

    fun host() { if (session == null) session = Session(true, null) }
    fun join(code: String? = null) { if (session == null) session = Session(false, code) }

    fun discard() {
        if (session != null) return
        session = Session(false, null, discarding = true)
    }

    override fun onCleared() { session?.close() }

    inner class Session(val coach: Boolean, private var code: String?, val discarding: Boolean = false) {
        val alerts = RoomAlerts(nearby = true)
        private val loop = RoomThread()
        private val line = BluetoothLine(app, loop, coach) { alerts.enabled }
        private var desk: CoachDesk? = null
        private var phone: PlayerRoom? = null
        private var closed = false
        var host by mutableStateOf<DeskView?>(null)
            private set
        var player by mutableStateOf<PlayerView?>(null)
            private set
        var leaving by mutableStateOf(false)
            private set
        var target by mutableStateOf<LeaveTarget?>(null)
            private set
        var readFailed by mutableStateOf(false)
            private set

        init {
            if (discarding) loop.post {
                val room = playerRoom().also { phone = it }
                try {
                    val savedRoom = room.savedToLeave()
                    main.execute { target = savedRoom }
                } catch (_: java.io.IOException) {
                    main.execute { readFailed = true }
                }
            }
        }

        private fun playerRoom() = PlayerRoom(loop, line, file) { view ->
            val progress = view.progress()
            main.execute {
                player = view
                alerts.update(if (closed) null else progress)
            }
        }

        fun active(on: Boolean) = loop.post {
            if (on && desk == null && phone == null) {
                if (coach) {
                    desk = CoachDesk(loop, line) { view ->
                        main.execute {
                            host = view
                            val counting = view.phase == DeskPhase.DRAWING || view.phase == DeskPhase.OPENING
                            val locks = view.room?.takeIf { counting }?.let { Locks(it.lockedCount, it.phonesIn) }
                            alerts.update(if (closed || view.card != null || view.phase == DeskPhase.CLOSED) null
                                else RoomProgress(locks, view.phase == DeskPhase.SHOWN))
                        }
                    }
                } else {
                    val invite = code
                    code = null
                    phone = playerRoom().also { if (invite == null) it.comeBack() else it.join(invite) }
                }
            }
            desk?.active(on)
            phone?.active(on)
        }

        fun coachAction(action: CoachDesk.() -> Unit) = loop.post { desk?.action() }
        fun playerAction(action: PlayerRoom.() -> Unit) = loop.post { phone?.action() }

        fun leave() {
            if (leaving || closed) return
            val confirmed = target
            if (discarding && confirmed == null) return
            leaving = true
            loop.post {
                val room = checkNotNull(phone)
                if (confirmed != null) room.discard(confirmed) else room.leave()
                val erased = room.state.fault == null && !file.exists()
                main.execute {
                    if (erased) close() else leaving = false
                }
            }
        }

        fun restart() {
            val view = host ?: return
            if (view.phase == DeskPhase.KEYS && view.secondsLeft == 0 && !view.room?.missing.isNullOrEmpty()) {
                finish(restart = true)
            }
        }

        fun close() = finish(restart = false)

        private fun finish(restart: Boolean) {
            if (closed) return
            closed = true
            alerts.update(null)
            leaving = true
            loop.post {
                phone?.close()
                desk?.close()
                val kept = file.exists()
                main.execute {
                    saved = kept
                    if (session === this@Session) session = if (restart) Session(true, null) else null
                }
                loop.close()
            }
        }
    }
}
