---
id: adb-perf-battery-audit
index: 10
category: "Rust / Win32 / Flutter / Android"
title: "Профилирование dumpsys gfxinfo, jank frames и батареи на Android"
source: core_pack
shadow_eval_passed: true
phases: [Verify, Review]
activates_mcp: [omni-adb-mcp, omni-perf-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".dart"]
error_signatures: ["Choreographer: Skipped"]
---

# SKILL 10: adb-perf-battery-audit

## Назначение
Профилирование dumpsys gfxinfo, jank frames и батареи на Android

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** gfxinfo, jank, battery, perf, android
- **Фазы жизненного цикла:** Verify → Review
- **Активные файловые маски:** .dart
- **Сигнатуры ошибок (Error Signature Trigger):** Choreographer: Skipped

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-adb-mcp`
- `omni-perf-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
