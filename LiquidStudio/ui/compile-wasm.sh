#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
"${ZIG:-zig}" c++ -target wasm32-wasi -std=c++17 -mexec-model=reactor -O3 -fno-exceptions -DNDEBUG -DLIQUID_LIVE -Wl,--strip-all src/mac.cpp src/adapt.cpp src/live.cpp -o ui/flip.wasm
