@file:Suppress("DEPRECATION")

package com.stephensookra.isaidduck.nearby

import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import android.os.Build
import android.os.ParcelUuid
import java.util.UUID

@SuppressLint("MissingPermission")
internal class CoachRadio(app: Context, loop: RoomLoop, service: UUID, events: Line.Events) :
    Radio(app, loop, service, events) {
    private var server: BluetoothGattServer? = null
    private var advertiser: BluetoothLeAdvertiser? = null
    private val phones = mutableMapOf<BluetoothDevice, Phone>()
    private val output = BluetoothGattCharacteristic(TO_PLAYER, BluetoothGattCharacteristic.PROPERTY_NOTIFY, 0)

    override fun begin(manager: BluetoothManager, adapter: BluetoothAdapter) {
        advertiser = adapter.bluetoothLeAdvertiser
            ?: return events.failed("Use another phone to host this room.")
        val room = BluetoothGattService(service, BluetoothGattService.SERVICE_TYPE_PRIMARY)
        val input = BluetoothGattCharacteristic(TO_COACH, BluetoothGattCharacteristic.PROPERTY_WRITE,
            BluetoothGattCharacteristic.PERMISSION_WRITE)
        output.addDescriptor(BluetoothGattDescriptor(subscription,
            BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE))
        room.addCharacteristic(input)
        room.addCharacteristic(output)
        server = manager.openGattServer(app, callback)
        if (server?.addService(room) != true) events.failed(RETRY)
    }

    private val advertising = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) = post { ready() }
        override fun onStartFailure(errorCode: Int) = post { events.failed("Could not share the room. Trying again.") }
    }

    private fun advertise() {
        val settings = AdvertiseSettings.Builder().setConnectable(true)
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).build()
        val data = AdvertiseData.Builder().setIncludeDeviceName(false).addServiceUuid(ParcelUuid(service)).build()
        advertiser?.startAdvertising(settings, data, advertising)
    }

    private inner class Phone(private val device: BluetoothDevice) {
        var pipe: Pipe? = null
        var piece = 20
        private val waiting = loop.later(20000) { drop() }

        fun subscribe() {
            if (pipe != null) return
            waiting.cancel()
            val peer = Pipe(loop, piece, ::notifyPhone, { text -> pipe?.let { events.got(it, text) } }, { drop() })
            pipe = peer
            events.up(peer)
        }

        private fun notifyPhone(bytes: ByteArray): Boolean {
            val host = server ?: return false
            return submit {
                if (Build.VERSION.SDK_INT >= 33) {
                    host.notifyCharacteristicChanged(device, output, false, bytes) == BluetoothStatusCodes.SUCCESS
                } else {
                    // The old API reads this value during the call. All calls use the room thread.
                    output.setValue(bytes) && host.notifyCharacteristicChanged(device, output, false)
                }
            }
        }

        fun drop(cancel: Boolean = true) {
            if (phones[device] !== this) return
            phones.remove(device)
            waiting.cancel()
            if (cancel) runCatching { server?.cancelConnection(device) }
            pipe?.let {
                it.close()
                events.gone(it)
            }
            pipe = null
        }
    }

    private fun reply(device: BluetoothDevice, id: Int, valid: Boolean, value: ByteArray? = null): Boolean {
        val status = if (valid) BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_REQUEST_NOT_SUPPORTED
        return server?.sendResponse(device, id, status, 0, value) == true && valid
    }

    private val callback = object : BluetoothGattServerCallback() {
        override fun onServiceAdded(status: Int, service: BluetoothGattService) = post {
            if (status == BluetoothGatt.GATT_SUCCESS) advertise() else events.failed(RETRY)
        }

        override fun onConnectionStateChange(device: BluetoothDevice, status: Int, newState: Int) = post {
            if (status != BluetoothGatt.GATT_SUCCESS || newState == BluetoothProfile.STATE_DISCONNECTED) {
                phones[device]?.drop(cancel = false)
            } else if (newState == BluetoothProfile.STATE_CONNECTED) {
                phones[device]?.drop(cancel = false)
                phones[device] = Phone(device)
            }
        }

        override fun onMtuChanged(device: BluetoothDevice, mtu: Int) = post {
            phones[device]?.let {
                it.piece = (mtu - 3).coerceIn(20, 512)
                it.pipe?.pieceSize = it.piece
            }
        }

        override fun onDescriptorReadRequest(device: BluetoothDevice, requestId: Int, offset: Int,
            descriptor: BluetoothGattDescriptor) = post {
            val enabled = phones[device]?.pipe != null
            val value = if (enabled) enable else BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
            reply(device, requestId, descriptor.uuid == subscription && offset == 0, value)
        }

        override fun onDescriptorWriteRequest(device: BluetoothDevice, requestId: Int,
            descriptor: BluetoothGattDescriptor, preparedWrite: Boolean, responseNeeded: Boolean,
            offset: Int, value: ByteArray) {
            val bytes = value.copyOf()
            post {
                val phone = phones[device]
                val on = bytes.contentEquals(enable)
                val valid = phone != null && descriptor.uuid == subscription && !preparedWrite && offset == 0 &&
                    (on || bytes.contentEquals(BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE))
                val ok = if (responseNeeded) reply(device, requestId, valid) else valid
                if (ok && on) phone?.subscribe() else phone?.drop()
            }
        }

        override fun onCharacteristicWriteRequest(device: BluetoothDevice, requestId: Int,
            characteristic: BluetoothGattCharacteristic, preparedWrite: Boolean, responseNeeded: Boolean,
            offset: Int, value: ByteArray) {
            val bytes = value.copyOf()
            post {
                val phone = phones[device]
                val valid = phone?.pipe != null && characteristic.uuid == TO_COACH && !preparedWrite && offset == 0
                if (responseNeeded && reply(device, requestId, valid)) phone?.pipe?.receive(bytes)
                else phone?.drop()
            }
        }

        override fun onNotificationSent(device: BluetoothDevice, status: Int) = post {
            phones[device]?.pipe?.sent(status == BluetoothGatt.GATT_SUCCESS)
        }
    }

    override fun stop() {
        runCatching { advertiser?.stopAdvertising(advertising) }
        phones.values.toList().forEach { it.drop() }
        runCatching { server?.close() }
    }
}
