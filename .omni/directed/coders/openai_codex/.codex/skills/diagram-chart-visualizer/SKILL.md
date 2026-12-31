---
name: diagram-chart-visualizer
description: "Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG. MCP: omni-diagram-mcp, omni-image-mcp."
allowed-tools: "Read, Grep, Glob, omni-diagram-mcp, omni-image-mcp"
---

# Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG

Категория: Презентации и Инфографика
Фазы: Plan, Implement
Активируемые MCP: omni-diagram-mcp, omni-image-mcp

## Компактная инструкция (Tier 0/1)
[diagram-chart-visualizer] Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG. Активирует MCP: omni-diagram-mcp, omni-image-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 42: diagram-chart-visualizer
Категория: Презентации и Инфографика
Назначение: Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG
Триггеры фаз: Plan, Implement
Сигнатуры ошибок: нет
Подключаемые MCP: omni-diagram-mcp, omni-image-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
