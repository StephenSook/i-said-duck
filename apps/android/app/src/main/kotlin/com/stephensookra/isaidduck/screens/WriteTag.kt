package com.stephensookra.isaidduck.screens

import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.NfcManager
import android.nfc.Tag
import android.nfc.tech.Ndef
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.stephensookra.isaidduck.BuildConfig
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import com.stephensookra.isaidduck.Type
import com.stephensookra.isaidduck.canWriteTag
import com.stephensookra.isaidduck.tagLink
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.launch

@Composable
internal fun WriteTag(link: String) {
    val url = tagLink(link, BuildConfig.ROOM_SITE) ?: return
    val activity = LocalActivity.current as ComponentActivity
    val adapter = activity.getSystemService(NfcManager::class.java)?.defaultAdapter ?: return
    var writing by remember(url) { mutableStateOf(false) }
    var note by remember(url) { mutableStateOf<String?>(null) }
    Text(note ?: "Anyone with this tag can use the player link.", style = Type.small)
    if (!writing) {
        QuietButton("Write a blank NFC tag", colour = Paint.ink) {
            if (adapter.isEnabled) {
                note = "Hold a blank tag to this phone."
                writing = true
            } else note = "Turn on NFC to write a tag."
        }
        return
    }
    BackHandler { writing = false; note = null }
    QuietButton("Cancel", colour = Paint.ink) { writing = false; note = null }
    val scope = rememberCoroutineScope()
    DisposableEffect(activity, adapter, url) {
        val active = AtomicBoolean(true)
        val used = AtomicBoolean()
        fun stop() {
            active.set(false)
            try { adapter.disableReaderMode(activity) } catch (_: RuntimeException) { /* NFC was turned off meanwhile. */ }
        }
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) {
                stop()
                writing = false
                note = null
            }
        }
        activity.lifecycle.addObserver(observer)
        val flags = NfcAdapter.FLAG_READER_NFC_A or NfcAdapter.FLAG_READER_NFC_B or
            NfcAdapter.FLAG_READER_NFC_F or NfcAdapter.FLAG_READER_NFC_V
        try {
            adapter.enableReaderMode(activity, { tag ->
                if (used.compareAndSet(false, true)) {
                    val result = runCatching { writeBlank(tag, url, active) }
                        .getOrDefault("Could not check the tag. Try another one.")
                    scope.launch {
                        if (active.get()) {
                            writing = false
                            note = result
                        }
                    }
                }
            }, flags, null)
        } catch (_: RuntimeException) {
            writing = false
            note = "NFC is off. Share the player link instead."
        }
        onDispose {
            stop()
            activity.lifecycle.removeObserver(observer)
        }
    }
}

// Android calls the reader on a worker thread. Never format an unknown tag.
private fun writeBlank(tag: Tag, url: String, active: AtomicBoolean): String {
    val message = NdefMessage(NdefRecord.createUri(url))
    val unsuitable = "Use a blank, writable NDEF tag with enough space."
    val tagData = Ndef.get(tag) ?: return unsuitable
    return tagData.use {
        it.connect()
        val records = it.ndefMessage?.records
        val blank = records == null || records.singleOrNull()?.tnf == NdefRecord.TNF_EMPTY
        if (!canWriteTag(blank, it.isWritable, it.maxSize, message.toByteArray().size) || !active.get()) return unsuitable
        it.writeNdefMessage(message)
        if (it.ndefMessage == message) "Player link written." else "Could not check the tag. Try another one."
    }
}
