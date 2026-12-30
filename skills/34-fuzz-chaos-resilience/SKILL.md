---
id: fuzz-chaos-resilience
index: 34
category: "Автономный QA и Кросс-репо"
title: "Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit"
source: core_pack
shadow_eval_passed: true
phases: [Verify, Debug]
activates_mcp: [omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs"]
error_signatures: ["TOKIO_DEADLOCK"]
---

# SKILL 34: fuzz-chaos-resilience

## Назначение
Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** fuzz, bolero, insta, deadlock, tokio
- **Фазы жизненного цикла:** Verify → Debug
- **Активные файловые маски:** .rs
- **Сигнатуры ошибок (Error Signature Trigger):** TOKIO_DEADLOCK

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-fuzz-mcp`
- `omni-chaos-mcp`
- `omni-async-trace-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
