---
id: android-ndk-adb-loop
index: 9
category: "Rust / Win32 / Flutter / Android"
title: "Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Debug, Verify]
activates_mcp: [omni-adb-mcp, omni-android-qa-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".dart", "build.gradle", ".rs"]
error_signatures: ["UnsatisfiedLinkError", "INSTALL_FAILED"]
---

# SKILL 09: android-ndk-adb-loop

## Назначение
Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** android, ndk, adb, arm64, logcat, apk
- **Фазы жизненного цикла:** Implement → Debug → Verify
- **Активные файловые маски:** .dart, build.gradle, .rs
- **Сигнатуры ошибок (Error Signature Trigger):** UnsatisfiedLinkError, INSTALL_FAILED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-adb-mcp`
- `omni-android-qa-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
