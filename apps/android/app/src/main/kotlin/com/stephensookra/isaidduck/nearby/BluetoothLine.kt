@file:Suppress("DEPRECATION")

package com.stephensookra.isaidduck.nearby

import android.Manifest.permission
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothGattDescriptor
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.bluetooth.BluetoothDevice
import android.provider.Settings
import java.util.UUID

fun nearbyFile(context: Context) = RoomFile(context.noBackupFilesDir)

fun nearbyPermissions(coach: Boolean): List<String> = when {
    Build.VERSION.SDK_INT >= 31 -> listOf(permission.BLUETOOTH_CONNECT,
        if (coach) permission.BLUETOOTH_ADVERTISE else permission.BLUETOOTH_SCAN)
    coach -> emptyList()
    else -> listOf(permission.ACCESS_FINE_LOCATION)
}

internal val subscription: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
internal val enable: ByteArray get() = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
internal const val RETRY = "Connection lost. Trying again."
private const val OFF = "Turn on Bluetooth. Trying again."
private const val LOCKED = "Unlock this phone. Trying again."

class BluetoothLine(
    context: Context, private val loop: RoomLoop, private val coach: Boolean,
    private val keepConnected: () -> Boolean = { false },
) : Line {
    private val app = context.applicationContext
    private var radio: Radio? = null

    private val avoided = mutableMapOf<BluetoothDevice, Long>()

    override fun avoidCurrent(ms: Long) {
        val device = (radio as? PlayerRadio)?.device ?: return
        avoided[device] = SystemClock.elapsedRealtime() + ms
    }

    override fun open(service: UUID, events: Line.Events) {
        close()
        val next = if (coach) CoachRadio(app, loop, service, events) else PlayerRadio(app, loop, service, events) { device ->
            val now = SystemClock.elapsedRealtime()
            avoided.values.removeAll { it <= now }
            device !in avoided
        }
        radio = next
        next.keepConnected = keepConnected
        next.start(coach)
    }

    override fun close() {
        radio?.close()
        radio = null
    }
}

// Closing a radio that the system already closed is not a fault.
internal fun quietly(block: () -> Unit) {
    try {
        block()
    } catch (_: SecurityException) {
    } catch (_: IllegalStateException) {
    }
}

/** Each open owns its callbacks. Work already posted by a retired radio cannot reach its successor. */
@SuppressLint("MissingPermission")
internal abstract class Radio(
    protected val app: Context,
    protected val loop: RoomLoop,
    protected val service: UUID,
    protected val events: Line.Events,
) {
    private var closed = false
    var keepConnected: () -> Boolean = { false }
    private var watching = false
    private var timeout: Cancel? = null
    private var permissionHint = "Allow nearby devices. Trying again."

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_SCREEN_OFF -> if (!keepConnected()) post { events.failed(LOCKED) }
                BluetoothAdapter.ACTION_STATE_CHANGED -> {
                    val state = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, -1)
                    if (state == BluetoothAdapter.STATE_OFF || state == BluetoothAdapter.STATE_TURNING_OFF) {
                        post { events.failed(OFF) }
                    }
                }
            }
        }
    }

    fun start(coach: Boolean) = post {
        if (!coach && Build.VERSION.SDK_INT < 31) permissionHint = "Allow location to find the room. Trying again."
        if (nearbyPermissions(coach).any { app.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }) {
            return@post events.failed(permissionHint)
        }
        val filter = IntentFilter(Intent.ACTION_SCREEN_OFF).apply { addAction(BluetoothAdapter.ACTION_STATE_CHANGED) }
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
        else app.registerReceiver(receiver, filter)
        watching = true
        val manager = app.getSystemService(BluetoothManager::class.java)
        val adapter = manager?.adapter
        when {
            manager == null || adapter == null -> events.failed("This phone needs Bluetooth. Try another phone.")
            !adapter.isEnabled -> events.failed(OFF)
            !coach && Build.VERSION.SDK_INT <= 30 &&
                Settings.Secure.getInt(app.contentResolver, Settings.Secure.LOCATION_MODE, 0) == 0 ->
                events.failed("Turn on location to find the room. Trying again.")
            app.getSystemService(KeyguardManager::class.java)?.isDeviceLocked == true ||
                app.getSystemService(PowerManager::class.java)?.isInteractive == false -> events.failed(LOCKED)
            else -> {
                waitForSystem()
                begin(manager, adapter)
            }
        }
    }

    protected fun post(block: () -> Unit) = loop.post {
        if (!closed) try {
            block()
        } catch (_: SecurityException) {
            events.failed(permissionHint)
        } catch (_: IllegalStateException) {
            events.failed(OFF)
        } catch (_: IllegalArgumentException) {
            events.failed(RETRY)
        }
    }

    // A send can also start in a player action, outside a Bluetooth callback.
    protected fun submit(write: () -> Boolean): Boolean = try {
        write()
    } catch (_: SecurityException) {
        post { events.failed(permissionHint) }
        false
    } catch (_: IllegalStateException) {
        false
    } catch (_: IllegalArgumentException) {
        false
    }

    protected fun waitForSystem() {
        timeout?.cancel()
        timeout = loop.later(20000) { if (!closed) events.failed(RETRY) }
    }

    protected fun ready() {
        timeout?.cancel()
        events.ready()
    }

    fun close() {
        if (closed) return
        closed = true
        timeout?.cancel()
        if (watching) app.unregisterReceiver(receiver)
        stop()
    }

    protected abstract fun begin(manager: BluetoothManager, adapter: BluetoothAdapter)
    protected abstract fun stop()
}
