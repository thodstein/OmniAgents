---
id: slides-verbatim-lossless
index: 39
category: "Презентации и Инфографика"
title: "100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Verify]
activates_mcp: [omni-article-ingest-mcp, omni-slides-mcp, omni-typst-mcp]
requires: [token-context-hygiene]
conflicts_with: [slides-executive-storytelling]
file_globs: [".pptx", ".typ", ".md"]
error_signatures: ["TRUNCATION_DETECTED"]
---

# SKILL 39: slides-verbatim-lossless

## Назначение
100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** slides, verbatim, pptx, презентация, дословно, статья
- **Фазы жизненного цикла:** Implement → Verify
- **Активные файловые маски:** .pptx, .typ, .md
- **Сигнатуры ошибок (Error Signature Trigger):** TRUNCATION_DETECTED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-article-ingest-mcp`
- `omni-slides-mcp`
- `omni-typst-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
