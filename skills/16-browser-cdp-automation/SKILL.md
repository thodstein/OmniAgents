---
id: browser-cdp-automation
index: 16
category: "Протоколы, БД, Крипто, Поиск"
title: "Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR"
source: core_pack
shadow_eval_passed: true
phases: [Explore, Verify]
activates_mcp: [omni-browser-mcp, omni-visual-qa-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs"]
error_signatures: ["CDP_DETACHED"]
---

# SKILL 16: browser-cdp-automation

## Назначение
Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** browser, cdp, chromiumoxide, axtree, som, браузер
- **Фазы жизненного цикла:** Explore → Verify
- **Активные файловые маски:** .rs
- **Сигнатуры ошибок (Error Signature Trigger):** CDP_DETACHED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-browser-mcp`
- `omni-visual-qa-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
