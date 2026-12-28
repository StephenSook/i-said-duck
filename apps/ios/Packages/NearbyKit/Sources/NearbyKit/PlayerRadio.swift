import CoreBluetooth
import Foundation

@MainActor final class PlayerRadio: Radio, @preconcurrency CBCentralManagerDelegate, @preconcurrency CBPeripheralDelegate {
    var wait = DeviceWait()
    private var rescan: Task<Void, Never>?
    private var manager: CBCentralManager?
    private var device: CBPeripheral?
    private var write, notify: CBCharacteristic?
    private var line: Connection?
    private var timeout: Task<Void, Never>?

    override func start() {
        manager = CBCentralManager(delegate: self, queue: .main,
                                   options: [CBCentralManagerOptionShowPowerAlertKey: false])
    }

    private func drop() {
        timeout?.cancel()
        rescan?.cancel()
        rescan = nil
        device?.delegate = nil
        if let device, manager?.state == .poweredOn {
            manager?.cancelPeripheralConnection(device)
        }
        device = nil
        write = nil
        notify = nil
        let old = line
        line = nil
        if let old { emit(.gone(old.id)) }
    }

    func skipDevice(on peer: UUID, for duration: Duration) {
        guard line?.id == peer, let device else { return }
        wait.skip(device.identifier, for: duration, at: .now)
        retry()
    }

    override func reset() {
        manager?.delegate = nil
        if manager?.isScanning == true { manager?.stopScan() }
        drop()
        manager = nil
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard central === manager else { return }
        if central.state != .poweredOn { drop() }
        if powered(central.state), device == nil {
            central.scanForPeripherals(withServices: [service])
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard central === manager, central.state == .poweredOn, device == nil else { return }
        if let until = wait.until(peripheral.identifier, at: .now) {
            // Discovery normally reports each peripheral only once per scan.
            if rescan == nil {
                rescan = Task { [weak self] in
                    do { try await Task.sleep(until: until, clock: .continuous) } catch { return }
                    guard let self, !Task.isCancelled, device == nil, let manager, manager.isScanning else { return }
                    rescan = nil
                    manager.stopScan()
                    manager.scanForPeripherals(withServices: [service])
                }
            }
            return
        }
        rescan?.cancel()
        rescan = nil
        central.stopScan()
        device = peripheral
        peripheral.delegate = self
        central.connect(peripheral)
        // connect() can otherwise wait forever for a device that went away during discovery.
        timeout = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(15)) } catch { return }
            if !Task.isCancelled { self?.retry() }
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard central === manager, device === peripheral else { return }
        peripheral.discoverServices([service])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if central === manager, device === peripheral { retry() }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if central === manager, device === peripheral { retry() }
    }

    func peripheral(_ peripheral: CBPeripheral, didModifyServices invalidatedServices: [CBService]) {
        if device === peripheral, invalidatedServices.contains(where: { $0.uuid == service }) { retry() }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard device === peripheral else { return }
        guard error == nil, let found = peripheral.services?.first(where: { $0.uuid == service }) else {
            retry()
            return
        }
        peripheral.discoverCharacteristics([toCoach, toPlayer], for: found)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor found: CBService, error: Error?) {
        guard device === peripheral, found.uuid == service else { return }
        guard error == nil,
              let write = found.characteristics?.first(where: { $0.uuid == toCoach && $0.properties.contains(.write) }),
              let notify = found.characteristics?.first(where: { $0.uuid == toPlayer && $0.properties.contains(.notify) })
        else { retry(); return }
        self.write = write
        self.notify = notify
        peripheral.setNotifyValue(true, for: notify)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        guard device === peripheral, characteristic === notify else { return }
        guard error == nil, characteristic.isNotifying else { retry(); return }
        guard line == nil else { return }
        timeout?.cancel()
        let new = Connection()
        line = new
        ready()
        emit(.up(new.id))
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard device === peripheral, characteristic === notify, let line else { return }
        guard error == nil, let data = characteristic.value else { retry(); return }
        for text in line.receive(data) { emit(.got(line.id, text)) }
        if line.ended { retry() }
    }

    override func send(_ message: String, to peer: UUID) {
        guard let line, line.id == peer else { return }
        guard line.queue(message) else {
            Task { [weak self] in if self?.line?.id == peer { self?.retry() } }
            return
        }
        pump()
    }

    private func pump() {
        guard let device, let write else { return }
        // A long write may be split into offset requests. Stay inside one Bluetooth packet.
        let limit = min(device.maximumWriteValueLength(for: .withResponse),
                        device.maximumWriteValueLength(for: .withoutResponse))
        guard let part = line?.nextWrite(limit: limit) else { return }
        device.writeValue(part, for: write, type: .withResponse)
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard device === peripheral, characteristic === write else { return }
        guard error == nil else { retry(); return }
        line?.written()
        pump()
    }
}
