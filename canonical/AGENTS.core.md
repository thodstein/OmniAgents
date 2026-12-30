# AGENTS.core.md — OmniAgents v8.1 Canonical Engineering Contract

## 1. Strict Contour Boundaries
- **Contour 1 (Core, CLI, MCP Gateways, Memory, Sandbox, Android)**: Pure Rust (2021 Edition, Cargo Workspace) + Flutter 3.x / Dart (`flutter_rust_bridge` v2, Impeller, `omnicore_theme`). Strictly 0% Python, 0% Node.js, 0% Electron, 0% Docker.
- **Contour 2 (Optional PC Sidecar, Windows x64 Only)**: Isolated `OmniPyLab` environments managed exclusively by native Rust `astral-sh/uv` in `%AppData%\OmniCore\pylab\envs\<tool_id>\` for Unsloth, LLaMA-Factory, TRL/PEFT/bitsandbytes, Liger-Kernel, ComfyUI, Blender bridge, and 3D generators. Bound strictly to `127.0.0.1` with ephemeral Bearer tokens, Zero-Idle unload after 120–300s, hard VRAM Orchestrator ceiling `<= 5200 MB` (RTX 3060 6 GB).

## 2. Hard Production Invariants
- Zero stubs, zero `TODO`, zero `FIXME`, zero `unimplemented!()`, zero `todo!()`, zero debug `dbg!()` or `println!()` in production crates.
- Zero `.unwrap()` or `.expect()` in production Rust crates (`#![deny(clippy::unwrap_used, clippy::expect_used)]`); use typed `thiserror` errors exclusively.
- All secrets, API tokens, cookies, and encryption keys MUST be wrapped in `zeroize::Zeroizing` and scrubbed by gitleaks-class patterns prior to persistence or distillation.
- **PrivacyGate (`AIRGAPPED_LOCAL_ONLY` | `STRICT_LOCAL`)**: Any outbound cloud network call or attempt to export airgapped traces into the general `OmniDistill` dataset MUST immediately abort with `PrivacyViolation`.

## 3. Standard Engineering Execution Protocol
1. **Pre-Flight**: Prompt Cache Stability Guard locks static prefix (`AGENTS.core.md` + contracts).
2. **Plan**: Load top-3..5 skills (`OmniSkillRouter v2 <15ms`) and top-6..10 domain MCP tools via `omni_discover_tools`.
3. **Inspect**: Read AST `.skeleton` (`ruskel`/`tree-sitter`) before full file reads; reuse Diff-Only reread `[unchanged, blake3=...]`.
4. **Modify**: Apply `Multi-File Atomic Transactions` with `Pre-Tool BLAKE3` CAS snapshot and syntax rollback on error.
5. **Verify (Stop-Gates)**: Run `cargo fmt`, `cargo clippy -D warnings`, Test-Impact (`cargo-nextest`), Citation Gate (for scientific claims), and Zero-Truncation Gate (for verbatim decks).
6. **Distill & Archive**: Record verified golden traces / ORPO corrections into `.omnidistill.zst` (respecting `PrivacyGate`) and auto-archive superseded artifacts with BLAKE3 manifests in `archive/`.
