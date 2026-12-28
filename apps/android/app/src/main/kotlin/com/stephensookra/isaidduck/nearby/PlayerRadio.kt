@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")

package com.stephensookra.isaidduck.nearby

import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import android.os.Build
import android.os.ParcelUuid
import java.util.UUID

@SuppressLint("MissingPermission")
internal class PlayerRadio(
    app: Context, loop: RoomLoop, service: UUID, events: Line.Events,
    private val allowed: (BluetoothDevice) -> Boolean,
) : Radio(app, loop, service, events) {
    val device get() = gatt?.device
    private var scanner: BluetoothLeScanner? = null
    private var gatt: BluetoothGatt? = null
    private var pipe: Pipe? = null
    private var writeTo: BluetoothGattCharacteristic? = null
    private var piece = 20
    private var requestingMtu = false

    override fun begin(manager: BluetoothManager, adapter: BluetoothAdapter) {
        val scan = adapter.bluetoothLeScanner ?: return events.failed(RETRY)
        scanner = scan
        val filter = ScanFilter.Builder().setServiceUuid(ParcelUuid(service)).build()
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        scan.startScan(listOf(filter), settings, found)
    }

    private val found = object : ScanCallback() {
        override fun onScanFailed(errorCode: Int) = post { if (scanner != null) events.failed(RETRY) }
        override fun onScanResult(callbackType: Int, result: ScanResult) = post {
            if (scanner == null || !allowed(result.device)) return@post
            scanner?.stopScan(this)
            scanner = null
            waitForSystem()
            gatt = result.device.connectGatt(app, false, callback, BluetoothDevice.TRANSPORT_LE)
            if (gatt == null) events.failed(RETRY)
        }
    }

    private fun subscribe(client: BluetoothGatt) {
        val room = client.getService(service) ?: return events.failed(RETRY)
        val input = room.getCharacteristic(TO_PLAYER) ?: return events.failed(RETRY)
        val output = room.getCharacteristic(TO_COACH) ?: return events.failed(RETRY)
        val descriptor = input.getDescriptor(subscription) ?: return events.failed(RETRY)
        if (input.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY == 0 ||
            output.properties and BluetoothGattCharacteristic.PROPERTY_WRITE == 0 ||
            !client.setCharacteristicNotification(input, true)) return events.failed(RETRY)
        writeTo = output
        val accepted = if (Build.VERSION.SDK_INT >= 33) {
            client.writeDescriptor(descriptor, enable) == BluetoothStatusCodes.SUCCESS
        } else {
            descriptor.setValue(enable) && client.writeDescriptor(descriptor)
        }
        if (!accepted) events.failed(RETRY)
    }

    private fun write(bytes: ByteArray): Boolean {
        val client = gatt ?: return false
        val target = writeTo ?: return false
        val type = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
        return submit {
            if (Build.VERSION.SDK_INT >= 33) {
                client.writeCharacteristic(target, bytes, type) == BluetoothStatusCodes.SUCCESS
            } else {
                target.writeType = type
                target.setValue(bytes) && client.writeCharacteristic(target)
            }
        }
    }

    private fun dropped() {
        val old = pipe ?: return events.failed(RETRY)
        old.close()
        pipe = null
        events.gone(old)
    }

    private val callback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) = post {
            if (status != BluetoothGatt.GATT_SUCCESS || newState == BluetoothProfile.STATE_DISCONNECTED) {
                dropped()
            } else if (newState == BluetoothProfile.STATE_CONNECTED) {
                requestingMtu = gatt.requestMtu(247)
                if (!requestingMtu && !gatt.discoverServices()) events.failed(RETRY)
            }
        }

        override fun onMtuChanged(gatt: BluetoothGatt, mtu: Int, status: Int) = post {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                piece = (mtu - 3).coerceIn(20, 512)
                pipe?.pieceSize = piece
            }
            if (requestingMtu) {
                requestingMtu = false
                if (!gatt.discoverServices()) events.failed(RETRY)
            }
        }

        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) = post {
            if (status == BluetoothGatt.GATT_SUCCESS) subscribe(gatt) else events.failed(RETRY)
        }

        override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) = post {
            if (descriptor.uuid != subscription || status != BluetoothGatt.GATT_SUCCESS) return@post dropped()
            if (pipe != null) return@post
            ready()
            val peer = Pipe(loop, piece, ::write, { text -> pipe?.let { events.got(it, text) } }, ::dropped)
            pipe = peer
            events.up(peer)
        }

        override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) = post {
            if (characteristic.uuid == TO_COACH) pipe?.sent(status == BluetoothGatt.GATT_SUCCESS)
        }

        override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) {
            if (characteristic.uuid == TO_PLAYER) receive(value)
        }

        override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
            if (Build.VERSION.SDK_INT < 33 && characteristic.uuid == TO_PLAYER) receive(characteristic.value)
        }

        private fun receive(bytes: ByteArray?) {
            val copy = bytes?.copyOf()
            post { if (copy == null || pipe == null) dropped() else pipe?.receive(copy) }
        }

        override fun onServiceChanged(gatt: BluetoothGatt) = post { dropped() }
    }

    override fun stop() {
        pipe?.close()
        pipe = null
        quietly { scanner?.stopScan(found) }
        quietly { gatt?.disconnect() }
        quietly { gatt?.close() }
    }
}
