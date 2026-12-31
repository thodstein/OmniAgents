---
name: slides-visual-bg-wcag
description: "Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA. MCP: omni-slides-mcp, omni-design-mcp, omni-visual-qa-mcp."
allowed-tools: "Read, Grep, Glob, omni-slides-mcp, omni-design-mcp, omni-visual-qa-mcp"
---

# Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA

Категория: Презентации и Инфографика
Фазы: Implement, Verify
Активируемые MCP: omni-slides-mcp, omni-design-mcp, omni-visual-qa-mcp

## Компактная инструкция (Tier 0/1)
[slides-visual-bg-wcag] Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA. Активирует MCP: omni-slides-mcp, omni-design-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 41: slides-visual-bg-wcag
Категория: Презентации и Инфографика
Назначение: Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA
Триггеры фаз: Implement, Verify
Сигнатуры ошибок: LOW_CONTRAST
Подключаемые MCP: omni-slides-mcp, omni-design-mcp, omni-visual-qa-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
