package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LiveManifestTest {
    @Test fun onlyTheDebugBuildMayUsePlainText() {
        val manifest = repo.resolve("apps/android/app/src/main/AndroidManifest.xml").readText()
        assertTrue("""<uses-permission android:name="android.permission.INTERNET" />""" in manifest)
        assertTrue("""android:usesCleartextTraffic="false"""" in manifest)
        val src = repo.resolve("apps/android/app/src")
        val debug = src.resolve("debug/AndroidManifest.xml").readText()
        assertTrue("@xml/local_room" in debug)
        val local = src.resolve("debug/res/xml/local_room.xml").readText()
        assertTrue("""cleartextTrafficPermitted="true"""" in local)
        assertTrue("""tools:ignore="InsecureBaseConfiguration"""" in local)
        assertFalse("@xml/local_room" in manifest)
        assertTrue("""<uses-permission android:name="android.permission.CAMERA" />""" in manifest)
        assertTrue("""android:name="android.hardware.camera" android:required="false"""" in manifest)
        assertTrue("""android:name="android.hardware.camera.autofocus" android:required="false"""" in manifest)
        assertTrue("""android:allowBackup="false"""" in manifest)
        val rules = src.resolve("main/res/xml/no_backup.xml").readText()
        for (kind in listOf("cloud-backup", "device-transfer")) {
            assertTrue("""<exclude domain="sharedpref" />""" in rules.substringAfter("<$kind>").substringBefore("</$kind>"))
        }
    }
}
