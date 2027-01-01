package com.stephensookra.isaidduck.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.compose.CameraXViewfinder
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceRequest
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.LiveData
import androidx.lifecycle.Observer
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import com.google.zxing.qrcode.QRCodeWriter
import com.stephensookra.isaidduck.Paint
import com.stephensookra.isaidduck.QuietButton
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

@Composable
internal fun SeatCode(code: String, spoken: String, follow: Boolean = false) {
    // Opened low on the page, half of the code would sit below the screen, and no phone can read half.
    val sight = remember { BringIntoViewRequester() }
    if (follow) LaunchedEffect(code) { sight.bringIntoView() }
    val cells = remember(code) { QRCodeWriter().encode(code, BarcodeFormat.QR_CODE, 1, 1) }
    val height = LocalWindowInfo.current.containerSize.height
    val limit = with(LocalDensity.current) { (height * 0.75f).toDp().coerceAtMost(440.dp) }
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Canvas(Modifier.widthIn(max = limit).fillMaxWidth().aspectRatio(1f).bringIntoViewRequester(sight).picture(spoken)) {
            drawRect(Color.White)
            val side = (size.minDimension / cells.width).toInt().coerceAtLeast(1).toFloat()
            val start = ((size.width - side * cells.width) / 2).toInt().toFloat()
            for (y in 0 until cells.height) for (x in 0 until cells.width) {
                if (cells[x, y]) drawRect(Color.Black, Offset(start + side * x, start + side * y), Size(side, side))
            }
        }
    }
}

@Composable
internal fun ScanCode(join: (String) -> Unit) {
    val activity = LocalActivity.current as ComponentActivity
    var scanning by remember { mutableStateOf(false) }
    var fault by remember { mutableStateOf<String?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        scanning = allowed
        if (!allowed) fault = "Camera off. Paste your code instead."
    }
    if (scanning) {
        BackHandler { scanning = false }
        Camera(activity) { code ->
            scanning = false
            if (code == null) fault = "Camera unavailable. Paste your code instead."
            else join(code)
        }
        QuietButton("Stop camera", colour = Paint.ink) { scanning = false }
    } else {
        QuietButton("Scan code", colour = Paint.ink) {
            fault = null
            if (activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) scanning = true
            else camera.launch(Manifest.permission.CAMERA)
        }
        fault?.let { Text(it) }
    }
}

internal fun watchCamera(activity: ComponentActivity, states: LiveData<CameraState>, failed: () -> Unit): () -> Unit {
    val observer = Observer<CameraState> { if (it.error != null) failed() }
    states.observe(activity, observer)
    return { states.removeObserver(observer) }
}

@Composable
private fun Camera(activity: ComponentActivity, result: (String?) -> Unit) {
    var surface by remember { mutableStateOf<SurfaceRequest?>(null) }
    val deliver by rememberUpdatedState(result)
    DisposableEffect(activity) {
        val main = ContextCompat.getMainExecutor(activity)
        val worker = Executors.newSingleThreadExecutor()
        val done = AtomicBoolean()
        val preview = Preview.Builder().build()
        val analysis = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        val future = ProcessCameraProvider.getInstance(activity)
        var provider: ProcessCameraProvider? = null
        var stopWatching: (() -> Unit)? = null
        fun finish(code: String?) {
            if (done.compareAndSet(false, true)) deliver(code)
        }
        preview.setSurfaceProvider(main) { if (!done.get()) surface = it }
        analysis.setAnalyzer(worker) { image ->
            try {
                if (!done.get()) decodeFrame(image)?.let { code -> main.execute { finish(code) } }
            } finally {
                image.close()
            }
        }
        future.addListener({
            if (!done.get()) {
                try {
                    val cameras = future.get()
                    provider = cameras
                    val back = CameraSelector.DEFAULT_BACK_CAMERA
                    val selector = if (cameras.hasCamera(back)) back else CameraSelector.DEFAULT_FRONT_CAMERA
                    val bound = cameras.bindToLifecycle(activity, selector, preview, analysis)
                    stopWatching = watchCamera(activity, bound.cameraInfo.cameraState) { finish(null) }
                } catch (_: Exception) {
                    finish(null)
                }
            }
        }, main)
        onDispose {
            done.set(true)
            stopWatching?.invoke()
            analysis.clearAnalyzer()
            provider?.unbind(preview, analysis)
            worker.shutdown()
        }
    }
    surface?.let { request ->
        CameraXViewfinder(surfaceRequest = request, modifier = Modifier.fillMaxWidth().height(280.dp).picture("Point at the coach's code"))
    }
}

// Only the first plane carries brightness. Camera rows can have padding.
private fun decodeFrame(image: ImageProxy): String? {
    val plane = image.planes.firstOrNull() ?: return null
    val bytes = plane.buffer
    val y = ByteArray(image.width * image.height)
    for (row in 0 until image.height) {
        val start = bytes.position() + row * plane.rowStride
        if (start + (image.width - 1) * plane.pixelStride >= bytes.limit()) return null
        for (col in 0 until image.width) y[row * image.width + col] = bytes[start + col * plane.pixelStride]
    }
    return decodeCode(y, image.width, image.height)
}

internal fun decodeCode(y: ByteArray, width: Int, height: Int): String? {
    val light = PlanarYUVLuminanceSource(y, width, height, 0, 0, width, height, false)
    return try {
        QRCodeReader().decode(BinaryBitmap(HybridBinarizer(light))).text
    } catch (_: ReaderException) {
        null
    }
}
