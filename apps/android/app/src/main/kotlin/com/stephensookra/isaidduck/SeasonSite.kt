package com.stephensookra.isaidduck

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.net.toUri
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

// Resolve a generic web page first. The verified /play link would select our own activity.
@Suppress("DEPRECATION")
internal fun openInBrowser(activity: Activity, link: String): Boolean {
    val manager = activity.packageManager
    val web = Intent(Intent.ACTION_VIEW, "https://".toUri()).addCategory(Intent.CATEGORY_BROWSABLE)
    val browsers = manager.queryIntentActivities(web, PackageManager.MATCH_DEFAULT_ONLY).map { it.activityInfo.packageName }
    val target = browserIntent(link, activity.packageName, browsers, web.resolveActivity(manager)?.packageName) ?: return false
    return runCatching { activity.startActivity(target) }.isSuccess
}

internal fun browserIntent(link: String, own: String, browsers: List<String>, preferred: String?): Intent? {
    val packages = browsers.distinct().filterNot { it == own }
    if (packages.isEmpty()) return null
    fun open(name: String) = Intent(Intent.ACTION_VIEW, link.toUri()).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(name)
    if (preferred != null && preferred in packages) return open(preferred)
    if (packages.size == 1) return open(packages.first())
    return Intent.createChooser(open(packages.first()), null)
        .putExtra(Intent.EXTRA_INITIAL_INTENTS, packages.drop(1).map(::open).toTypedArray())
}
