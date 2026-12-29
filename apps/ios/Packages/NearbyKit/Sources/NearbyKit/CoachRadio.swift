import CoreBluetooth
import Foundation

@MainActor final class CoachRadio: Radio, @preconcurrency CBPeripheralManagerDelegate {
    private var manager: CBPeripheralManager?
    private var write, notify: CBMutableCharacteristic?
    private var lines: [UUID: Connection] = [:]
    private var phones: [UUID: CBCentral] = [:]
    private var queue = Notifications()
    private var writable = true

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
        queue.remove(line.id)
        if !line.closing { emit(.gone(line.id)) }
    }

    // Only a central can disconnect. Retire this subscription now and let
    // the central retry when it receives the end marker or a refused write.
    private func stalled(_ device: UUID) {
        guard let line = lines[device], !line.closing else { return }
        line.endNotifications()
        queue.schedule(line)
        emit(.gone(line.id))
        pump()
    }

    func subscribe(_ device: UUID, now: @escaping () -> ContinuousClock.Instant = { .now }) -> Connection {
        drop(device)
        let line = Connection(now: now, onStall: { [weak self] in self?.stalled(device) })
        lines[device] = line
        return line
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
        let line = subscribe(central.identifier)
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
        guard let line = lines[device], !line.closing, requests.allSatisfy({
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
