---
id: local-model-distillation
index: 47
category: "Обновления, Архив и Дистилляция"
title: "Сбор золотых SFT-трасс и ORPO-пар исправлений от Tier 2 моделей"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Review]
activates_mcp: [omni-distill-mcp, omni-memory-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: ["omni-distill.toml", ".omnidistill.zst"]
error_signatures: []
---

# SKILL 47: local-model-distillation

## Назначение
Сбор золотых SFT-трасс и ORPO-пар исправлений от Tier 2 моделей

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** distill, sft, orpo, dpo, lora, обучение, дистилляция
- **Фазы жизненного цикла:** Implement → Review
- **Активные файловые маски:** omni-distill.toml, .omnidistill.zst
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-distill-mcp`
- `omni-memory-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
