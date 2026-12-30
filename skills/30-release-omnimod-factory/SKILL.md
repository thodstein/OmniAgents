---
id: release-omnimod-factory
index: 30
category: "3D, Фото, Видео, Релизы"
title: "Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3"
source: core_pack
shadow_eval_passed: true
phases: [Release]
activates_mcp: [omni-release-factory-mcp, omni-archive-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".omnimod", "Cargo.toml"]
error_signatures: []
---

# SKILL 30: release-omnimod-factory

## Назначение
Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** omnimod, package, release, hub
- **Фазы жизненного цикла:** Release
- **Активные файловые маски:** .omnimod, Cargo.toml
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-release-factory-mcp`
- `omni-archive-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
