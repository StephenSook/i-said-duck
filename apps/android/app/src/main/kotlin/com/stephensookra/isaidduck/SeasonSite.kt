package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.room.Constants
import com.stephensookra.isaidduck.room.live.*
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import okhttp3.Call
import okhttp3.Request

internal fun seasonRequest(url: String): Request = Request.Builder()
    .url(url)
    .header("Cache-Control", "no-store")
    .header("Accept", if (url.endsWith('/')) "text/html" else "application/json")
    .build()

private class SeasonCall : SeasonHttp {
    @Volatile private var stopped = false
    @Volatile private var active: Call? = null

    fun stop() {
        stopped = true
        active?.cancel()
    }

    override fun get(url: String, remainingMillis: Long): SeasonResponse {
        val call = roomClient.newCall(seasonRequest(url))
        call.timeout().timeout(remainingMillis, TimeUnit.MILLISECONDS)
        active = call
        check(!stopped)
        val response = call.execute()
        val body = requireNotNull(response.body)
        return SeasonResponse(response.code, response.headers("X-Season-Version").singleOrNull(),
            response.headers("Content-Type").singleOrNull(), body.contentLength(), body.byteStream())
    }
}

internal fun seasonLoader(invite: Invite, constants: Constants): LoadFloor = { scene, done ->
    val http = SeasonCall()
    val timeout = after(SEASON_TIMEOUT_MS) {
        http.stop()
        done(null)
    }
    Dispatchers.IO.asExecutor().execute {
        val floor = runCatching { readFloor(invite, scene, constants, http) }.getOrNull()
        after(0) {
            timeout()
            done(floor)
        }
    }
    val cancel: Cancel = {
        timeout()
        http.stop()
    }
    cancel
}
