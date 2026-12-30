---
id: windows-uia-desktop-qa
index: 31
category: "Автономный QA и Кросс-репо"
title: "Автономное UI-тестирование Windows через uiautomation-rs и xcap"
source: core_pack
shadow_eval_passed: true
phases: [Verify]
activates_mcp: [omni-uia-win-mcp, omni-visual-qa-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs"]
error_signatures: []
---

# SKILL 31: windows-uia-desktop-qa

## Назначение
Автономное UI-тестирование Windows через uiautomation-rs и xcap

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** uia, windows, desktop, xcap, qa
- **Фазы жизненного цикла:** Verify
- **Активные файловые маски:** .rs
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-uia-win-mcp`
- `omni-visual-qa-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
