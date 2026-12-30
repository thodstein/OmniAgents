---
id: ui-design-system-wcag
index: 8
category: "Rust / Win32 / Flutter / Android"
title: "Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика"
source: core_pack
shadow_eval_passed: true
phases: [Plan, Implement, Review]
activates_mcp: [omni-design-mcp, omni-visual-qa-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".dart", ".tsx", ".css"]
error_signatures: ["WCAG_FAIL"]
---

# SKILL 08: ui-design-system-wcag

## Назначение
Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** wcag, contrast, theme, ui, design, дизайн
- **Фазы жизненного цикла:** Plan → Implement → Review
- **Активные файловые маски:** .dart, .tsx, .css
- **Сигнатуры ошибок (Error Signature Trigger):** WCAG_FAIL

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-design-mcp`
- `omni-visual-qa-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
