---
id: upstream-donor-sync
index: 44
category: "Обновления, Архив и Дистилляция"
title: "Выборочное/пакетное обновление доноров, Patch-Overlay, Canary и Rollback"
source: core_pack
shadow_eval_passed: true
phases: [Release, Verify]
activates_mcp: [omni-updater-mcp, omni-archive-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: ["tools.lock.toml", ".patch"]
error_signatures: ["CANARY_SMOKE_FAILED"]
---

# SKILL 44: upstream-donor-sync

## Назначение
Выборочное/пакетное обновление доноров, Patch-Overlay, Canary и Rollback

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** donor, upstream, patch, rollback, донор, обновление
- **Фазы жизненного цикла:** Release → Verify
- **Активные файловые маски:** tools.lock.toml, .patch
- **Сигнатуры ошибок (Error Signature Trigger):** CANARY_SMOKE_FAILED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-updater-mcp`
- `omni-archive-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
