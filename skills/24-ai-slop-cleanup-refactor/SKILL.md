---
id: ai-slop-cleanup-refactor
index: 24
category: "Безопасность, Отладка, Качество"
title: "Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг"
source: core_pack
shadow_eval_passed: true
phases: [Review, Release]
activates_mcp: [omni-refactor-mcp, omni-gc-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".ts"]
error_signatures: ["dbg!(", "todo!("]
---

# SKILL 24: ai-slop-cleanup-refactor

## Назначение
Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** slop, cleanup, refactor, ast-grep, gc
- **Фазы жизненного цикла:** Review → Release
- **Активные файловые маски:** .rs, .ts
- **Сигнатуры ошибок (Error Signature Trigger):** dbg!(, todo!(

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-refactor-mcp`
- `omni-gc-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
