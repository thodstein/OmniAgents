---
id: model-migration-retrain
index: 50
category: "Обновления, Архив и Дистилляция"
title: "Model-Swap Re-Compile: перенос .omnidistill.zst на новую локальную модель в 1 клик"
source: core_pack
shadow_eval_passed: true
phases: [Release, Implement]
activates_mcp: [omni-distill-mcp, omni-eval-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".omnidistill.zst"]
error_signatures: []
---

# SKILL 50: model-migration-retrain

## Назначение
Model-Swap Re-Compile: перенос .omnidistill.zst на новую локальную модель в 1 клик

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** migration, retrain, template, qwen, gemma, llama, deepseek, перенос
- **Фазы жизненного цикла:** Release → Implement
- **Активные файловые маски:** .omnidistill.zst
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-distill-mcp`
- `omni-eval-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
