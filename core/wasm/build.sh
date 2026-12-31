#!/usr/bin/env bash
# Builds the reader for the web into core/wasm/pkg, and the six devices of the Try to cheat page into core/cheat/pkg.
# Nobody edits those files by hand.
#   core/wasm/build.sh            build it
#   core/wasm/build.sh --check    build it again somewhere else and fail if one byte differs. CI runs this.
# Run it on 64-bit Linux, or Ubuntu inside Windows, because another system may order the bytes in another way.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(uname -sm)" = "Linux x86_64" ] || { echo "stopped: build this on 64-bit Linux, the same as CI"; exit 1; }

version=$(sed -n 's/^wasm-bindgen = "=\(.*\)"$/\1/p' Cargo.toml)
sha256=98086fb6ceb07d67906c476c7d1ea86fa1a0c6b8ccf5d1023acdaf7088fec862 # of the 0.2.131 file. Change both together.
target=${CARGO_TARGET_DIR:-$(cd .. && pwd)/target}
name=wasm-bindgen-$version-x86_64-unknown-linux-musl
tool=$target/$name/wasm-bindgen
if [ ! -x "$tool" ]; then
  mkdir -p "$target"
  curl -sSfL --retry 3 -o "$target/$name.tar.gz" "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/$version/$name.tar.gz"
  echo "$sha256  $target/$name.tar.gz" | sha256sum --check --quiet
  tar -xzf "$target/$name.tar.gz" -C "$target"
fi

# No path of this computer may end up in the file, or two computers could never build the same one.
export RUSTFLAGS="--remap-path-prefix=$(cd .. && pwd)=/core --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"

# one <package> <file name> <folder> <profile>
one() {
  cargo build --quiet --locked --profile "$4" --target wasm32-unknown-unknown -p "$1" --target-dir "$target"
  local out=$3
  [ "$check" = --check ] && out=$(mktemp -d)
  rm -f "$out/$2"*
  "$tool" --target web --remove-name-section --remove-producers-section --out-dir "$out" "$target/wasm32-unknown-unknown/$4/$2.wasm"
  if [ "$out" != "$3" ]; then
    diff -r "$3" "$out" || { echo "stopped: core/$(cd "$3/.." && basename "$PWD")/pkg is not what this code builds. Run core/wasm/build.sh and commit the result."; exit 1; }
    echo "wasm ok, the build of $1 gives the same bytes"
  fi
  wc -c "$out"/*.wasm
}

check=${1:-}
one duck-wasm duck_wasm pkg web
one duck-cheat duck_cheat ../cheat/pkg page
