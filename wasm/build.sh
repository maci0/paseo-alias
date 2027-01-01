#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .scratch
clang --target=wasm32 -std=c11 -Oz -Wall -Wextra -Werror -ffreestanding -nostdlib -mbulk-memory \
  -Wl,--no-entry,--export-memory,--max-memory=16777216 -o .scratch/alias.raw.wasm wasm/alias.c
llvm-strip --strip-all .scratch/alias.raw.wasm -o alias.wasm
