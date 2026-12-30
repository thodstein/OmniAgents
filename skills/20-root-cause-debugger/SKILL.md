---
id: root-cause-debugger
index: 20
category: "Безопасность, Отладка, Качество"
title: "Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины"
source: core_pack
shadow_eval_passed: true
phases: [Debug]
activates_mcp: [omni-debug-mcp, omni-repl-mcp, omni-build-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".ts", ".dart"]
error_signatures: ["panicked at", "Error:"]
---

# SKILL 20: root-cause-debugger

## Назначение
Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** debug, bug, repro, panic, отладка, ошибка
- **Фазы жизненного цикла:** Debug
- **Активные файловые маски:** .rs, .ts, .dart
- **Сигнатуры ошибок (Error Signature Trigger):** panicked at, Error:

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-debug-mcp`
- `omni-repl-mcp`
- `omni-build-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
