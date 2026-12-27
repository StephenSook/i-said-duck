#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
READER_LONG=1 pnpm exec vitest run reader/cases/parity.test.ts --bail=1
