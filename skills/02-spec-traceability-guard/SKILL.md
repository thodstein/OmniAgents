---
id: spec-traceability-guard
index: 2
category: "Архитектура и гигиена"
title: "Трассировка требований [REQ-ID] через tracey без потерь"
source: core_pack
shadow_eval_passed: true
phases: [Plan, Verify, Review]
activates_mcp: [omni-spec-mcp, omni-fs-mcp]
requires: []
conflicts_with: []
file_globs: [".rs", ".md"]
error_signatures: ["REQ-MISSING"]
---

# SKILL 02: spec-traceability-guard

## Назначение
Трассировка требований [REQ-ID] через tracey без потерь

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** tracey, req-id, traceability, требования
- **Фазы жизненного цикла:** Plan → Verify → Review
- **Активные файловые маски:** .rs, .md
- **Сигнатуры ошибок (Error Signature Trigger):** REQ-MISSING

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-spec-mcp`
- `omni-fs-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
