---
id: cross-model-reviewer
index: 23
category: "Безопасность, Отладка, Качество"
title: "Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости"
source: core_pack
shadow_eval_passed: true
phases: [Review]
activates_mcp: [omni-git-mcp, omni-switch-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".ts"]
error_signatures: []
---

# SKILL 23: cross-model-reviewer

## Назначение
Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** review, best-of-n, swarm, diff, ревью
- **Фазы жизненного цикла:** Review
- **Активные файловые маски:** .rs, .ts
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-git-mcp`
- `omni-switch-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
