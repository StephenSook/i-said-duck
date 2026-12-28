// swift-tools-version: 6.2
import PackageDescription

// The Swift side of the Rust core. DuckCoreFFI.xcframework is built on a Mac by core/ffi/build-iphone.sh and is not in git.
let package = Package(
    name: "DuckCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "DuckCore", targets: ["DuckCore"])],
    targets: [
        .binaryTarget(name: "DuckCoreFFI", path: "DuckCoreFFI.xcframework"),
        .target(name: "DuckCore", dependencies: ["DuckCoreFFI"]),
        .testTarget(name: "DuckCoreTests", dependencies: ["DuckCore"]),
    ]
)
