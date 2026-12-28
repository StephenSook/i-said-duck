#!/usr/bin/env bash
# Writes the Swift and Kotlin bridges, and builds the core for Android. Nobody edits those files by hand.
#   core/ffi/build.sh            write and build them
#   core/ffi/build.sh --check    do it again somewhere else and fail if one byte differs. CI runs this.
# Run it on 64-bit Linux, or Ubuntu inside Windows. The iPhone build needs a Mac: core/ffi/build-iphone.sh.
# ANDROID_NDK_HOME can point to a copy of the pinned NDK. Without it, this downloads one (739 MB).
set -euo pipefail
cd "$(dirname "$0")"
[ "$(uname -sm)" = "Linux x86_64" ] || { echo "stopped: build this on 64-bit Linux, the same as CI"; exit 1; }

ndk=30.0.16248370
ndk_sha1=5107f898313790e449e87eee2183d9a20602dee9 # of android-ndk-r30-linux.zip, from Google's own list. Change both together.
cargo_ndk=4.1.2
target=${CARGO_TARGET_DIR:-$(cd .. && pwd)/target}
mkdir -p "$target"
target=$(cd "$target" && pwd)
export CARGO_TARGET_DIR=$target

if [ -z "${ANDROID_NDK_HOME:-}" ]; then
  export ANDROID_NDK_HOME=$target/android-ndk-r30
  if [ ! -d "$ANDROID_NDK_HOME" ]; then
    curl -sSfL --retry 3 -o "$target/ndk.zip" https://dl.google.com/android/repository/android-ndk-r30-linux.zip
    echo "$ndk_sha1  $target/ndk.zip" | sha1sum --check --quiet
    unzip -q "$target/ndk.zip" -d "$target"
    rm "$target/ndk.zip"
  fi
fi
grep -q "^Pkg.Revision = $ndk\$" "$ANDROID_NDK_HOME/source.properties" || { echo "stopped: the Android NDK must be $ndk"; exit 1; }
if [ "$(cargo ndk --version 2>/dev/null)" != "cargo-ndk $cargo_ndk" ]; then
  cargo install --quiet --locked cargo-ndk --version "$cargo_ndk"
fi

out=.
[ "${1:-}" = --check ] && out=$(mktemp -d)
kotlin=kotlin/src/generated
swift=swift/Sources/DuckCore/Generated
include=swift/Include
libs=kotlin/jniLibs
rm -rf "${out:?}/$kotlin" "${out:?}/$swift" "${out:?}/$include" "${out:?}/$libs"
mkdir -p "$out/$kotlin" "$out/$swift" "$out/$include" "$out/$libs"

# The words come from a build for this computer. They are the same for every phone.
cargo build --quiet --locked -p duck-ffi --lib
lib=$target/debug/libduck_core.so
write() { cargo run --quiet --locked -p duck-ffi --features bindgen --bin "$1" -- "${@:2}"; }
write uniffi-bindgen generate --language kotlin --no-format --out-dir "$out/$kotlin" "$lib"
write uniffi-bindgen-swift --swift-sources "$lib" "$out/$swift"
write uniffi-bindgen-swift --headers "$lib" "$out/$include"
write uniffi-bindgen-swift --modulemap --module-name DuckCoreFFI --modulemap-filename module.modulemap "$lib" "$out/$include"

# No path of this computer may end up in a file, or two computers could never build the same one.
export RUSTFLAGS="--remap-path-prefix=$(cd .. && pwd)=/core --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"
# Android 8 is 26. The three kinds of phone chip in core/rust-toolchain.toml.
cargo ndk --platform 26 -t arm64-v8a -t armeabi-v7a -t x86_64 -o "$(cd "$out/$libs" && pwd)" build --quiet --locked --profile phone -p duck-ffi --lib

if [ "$out" != . ]; then
  for made in "$kotlin" "$swift" "$include" "$libs"; do
    diff -r "$made" "$out/$made" || { echo "stopped: core/ffi/$made is not what this code builds. Run core/ffi/build.sh and commit the result."; exit 1; }
  done
  echo "bridges ok, the build gives the same bytes"
fi
wc -c "$out/$libs"/*/*.so
