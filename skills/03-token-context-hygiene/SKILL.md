---
id: token-context-hygiene
index: 3
category: "Архитектура и гигиена"
title: "8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill)"
source: core_pack
shadow_eval_passed: true
phases: [Explore, Plan, Implement]
activates_mcp: [omni-ast-mcp, omni-memory-mcp]
requires: []
conflicts_with: []
file_globs: [".rs", ".ts"]
error_signatures: []
---

# SKILL 03: token-context-hygiene

## Назначение
8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill)

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** token, context, skeleton, rtk, spill, экономия
- **Фазы жизненного цикла:** Explore → Plan → Implement
- **Активные файловые маски:** .rs, .ts
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-ast-mcp`
- `omni-memory-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
