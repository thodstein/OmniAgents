---
id: slides-visual-bg-wcag
index: 41
category: "Презентации и Инфографика"
title: "Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Verify]
activates_mcp: [omni-slides-mcp, omni-design-mcp, omni-visual-qa-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".pptx", ".png"]
error_signatures: ["LOW_CONTRAST"]
---

# SKILL 41: slides-visual-bg-wcag

## Назначение
Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** scrim, background, wcag, luminance, фон, слайд
- **Фазы жизненного цикла:** Implement → Verify
- **Активные файловые маски:** .pptx, .png
- **Сигнатуры ошибок (Error Signature Trigger):** LOW_CONTRAST

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-slides-mcp`
- `omni-design-mcp`
- `omni-visual-qa-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
