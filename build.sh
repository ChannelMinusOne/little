#!/bin/sh
# little.c -> little.wasm for the page, little.so for measure/try.py
set -e
CLANG=$(ls /usr/bin/clang-[0-9]* 2>/dev/null | sort -V | tail -n 1); CLANG=${CLANG:-clang}
export PATH="$PATH:$(dirname "$(readlink -f "$CLANG")")"
"$CLANG" --target=wasm32 -O3 -ffast-math -msimd128 -nostdlib -fno-builtin -mbulk-memory -Wl,--no-entry -Wl,-z,stack-size=65536 -o little.wasm little.c
gcc -O3 -march=native -ffast-math -shared -fPIC -o measure/little.so little.c
ls -l little.wasm measure/little.so
