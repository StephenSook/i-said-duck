package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Floor
import com.stephensookra.isaidduck.room.PublicScene
import com.stephensookra.isaidduck.room.fits

enum class MapStatus { Ready, Loading, Failed }

typealias LoadFloor = (PublicScene, (Floor?) -> Unit) -> Cancel

/** All state changes and replies run on the seat's thread. */
class LiveMaps(private val packed: Content, private val load: LoadFloor, private val changed: (MapStatus) -> Unit) {
    private data class Turn(val id: String, val scene: PublicScene)
    private var turn: Turn? = null
    private var cancel: Cancel? = null
    private var request = 0
    private val previous = linkedMapOf<Turn, Floor>()
    var temporary = false
        private set
    var madeUp = true
        private set
    var floor: Floor? = null
        private set
    var status = MapStatus.Ready
        private set(value) {
            field = value
            changed(value)
        }

    // A welcome receipt alone cannot tell us which map a finish on reconnect belongs to.
    fun resumeWithoutMap() {
        temporary = true
        madeUp = false
    }

    fun packedFor(scene: PublicScene) = packed.examples.firstOrNull { it.fits(scene) }

    fun earlier(round: LiveShown): Floor? = packedFor(round.scene) ?: previous[Turn(round.id, round.scene)]
        ?: floor?.takeIf { it.fits(round.scene) }

    fun show(view: View?) {
        val next = when (view) {
            is View.Drawing -> Turn(view.round.id, view.round.scene)
            is View.Guessing -> Turn(view.round.id, view.round.scene)
            is View.Revealed -> Turn(view.now.id, view.now.scene)
            else -> null
        }
        if (next == turn) return
        val old = turn
        val last = floor
        if (old != null && last != null && last !is Content) {
            previous[old] = last
            if (previous.size > 2) previous.remove(previous.keys.first())
        }
        stop()
        turn = next
        floor = next?.let { packedFor(it.scene) }
        if (next != null) {
            temporary = floor == null
            madeUp = next.scene.madeUp
        }
        if (next != null && temporary) fetch(next)
        else status = MapStatus.Ready
    }

    fun retry() {
        if (status == MapStatus.Failed) turn?.let(::fetch)
    }

    private fun fetch(target: Turn) {
        status = MapStatus.Loading
        val attempt = ++request
        val stop = load(target.scene) { result ->
            if (attempt == request) {
                request++
                cancel = null
                floor = result?.takeIf { it.fits(target.scene) }
                status = if (floor == null) MapStatus.Failed else MapStatus.Ready
            }
        }
        if (attempt == request) cancel = stop
    }

    private fun stop() {
        request++
        cancel?.invoke()
        cancel = null
    }

    fun clear() {
        stop()
        previous.clear()
        turn = null
        floor = null
        status = MapStatus.Ready
    }
}
