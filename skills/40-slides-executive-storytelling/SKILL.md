---
id: slides-executive-storytelling
index: 40
category: "Презентации и Инфографика"
title: "Сокращённый Executive-режим презентаций с тезисами и Speaker Notes"
source: core_pack
shadow_eval_passed: true
phases: [Plan, Implement]
activates_mcp: [omni-slides-mcp, omni-briefing-mcp]
requires: [token-context-hygiene]
conflicts_with: [slides-verbatim-lossless]
file_globs: [".pptx", ".typ"]
error_signatures: []
---

# SKILL 40: slides-executive-storytelling

## Назначение
Сокращённый Executive-режим презентаций с тезисами и Speaker Notes

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** executive, deck, storytelling, speaker notes, слайды
- **Фазы жизненного цикла:** Plan → Implement
- **Активные файловые маски:** .pptx, .typ
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-slides-mcp`
- `omni-briefing-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
