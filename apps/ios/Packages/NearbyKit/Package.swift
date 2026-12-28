// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "NearbyKit",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "NearbyKit", targets: ["NearbyKit"])],
    dependencies: [
        .package(path: "../DuckKit"),
        .package(path: "../../../../core/ffi/swift"),
    ],
    targets: [
        .target(name: "NearbyKit", dependencies: [
            "DuckKit", .product(name: "DuckCore", package: "swift"),
        ]),
        .testTarget(name: "NearbyKitTests", dependencies: ["NearbyKit"]),
    ]
)
