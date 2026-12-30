---
id: dataset-curation-orpo
index: 48
category: "Обновления, Архив и Дистилляция"
title: "Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped"
source: core_pack
shadow_eval_passed: true
phases: [Verify, Release]
activates_mcp: [omni-distill-mcp, omni-sec-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".omnidistill.zst"]
error_signatures: ["PrivacyViolation"]
---

# SKILL 48: dataset-curation-orpo

## Назначение
Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** dataset, replay, dedup, airgapped, датасет
- **Фазы жизненного цикла:** Verify → Release
- **Активные файловые маски:** .omnidistill.zst
- **Сигнатуры ошибок (Error Signature Trigger):** PrivacyViolation

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-distill-mcp`
- `omni-sec-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
