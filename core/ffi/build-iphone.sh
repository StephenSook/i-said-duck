#!/usr/bin/env bash
# Builds the core for iPhone, the iPhone simulator and this Mac into core/ffi/swift/DuckCoreFFI.xcframework, then runs the Swift tests.
# Needs a Mac with an Apple chip, Xcode and rustup. The Swift files themselves come from core/ffi/build.sh, on Linux.
#   core/ffi/build-iphone.sh
set -euo pipefail
cd "$(dirname "$0")"
[ "$(uname -sm)" = "Darwin arm64" ] || { echo "stopped: this needs a Mac with an Apple chip"; exit 1; }

target=${CARGO_TARGET_DIR:-$(cd .. && pwd)/target}
export IPHONEOS_DEPLOYMENT_TARGET=17.0 MACOSX_DEPLOYMENT_TARGET=14.0
parts=()
for system in aarch64-apple-ios aarch64-apple-ios-sim aarch64-apple-darwin; do
  rustup target add "$system" # the version in core/rust-toolchain.toml, because this folder is inside core
  cargo rustc --locked --profile phone -p duck-ffi --lib --crate-type staticlib --target "$system" --target-dir "$target"
  parts+=(-library "$target/$system/phone/libduck_core.a" -headers swift/Include)
done
rm -rf swift/DuckCoreFFI.xcframework
xcodebuild -create-xcframework "${parts[@]}" -output swift/DuckCoreFFI.xcframework
swift test --package-path swift
