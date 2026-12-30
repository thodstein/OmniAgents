---
id: visual-golden-regression
index: 33
category: "Автономный QA и Кросс-репо"
title: "Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер"
source: core_pack
shadow_eval_passed: true
phases: [Verify, Review]
activates_mcp: [omni-visual-qa-mcp, omni-image-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".png", ".webp"]
error_signatures: ["DSSIM_EXCEEDED"]
---

# SKILL 33: visual-golden-regression

## Назначение
Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** dssim, ssim, golden, visual, screenshot
- **Фазы жизненного цикла:** Verify → Review
- **Активные файловые маски:** .png, .webp
- **Сигнатуры ошибок (Error Signature Trigger):** DSSIM_EXCEEDED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-visual-qa-mcp`
- `omni-image-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
