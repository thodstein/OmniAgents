---
name: ui-design-system-wcag
description: "Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика. MCP: omni-design-mcp, omni-visual-qa-mcp."
allowed-tools: "Read, Grep, Glob, omni-design-mcp, omni-visual-qa-mcp"
---

# Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика

Категория: Rust / Win32 / Flutter / Android
Фазы: Plan, Implement, Review
Активируемые MCP: omni-design-mcp, omni-visual-qa-mcp

## Компактная инструкция (Tier 0/1)
[ui-design-system-wcag] Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика. Активирует MCP: omni-design-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 08: ui-design-system-wcag
Категория: Rust / Win32 / Flutter / Android
Назначение: Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика
Триггеры фаз: Plan, Implement, Review
Сигнатуры ошибок: WCAG_FAIL
Подключаемые MCP: omni-design-mcp, omni-visual-qa-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
