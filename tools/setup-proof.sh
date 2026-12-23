#!/bin/sh
# Fetch just the checker, proof library and its locked build inputs.
set -eu
ref=b6352c5a055c1876b436618c859d4ed9afc05c61
root=.build/openrattle
if ! test -d "$root/antt"; then
  mkdir -p "$root"
  upstream=${RATTLE_GIT:-.build/checkout}
  if ! test -d "$upstream"; then
    git init -q "$upstream"
    git -C "$upstream" remote add origin https://github.com/openrattleorg/rattle.git
    git -C "$upstream" config remote.origin.promisor true
    git -C "$upstream" config remote.origin.partialclonefilter blob:none
    git -C "$upstream" fetch --filter=blob:none --depth=1 --no-tags origin "$ref"
  fi
  git -C "$upstream" archive -o "$PWD/.build/antt.tar" "$ref" antt/Cargo.toml antt/Cargo.lock \
    antt/crates antt/kernels antt/lib antt/third_party antt/rust-toolchain.toml antt/tools antt/bench
  tar xf .build/antt.tar -C "$root"
  rm .build/antt.tar
fi
cd "$root/antt"
cargo build --locked --bin antt -j 3
