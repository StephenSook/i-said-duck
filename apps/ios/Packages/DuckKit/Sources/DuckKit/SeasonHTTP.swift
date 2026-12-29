import Foundation

protocol SeasonHTTP: Sendable {
    func get(_ file: SeasonFile) async throws -> Data
}

struct SeasonFile: Sendable {
    let request: URLRequest
    private let version: String?
    private static let limit = 2_000_000

    init(_ url: URL, version: String? = nil) {
        self.version = version
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.httpShouldHandleCookies = false
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        self.request = request
    }

    func read<Bytes: AsyncSequence>(_ response: URLResponse, bytes: Bytes) async throws -> Data where Bytes.Element == UInt8 {
        guard let http = response as? HTTPURLResponse, http.url == request.url, http.statusCode == 200,
              http.expectedContentLength <= Self.limit,
              let type = http.value(forHTTPHeaderField: "Content-Type"),
              type.lowercased().wholeMatch(of: #/application/json(?:\s*;\s*charset=utf-8)?/#) != nil,
              version == nil || http.value(forHTTPHeaderField: "X-Season-Version") == version
        else { throw URLError(.badServerResponse) }
        var data = Data()
        for try await byte in bytes {
            guard data.count < Self.limit else { throw URLError(.dataLengthExceedsMaximum) }
            if data.count.isMultiple(of: 16384) { try Task.checkCancellation() }
            data.append(byte)
        }
        guard String(data: data, encoding: .utf8) != nil else { throw URLError(.cannotDecodeContentData) }
        return data
    }
}

final class SeasonConnection: NSObject, SeasonHTTP, URLSessionTaskDelegate {
    static var configuration: URLSessionConfiguration {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        return config
    }

    func get(_ file: SeasonFile) async throws -> Data {
        let session = URLSession(configuration: Self.configuration)
        defer { session.invalidateAndCancel() }
        return try await withTaskCancellationHandler {
            let (bytes, response) = try await session.bytes(for: file.request, delegate: self)
            return try await file.read(response, bytes: bytes)
        } onCancel: {
            session.invalidateAndCancel()
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

/// What the server says when it is asked where the maps of this room are. No address means that it has none for us.
private struct SeasonAnswer: Decodable { let address: String? }

extension SeasonHTTP {
    func load(_ scenes: [PublicScene], room: String, at site: URL, constants: Constants, timeout: Duration) async throws -> [LiveMap?] {
        let deadline = ContinuousClock.now + timeout
        return try await withThrowingTaskGroup(of: [LiveMap?].self) { group in
            group.addTask {
                try await Task.sleep(until: deadline, clock: .continuous)
                throw URLError(.timedOut)
            }
            group.addTask {
                try Task.checkCancellation()
                let ask = site.appending(path: "solo/now").appending(queryItems: [URLQueryItem(name: "room", value: room)])
                let answer = try await self.get(SeasonFile(ask))
                guard let match = try JSONDecoder().decode(SeasonAnswer.self, from: answer).address?
                    .wholeMatch(of: #/^/solo/([A-Za-z0-9_-]{1,64})/$/#)
                else { throw URLError(.resourceUnavailable) }
                let version = String(match.1)
                let folder = site.appending(path: "solo").appending(component: version)
                @Sendable func file(_ name: String) async throws -> Data {
                    try Task.checkCancellation()
                    return try await self.get(SeasonFile(folder.appending(component: name), version: version))
                }
                async let maps = file("maps.json")
                async let world = file("world.json")
                async let places = file("places.json")
                let season = try await Season(maps: maps, world: world, places: places)
                let floors = scenes.map { try? season.map(for: $0, constants: constants) }
                try Task.checkCancellation()
                return floors
            }
            defer { group.cancelAll() }
            guard let season = try await group.next(), ContinuousClock.now < deadline else { throw URLError(.timedOut) }
            return season
        }
    }
}
