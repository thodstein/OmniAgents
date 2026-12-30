---
id: archive-version-governance
index: 45
category: "Обновления, Архив и Дистилляция"
title: "Автоархивация старых версий бинарей, конфигов, навыков и LoRA в archive/"
source: core_pack
shadow_eval_passed: true
phases: [Release]
activates_mcp: [omni-archive-mcp, omni-gc-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: ["archive/"]
error_signatures: []
---

# SKILL 45: archive-version-governance

## Назначение
Автоархивация старых версий бинарей, конфигов, навыков и LoRA в archive/

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** archive, version, rollback, blake3, архив
- **Фазы жизненного цикла:** Release
- **Активные файловые маски:** archive/
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-archive-mcp`
- `omni-gc-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
