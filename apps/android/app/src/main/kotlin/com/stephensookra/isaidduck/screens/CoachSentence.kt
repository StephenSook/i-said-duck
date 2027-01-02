package com.stephensookra.isaidduck.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.stephensookra.isaidduck.*
import com.stephensookra.isaidduck.R

@Composable
internal fun CoachSentence(label: String, words: String, edit: (String) -> Unit) {
    val activity = LocalActivity.current as ComponentActivity
    val local = remember(activity) {
        Build.VERSION.SDK_INT >= 31 && runCatching {
            SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)
        }.getOrDefault(false)
    }
    if (!canDictate(Build.VERSION.SDK_INT, local)) {
        return SentenceField(label, words, edit)
    }
    var mic by remember { mutableStateOf<SpeechRecognizer?>(null) }
    var note by remember { mutableStateOf<String?>(null) }
    val current by rememberUpdatedState(words)
    val change by rememberUpdatedState(edit)
    val seen by rememberUpdatedState(LocalSeen.current)
    fun cancel() {
        val previous = mic
        mic = null
        previous?.cancel()
        previous?.destroy()
    }
    fun listen() {
        if (Build.VERSION.SDK_INT < 31) return
        cancel()
        note = null
        val start = current
        try {
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
            mic = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) = Unit
                override fun onBeginningOfSpeech() = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
                override fun onPartialResults(partialResults: Bundle?) = Unit
                override fun onError(error: Int) = finish(null)
                override fun onResults(results: Bundle?) {
                    finish(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull())
                }
                private fun finish(text: String?) {
                    if (mic !== recognizer) return
                    cancel()
                    val line = dictated(start, current, text)
                    if (line == null) note = "Try again or type your sentence." else change(line)
                }
            })
            recognizer.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                if (Build.VERSION.SDK_INT >= 33) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(gameWords))
            })
        } catch (_: RuntimeException) {
            cancel()
            note = "Type your sentence instead."
        }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) { if (seen) listen() } else note = "Microphone off. You can still type."
    }
    // Another page over this one ends the listening, so the microphone never stays on out of sight.
    LaunchedEffect(seen) { if (!seen) cancel() }
    DisposableEffect(activity) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_STOP) cancel() }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            cancel()
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.Bottom) {
            Box(Modifier.weight(1f)) {
                SentenceField(label, words) { cancel(); note = null; edit(it) }
            }
            IconButton(onClick = {
                if (mic != null) cancel()
                else if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listen()
                else ask.launch(Manifest.permission.RECORD_AUDIO)
            }, modifier = Modifier.size(48.dp)) {
                Icon(painterResource(R.drawable.microphone), if (mic == null) "Say the sentence" else "Cancel dictation",
                    tint = if (mic == null) Paint.deepSky else Paint.deepCoral)
            }
        }
        Text(if (mic != null) "Listening. Tap to cancel." else note ?: "Your voice stays on this phone.", style = Type.small)
    }
}
