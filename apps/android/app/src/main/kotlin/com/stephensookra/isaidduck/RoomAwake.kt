package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.stephensookra.isaidduck.nearby.*
import com.stephensookra.isaidduck.room.live.Status

internal fun keepRoomAwake(
    resumed: Boolean, live: Status? = null, host: DeskView? = null, player: PlayerView? = null,
): Boolean {
    if (!resumed || host?.card != null || player?.card != null) return false
    if (live != null) return live == Status.Joining || live == Status.Online || live == Status.Retrying
    val link = host?.link ?: player?.link ?: return false
    if (link == LinkState.CLOSED || link == LinkState.PAUSED) return false
    return host?.phase != DeskPhase.CLOSED && host?.fault == null &&
        player?.stopped != true && player?.fault == null && player?.savedConflict != true
}

@Composable
internal fun RoomAwake(live: Status? = null, host: DeskView? = null, player: PlayerView? = null) {
    val view = LocalView.current
    val lifecycle = (LocalActivity.current as ComponentActivity).lifecycle
    DisposableEffect(view, lifecycle, live, host, player) {
        val observer = LifecycleEventObserver { _, _ ->
            view.keepScreenOn = keepRoomAwake(lifecycle.currentState == Lifecycle.State.RESUMED, live, host, player)
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            view.keepScreenOn = false
        }
    }
}
