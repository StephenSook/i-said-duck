import CoreBluetooth
import Foundation

@MainActor final class CoachRadio: Radio, @preconcurrency CBPeripheralManagerDelegate {
    private var manager: CBPeripheralManager?
    private var write, notify: CBMutableCharacteristic?
    private var lines: [UUID: Connection] = [:]
    private var phones: [UUID: CBCentral] = [:]
    private var queue = Notifications()
    private var writable = true
    private var spoken: Set<UUID> = []
    private var restarted: ContinuousClock.Instant?
    private var again: Task<Void, Never>?

    override func start() {
        manager = CBPeripheralManager(delegate: self, queue: .main,
                                      options: [CBPeripheralManagerOptionShowPowerAlertKey: false])
    }

    override func reset() {
        manager?.delegate = nil
        if manager?.state == .poweredOn {
            manager?.stopAdvertising()
            manager?.removeAllServices()
        }
        manager = nil
        again?.cancel()
        again = nil
        restarted = nil
        clear()
    }

    private func clear() {
        write = nil
        notify = nil
        for device in Array(lines.keys) { drop(device) }
        writable = true
    }

    private func drop(_ device: UUID) {
        guard let line = lines.removeValue(forKey: device) else { return }
        phones[line.id] = nil
        spoken.remove(line.id)
        queue.remove(line.id)
        emit(.gone(line.id))
    }

    /// iOS has no call that ends one phone's line, and a phone that only waits would not notice.
    /// So the room goes away for a moment, and every phone looks for it again.
    /// This touches everybody. A phone that never said anything cannot cause it, and it happens at most every 30 seconds.
    private func stalled(_ device: UUID) {
        guard let line = lines[device] else { return }
        let spoke = spoken.contains(line.id)
        drop(device)
        guard spoke, again == nil else { return }
        let at = restarted.map { $0 + .seconds(30) } ?? .now
        again = Task { [weak self] in
            do { try await Task.sleep(until: at, clock: .continuous) } catch { return }
            guard let self, !Task.isCancelled else { return }
            again = nil
            restarted = .now
            restart()
        }
    }

    private func restart() {
        guard let manager else { return }
        manager.stopAdvertising()
        clear()
        peripheralManagerDidUpdateState(manager)
    }

    func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        guard peripheral === manager else { return }
        if peripheral.state != .poweredOn { clear() }
        guard powered(peripheral.state), write == nil else { return }
        peripheral.removeAllServices()
        let incoming = CBMutableCharacteristic(type: toCoach, properties: .write, value: nil, permissions: .writeable)
        let outgoing = CBMutableCharacteristic(type: toPlayer, properties: .notify, value: nil, permissions: [])
        write = incoming
        notify = outgoing
        let room = CBMutableService(type: service, primary: true)
        room.characteristics = [incoming, outgoing]
        peripheral.add(room)
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didAdd added: CBService, error: Error?) {
        guard peripheral === manager, peripheral.state == .poweredOn, added.uuid == service else { return }
        guard error == nil else { retry(); return }
        peripheral.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [service]])
    }

    func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
        guard peripheral === manager else { return }
        if error == nil { ready() } else { retry() }
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral,
                           didSubscribeTo characteristic: CBCharacteristic) {
        guard peripheral === manager, characteristic === notify else { return }
        drop(central.identifier)
        let line = Connection(onStall: { [weak self, device = central.identifier] in self?.stalled(device) })
        lines[central.identifier] = line
        phones[line.id] = central
        emit(.up(line.id))
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral,
                           didUnsubscribeFrom characteristic: CBCharacteristic) {
        guard peripheral === manager, characteristic === notify,
              let line = lines[central.identifier], phones[line.id] === central else { return }
        drop(central.identifier)
    }

    func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
        guard peripheral === manager, let first = requests.first else { return }
        let device = first.central.identifier
        guard let line = lines[device], requests.allSatisfy({
            $0.central.identifier == device && $0.characteristic.uuid == toCoach && $0.offset == 0 && $0.value != nil
        }) else {
            peripheral.respond(to: first, withResult: .requestNotSupported)
            drop(device)
            return
        }
        // A batch has one response. A bad frame ends only this subscription.
        for request in requests where !line.ended {
            guard let data = request.value else { continue }
            for text in line.receive(data) {
                spoken.insert(line.id)
                emit(.got(line.id, text))
            }
        }
        peripheral.respond(to: first, withResult: line.ended ? .invalidAttributeValueLength : .success)
        if line.ended { drop(device) }
    }

    override func send(_ message: String, to peer: UUID) {
        guard let phone = phones[peer], let line = lines[phone.identifier] else { return }
        guard line.queue(message) else { return }
        queue.schedule(line)
        pump()
    }

    private func pump() {
        guard writable, let manager, let notify else { return }
        writable = queue.drain(limit: { phones[$0]?.maximumUpdateValueLength ?? 0 }) { id, part in
            guard let phone = phones[id] else { return false }
            return manager.updateValue(part, for: notify, onSubscribedCentrals: [phone])
        }
    }

    func peripheralManagerIsReady(toUpdateSubscribers peripheral: CBPeripheralManager) {
        guard peripheral === manager else { return }
        writable = true
        pump()
    }
}
