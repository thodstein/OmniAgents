# Stack Overlay: Flutter 3.x + Android ARM64 APK (FRB v2)
- Impeller renderer + `omnicore_theme` (Dark Obsidian, OLED Black, Daylight Paper).
- Rust FFI via `flutter_rust_bridge v2`, offline storage via `SQLCipher`, P2P via `iroh` QUIC + `Noise_IK`.
- Mandatory checks: zero `RenderFlex overflow`, 60/120fps `dumpsys gfxinfo`, Maestro + ADB Chaos resilience.
