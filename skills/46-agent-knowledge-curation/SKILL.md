---
id: agent-knowledge-curation
index: 46
category: "Обновления, Архив и Дистилляция"
title: "Дозапись агентами новых знаний, навыков и доноров через Shadow Eval"
source: core_pack
shadow_eval_passed: true
phases: [Review, Release]
activates_mcp: [omni-knowledge-write-mcp, omni-eval-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: ["SKILL.md"]
error_signatures: []
---

# SKILL 46: agent-knowledge-curation

## Назначение
Дозапись агентами новых знаний, навыков и доноров через Shadow Eval

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** knowledge, skill, curation, shadow eval, знания
- **Фазы жизненного цикла:** Review → Release
- **Активные файловые маски:** SKILL.md
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-knowledge-write-mcp`
- `omni-eval-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
