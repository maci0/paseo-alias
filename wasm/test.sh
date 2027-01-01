#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
wasm/build.sh
clang -std=c11 -Wall -Wextra -Werror -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=all wasm/alias.c -o .scratch/native
node wasm/test.mjs
