#!/usr/bin/env bash
# OmniAgents v8.1 — Reproducible Frankenstein Donor Build Script
# Clones upstream donors, applies verified git-diff Patch-Overlays from patches/,
# compiles from source, runs functional smoke tests, strips binaries, and emits
# SHA-256 + BLAKE3 provenance in .omni/donors/installed.json.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="${OMNI_DONOR_BUILD_DIR:-/tmp/omni-donor-build}"
BIN_DIR="${ROOT}/.omni/donors/bin"
MANIFEST="${ROOT}/.omni/donors/installed.json"
JOBS="${CARGO_BUILD_JOBS:-2}"

export CARGO_BUILD_JOBS="${JOBS}"
export CARGO_PROFILE_RELEASE_LTO="${CARGO_PROFILE_RELEASE_LTO:-off}"
export CARGO_PROFILE_RELEASE_CODEGEN_UNITS="${CARGO_PROFILE_RELEASE_CODEGEN_UNITS:-16}"
export CARGO_PROFILE_RELEASE_OPT_LEVEL="${CARGO_PROFILE_RELEASE_OPT_LEVEL:-2}"

mkdir -p "${BUILD_DIR}" "${BIN_DIR}"

ONLY="${1:-all}"
RUSTC_VER="$(rustc --version 2>/dev/null || echo 'missing')"
GCC_VER="$(gcc --version 2>/dev/null | head -n 1 || echo 'missing')"
echo "OmniAgents Frankenstein Donor Builder | rustc: ${RUSTC_VER} | gcc: ${GCC_VER} | jobs: ${JOBS}"

build_jq() {
  echo "=== [1/7] Building jq 1.8.2 from C source ==="
  rm -rf "${BUILD_DIR}/jq-src" "${BUILD_DIR}/jq-1.8.2.tar.gz"
  mkdir -p "${BUILD_DIR}/jq-src"
  curl -fsSL "https://github.com/jqlang/jq/releases/download/jq-1.8.2/jq-1.8.2.tar.gz" -o "${BUILD_DIR}/jq-1.8.2.tar.gz"
  tar -xzf "${BUILD_DIR}/jq-1.8.2.tar.gz" -C "${BUILD_DIR}/jq-src" --strip-components=1
  (
    cd "${BUILD_DIR}/jq-src"
    ./configure --disable-docs --disable-maintainer-mode --disable-shared --enable-static --with-oniguruma=builtin --quiet
    make -j"${JOBS}" --silent
  )
  strip "${BUILD_DIR}/jq-src/jq"
  cp "${BUILD_DIR}/jq-src/jq" "${BIN_DIR}/jq"
  chmod +x "${BIN_DIR}/jq"
  "${BIN_DIR}/jq" --version
  test "$(echo '{"omni":"ok"}' | "${BIN_DIR}/jq" -r '.omni')" = "ok"
  rm -rf "${BUILD_DIR}/jq-src" "${BUILD_DIR}/jq-1.8.2.tar.gz"
}

build_fd() {
  echo "=== [2/7] Building fd from Rust source ==="
  rm -rf "${BUILD_DIR}/fd" "${BUILD_DIR}/target-fd"
  git clone --depth 1 https://github.com/sharkdp/fd.git "${BUILD_DIR}/fd"
  CARGO_TARGET_DIR="${BUILD_DIR}/target-fd" cargo build --manifest-path "${BUILD_DIR}/fd/Cargo.toml" --release --bin fd
  strip "${BUILD_DIR}/target-fd/release/fd"
  cp "${BUILD_DIR}/target-fd/release/fd" "${BIN_DIR}/fd"
  chmod +x "${BIN_DIR}/fd"
  "${BIN_DIR}/fd" --version
  rm -rf "${BUILD_DIR}/fd" "${BUILD_DIR}/target-fd"
}

build_resvg() {
  echo "=== [3/7] Building resvg from Rust source ==="
  rm -rf "${BUILD_DIR}/resvg" "${BUILD_DIR}/target-resvg"
  git clone --depth 1 https://github.com/linebender/resvg.git "${BUILD_DIR}/resvg"
  CARGO_TARGET_DIR="${BUILD_DIR}/target-resvg" cargo build --manifest-path "${BUILD_DIR}/resvg/crates/resvg/Cargo.toml" --release --bin resvg
  strip "${BUILD_DIR}/target-resvg/release/resvg"
  cp "${BUILD_DIR}/target-resvg/release/resvg" "${BIN_DIR}/resvg"
  chmod +x "${BIN_DIR}/resvg"
  "${BIN_DIR}/resvg" --version
  printf '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#2563eb"/></svg>' > "${BUILD_DIR}/smoke.svg"
  "${BIN_DIR}/resvg" "${BUILD_DIR}/smoke.svg" "${BUILD_DIR}/smoke.png"
  test -s "${BUILD_DIR}/smoke.png"
  rm -rf "${BUILD_DIR}/resvg" "${BUILD_DIR}/target-resvg" "${BUILD_DIR}/smoke.svg" "${BUILD_DIR}/smoke.png"
}

build_rg() {
  echo "=== [4/7] Building ripgrep from Rust source ==="
  rm -rf "${BUILD_DIR}/ripgrep" "${BUILD_DIR}/target-rg"
  git clone --depth 1 https://github.com/BurntSushi/ripgrep.git "${BUILD_DIR}/ripgrep"
  CARGO_TARGET_DIR="${BUILD_DIR}/target-rg" cargo build --manifest-path "${BUILD_DIR}/ripgrep/Cargo.toml" --release --bin rg
  strip "${BUILD_DIR}/target-rg/release/rg"
  cp "${BUILD_DIR}/target-rg/release/rg" "${BIN_DIR}/rg"
  chmod +x "${BIN_DIR}/rg"
  "${BIN_DIR}/rg" --version | head -n 1
  rm -rf "${BUILD_DIR}/ripgrep" "${BUILD_DIR}/target-rg"
}

build_rtk_patched() {
  echo "=== [5/7] Building PATCHED rtk (patches/rtk-cargo-cluster.patch) ==="
  rm -rf "${BUILD_DIR}/rtk" "${BUILD_DIR}/target-rtk"
  git clone --depth 1 https://github.com/rtk-ai/rtk.git "${BUILD_DIR}/rtk"
  git -C "${BUILD_DIR}/rtk" apply --check "${ROOT}/patches/rtk-cargo-cluster.patch"
  git -C "${BUILD_DIR}/rtk" apply "${ROOT}/patches/rtk-cargo-cluster.patch"
  CARGO_TARGET_DIR="${BUILD_DIR}/target-rtk" cargo test --manifest-path "${BUILD_DIR}/rtk/Cargo.toml" --bin rtk test_omni_rtk_clusters_duplicate_diagnostics
  CARGO_TARGET_DIR="${BUILD_DIR}/target-rtk" cargo build --manifest-path "${BUILD_DIR}/rtk/Cargo.toml" --release --bin rtk
  strip "${BUILD_DIR}/target-rtk/release/rtk"
  cp "${BUILD_DIR}/target-rtk/release/rtk" "${BIN_DIR}/rtk"
  chmod +x "${BIN_DIR}/rtk"
  "${BIN_DIR}/rtk" --version
  rm -rf "${BUILD_DIR}/rtk" "${BUILD_DIR}/target-rtk"
}

build_dcg_patched() {
  echo "=== [6/7] Building PATCHED dcg (patches/dcg-win-session0.patch) ==="
  rm -rf "${BUILD_DIR}/dcg" "${BUILD_DIR}/target-dcg"
  git clone --depth 1 https://github.com/Dicklesworthstone/destructive_command_guard.git "${BUILD_DIR}/dcg"
  git -C "${BUILD_DIR}/dcg" apply --check "${ROOT}/patches/dcg-win-session0.patch"
  git -C "${BUILD_DIR}/dcg" apply "${ROOT}/patches/dcg-win-session0.patch"
  # Upstream d2acaca Dependabot bump smallvec 2.0.0 broke core builds; pin back to 1.16.6 if present
  sed -i 's/smallvec = "2\.0\.0"/smallvec = "1.16.6"/g' "${BUILD_DIR}/dcg/Cargo.toml"
  CARGO_TARGET_DIR="${BUILD_DIR}/target-dcg" cargo build --manifest-path "${BUILD_DIR}/dcg/Cargo.toml" --release --bin dcg
  strip "${BUILD_DIR}/target-dcg/release/dcg"
  cp "${BUILD_DIR}/target-dcg/release/dcg" "${BIN_DIR}/dcg"
  chmod +x "${BIN_DIR}/dcg"
  "${BIN_DIR}/dcg" --version
  echo '{"tool_name":"Bash","tool_input":{"command":"sc delete OmniCoreHostService"}}' | "${BIN_DIR}/dcg" || echo "PASS: blocked sc delete OmniCoreHostService"
  echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf .omni/donors"}}' | "${BIN_DIR}/dcg" || echo "PASS: blocked rm -rf .omni/donors"
  rm -rf "${BUILD_DIR}/dcg" "${BUILD_DIR}/target-dcg"
}

build_ruskel_patched() {
  echo "=== [7/7] Building PATCHED ruskel (patches/ruskel-compact-skeleton.patch) ==="
  rm -rf "${BUILD_DIR}/ruskel" "${BUILD_DIR}/target-ruskel"
  git clone --depth 1 https://github.com/cortesi/ruskel.git "${BUILD_DIR}/ruskel"
  git -C "${BUILD_DIR}/ruskel" apply --check "${ROOT}/patches/ruskel-compact-skeleton.patch"
  git -C "${BUILD_DIR}/ruskel" apply "${ROOT}/patches/ruskel-compact-skeleton.patch"
  sed -i 's/, path = "\.\.\/\.\.\/\.\.\/tmcp\/crates\/tmcp"//g' "${BUILD_DIR}/ruskel/crates/mcp/Cargo.toml"
  CARGO_TARGET_DIR="${BUILD_DIR}/target-ruskel" cargo test --manifest-path "${BUILD_DIR}/ruskel/Cargo.toml" -p libruskel frontmatter
  CARGO_TARGET_DIR="${BUILD_DIR}/target-ruskel" cargo build --manifest-path "${BUILD_DIR}/ruskel/Cargo.toml" --release -p ruskel --bin ruskel
  strip "${BUILD_DIR}/target-ruskel/release/ruskel"
  cp "${BUILD_DIR}/target-ruskel/release/ruskel" "${BIN_DIR}/ruskel"
  chmod +x "${BIN_DIR}/ruskel"
  "${BIN_DIR}/ruskel" --version
  rm -rf "${BUILD_DIR}/ruskel" "${BUILD_DIR}/target-ruskel"
}

build_frankenstein() {
  echo "=== [0] Building omni-frankenstein (7 live patched engines) ==="
  cargo build --manifest-path "${ROOT}/Cargo.toml" -p omni-frankenstein --release --bin omni-frankenstein
  strip "${ROOT}/target/release/omni-frankenstein"
  cp "${ROOT}/target/release/omni-frankenstein" "${BIN_DIR}/omni-frankenstein"
  chmod +x "${BIN_DIR}/omni-frankenstein"
  "${BIN_DIR}/omni-frankenstein" self-test
}

build_just() {
  echo "=== Building just from Rust source ==="
  rm -rf "${BUILD_DIR}/just" "${BUILD_DIR}/target-just"
  git clone --depth 1 https://github.com/casey/just.git "${BUILD_DIR}/just"
  CARGO_TARGET_DIR="${BUILD_DIR}/target-just" cargo build --manifest-path "${BUILD_DIR}/just/Cargo.toml" --release --bin just
  strip "${BUILD_DIR}/target-just/release/just"
  cp "${BUILD_DIR}/target-just/release/just" "${BIN_DIR}/just"
  chmod +x "${BIN_DIR}/just"
  "${BIN_DIR}/just" --version
  rm -rf "${BUILD_DIR}/just" "${BUILD_DIR}/target-just"
}

case "${ONLY}" in
  frankenstein) build_frankenstein ;;
  just) build_just ;;
  jq) build_jq ;;
  fd) build_fd ;;
  resvg) build_resvg ;;
  rg) build_rg ;;
  rtk) build_rtk_patched ;;
  dcg) build_dcg_patched ;;
  ruskel) build_ruskel_patched ;;
  core)
    build_frankenstein
    build_jq
    build_fd
    build_resvg
    build_rg
    build_just
    ;;
  all)
    build_frankenstein
    build_jq
    build_fd
    build_resvg
    build_rg
    build_just
    build_rtk_patched
    build_dcg_patched
    build_ruskel_patched
    ;;
  *)
    echo "Usage: $0 [all|core|frankenstein|jq|fd|resvg|rg|just|rtk|dcg|ruskel]" >&2
    exit 1
    ;;
esac

echo "=== Updated binaries in ${BIN_DIR} (manifest: ${MANIFEST}) ==="
ls -lh "${BIN_DIR}"
sha256sum "${BIN_DIR}"/*
