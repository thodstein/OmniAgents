---
id: diagram-chart-visualizer
index: 42
category: "Презентации и Инфографика"
title: "Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG"
source: core_pack
shadow_eval_passed: true
phases: [Plan, Implement]
activates_mcp: [omni-diagram-mcp, omni-image-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".d2", ".svg"]
error_signatures: []
---

# SKILL 42: diagram-chart-visualizer

## Назначение
Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** diagram, d2, svg, chart, инфографика, схема
- **Фазы жизненного цикла:** Plan → Implement
- **Активные файловые маски:** .d2, .svg
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-diagram-mcp`
- `omni-image-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
