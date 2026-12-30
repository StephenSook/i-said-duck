import CoreGraphics
import Foundation

/// The measurements that ship with the two printed sheets.
public struct PrintedMap: Decodable, Sendable {
    private let madeUp: Bool
    private let map: String
    private let widthMm, heightMm, mapLeftMm, mapTopMm, mapWidthMm, mapHeightMm: Double
    private let pixelsPerMm, mmPerMetre: Double
    public var width: Double { widthMm / 1000 }

    public init(folder: URL) throws {
        self = try JSONDecoder().decode(Self.self, from: Data(contentsOf: folder.appending(path: "card.json")))
    }

    public func fits(_ table: TableModel) -> Bool {
        madeUp && table.madeUpMap == map && table.world.name == map &&
        table.world.size.w * mmPerMetre == mapWidthMm && table.world.size.h * mmPerMetre == mapHeightMm
    }

    /// Crop the artwork straight from the printer's PDF. The ruler and instructions are outside the picture.
    public func picture(in folder: URL) -> CGImage? {
        guard let pdf = CGPDFDocument(folder.appending(path: "map-card.pdf") as CFURL),
              let page = pdf.page(at: 1),
              let context = CGContext(data: nil, width: Int(widthMm * pixelsPerMm), height: Int(heightMm * pixelsPerMm),
                                      bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        let sheet = page.getBoxRect(.mediaBox)
        let points = 72.0 / 25.4
        // scripts/map_card.ts centres the picture 7.5 mm below the top edge.
        context.scaleBy(x: pixelsPerMm / points, y: pixelsPerMm / points)
        context.translateBy(x: widthMm * points / 2 - sheet.midX, y: (heightMm + 7.5) * points - sheet.maxY)
        context.drawPDFPage(page)
        return context.makeImage()
    }

    public func projection(for table: TableModel) -> PaperTable {
        PaperTable(left: mapLeftMm - widthMm / 2, top: mapTopMm - heightMm / 2,
                   unit: mmPerMetre, perSecond: min(0.006, width * 0.8 / table.end))
    }
}

/// The image anchor is at the centre. X runs right, Z runs down the paper and Y rises off it.
public struct PaperTable: Sendable {
    fileprivate let left, top, unit: Double
    public let perSecond: Double

    public func place(_ point: Point, at second: Double = 0) -> SIMD3<Float> {
        SIMD3(Float((left + point.x * unit) / 1000), Float(second * perSecond), Float((top + point.y * unit) / 1000))
    }

    public func place(_ moment: Moment) -> SIMD3<Float> { place(moment.point, at: moment.second) }
}

/// Use the frame clock so a brief loss never starts a timer that can outlive the camera.
public struct CardSight: Sendable {
    private var lastSeen = -Double.infinity

    public init() {}

    public mutating func visible(tracked: Bool, at time: Double) -> Bool {
        if tracked { lastSeen = time }
        return time - lastSeen < 1
    }
}
