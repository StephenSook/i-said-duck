// swift-tools-version: 6.2
import PackageDescription

// The rules of the practice round, with no screens in it, so they can be tested without a simulator.
let package = Package(
    name: "DuckKit",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "DuckKit", targets: ["DuckKit"])],
    targets: [
        .target(name: "DuckKit"),
        .testTarget(name: "DuckKitTests", dependencies: ["DuckKit"], resources: [.copy("follow-cases.json")]),
    ]
)
