---
id: arch-spec-to-contract
index: 1
category: "Архитектура и гигиена"
title: "Трансляция ТЗ в строгий Contract Freeze, трейты и схемы"
source: core_pack
shadow_eval_passed: true
phases: [Explore, Plan]
activates_mcp: [omni-spec-mcp, omni-ast-mcp]
requires: []
conflicts_with: []
file_globs: ["Cargo.toml", "schema", ".md"]
error_signatures: []
---

# SKILL 01: arch-spec-to-contract

## Назначение
Трансляция ТЗ в строгий Contract Freeze, трейты и схемы

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** spec, contract, architecture, schema, тз, контракт
- **Фазы жизненного цикла:** Explore → Plan
- **Активные файловые маски:** Cargo.toml, schema, .md
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-spec-mcp`
- `omni-ast-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
