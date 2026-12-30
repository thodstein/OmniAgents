---
id: flutter-rust-bridge-ui
index: 7
category: "Rust / Win32 / Flutter / Android"
title: "Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Debug]
activates_mcp: [omni-lsp-mcp, omni-adb-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".dart", "pubspec.yaml"]
error_signatures: ["RenderFlex overflow", "FrbException"]
---

# SKILL 07: flutter-rust-bridge-ui

## Назначение
Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** flutter, dart, frb, impeller, widget, apk
- **Фазы жизненного цикла:** Implement → Debug
- **Активные файловые маски:** .dart, pubspec.yaml
- **Сигнатуры ошибок (Error Signature Trigger):** RenderFlex overflow, FrbException

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-lsp-mcp`
- `omni-adb-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
