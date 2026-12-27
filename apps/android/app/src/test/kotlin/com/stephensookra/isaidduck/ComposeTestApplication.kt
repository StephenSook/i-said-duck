package com.stephensookra.isaidduck

import android.app.Application
import android.content.ComponentName
import androidx.activity.ComponentActivity
import org.robolectric.Shadows.shadowOf

class ComposeTestApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        if (!BuildConfig.DEBUG) {
            shadowOf(packageManager).addActivityIfNotPresent(ComponentName(this, ComponentActivity::class.java))
        }
    }
}
