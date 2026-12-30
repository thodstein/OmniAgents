---
id: android-chaos-offline-qa
index: 32
category: "Автономный QA и Кросс-репо"
title: "ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии"
source: core_pack
shadow_eval_passed: true
phases: [Verify]
activates_mcp: [omni-adb-chaos-mcp, omni-android-qa-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".yaml", ".dart"]
error_signatures: ["ANR in"]
---

# SKILL 32: android-chaos-offline-qa

## Назначение
ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** chaos, scrcpy, maestro, offline, android
- **Фазы жизненного цикла:** Verify
- **Активные файловые маски:** .yaml, .dart
- **Сигнатуры ошибок (Error Signature Trigger):** ANR in

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-adb-chaos-mcp`
- `omni-android-qa-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
