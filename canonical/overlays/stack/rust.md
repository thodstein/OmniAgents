# Stack Overlay: Pure Rust (Contour 1)
- Edition 2021, Cargo Workspace, `#![deny(clippy::unwrap_used, clippy::expect_used)]`.
- Typed errors via `thiserror`, zero secrets in plain memory (`zeroize::Zeroizing`).
- Tests via `cargo-nextest`, snapshots via `insta`, fuzzing via `cargo-fuzz`/`bolero`.
- Strict 0% Python, 0% Node.js, 0% Electron, 0% Docker in Contour 1.
