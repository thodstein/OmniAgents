---
id: release-factory-ci
index: 43
category: "Обновления, Архив и Дистилляция"
title: "Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json"
source: core_pack
shadow_eval_passed: true
phases: [Release]
activates_mcp: [omni-release-factory-mcp, omni-github-mcp, omni-ci-local-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".github/workflows/release.yml"]
error_signatures: []
---

# SKILL 43: release-factory-ci

## Назначение
Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** release, workflow_dispatch, github, ci, релиз, latest.json
- **Фазы жизненного цикла:** Release
- **Активные файловые маски:** .github/workflows/release.yml
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-release-factory-mcp`
- `omni-github-mcp`
- `omni-ci-local-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
