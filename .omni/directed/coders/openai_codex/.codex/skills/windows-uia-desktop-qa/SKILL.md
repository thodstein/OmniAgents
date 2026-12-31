---
name: windows-uia-desktop-qa
description: "Автономное UI-тестирование Windows через uiautomation-rs и xcap. MCP: omni-uia-win-mcp, omni-visual-qa-mcp."
allowed-tools: "Read, Grep, Glob, omni-uia-win-mcp, omni-visual-qa-mcp"
---

# Автономное UI-тестирование Windows через uiautomation-rs и xcap

Категория: Автономный QA и Кросс-репо
Фазы: Verify
Активируемые MCP: omni-uia-win-mcp, omni-visual-qa-mcp

## Компактная инструкция (Tier 0/1)
[windows-uia-desktop-qa] Автономное UI-тестирование Windows через uiautomation-rs и xcap. Активирует MCP: omni-uia-win-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 31: windows-uia-desktop-qa
Категория: Автономный QA и Кросс-репо
Назначение: Автономное UI-тестирование Windows через uiautomation-rs и xcap
Триггеры фаз: Verify
Сигнатуры ошибок: нет
Подключаемые MCP: omni-uia-win-mcp, omni-visual-qa-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
