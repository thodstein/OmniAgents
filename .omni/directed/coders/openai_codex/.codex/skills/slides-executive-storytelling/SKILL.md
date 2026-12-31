---
name: slides-executive-storytelling
description: "Сокращённый Executive-режим презентаций с тезисами и Speaker Notes. MCP: omni-slides-mcp, omni-briefing-mcp."
allowed-tools: "Read, Grep, Glob, omni-slides-mcp, omni-briefing-mcp"
---

# Сокращённый Executive-режим презентаций с тезисами и Speaker Notes

Категория: Презентации и Инфографика
Фазы: Plan, Implement
Активируемые MCP: omni-slides-mcp, omni-briefing-mcp

## Компактная инструкция (Tier 0/1)
[slides-executive-storytelling] Сокращённый Executive-режим презентаций с тезисами и Speaker Notes. Активирует MCP: omni-slides-mcp, omni-briefing-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 40: slides-executive-storytelling
Категория: Презентации и Инфографика
Назначение: Сокращённый Executive-режим презентаций с тезисами и Speaker Notes
Триггеры фаз: Plan, Implement
Сигнатуры ошибок: нет
Подключаемые MCP: omni-slides-mcp, omni-briefing-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
