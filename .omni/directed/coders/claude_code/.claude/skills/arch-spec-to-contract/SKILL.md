---
name: arch-spec-to-contract
description: "Трансляция ТЗ в строгий Contract Freeze, трейты и схемы. MCP: omni-spec-mcp, omni-ast-mcp."
allowed-tools: "Read, Grep, Glob, omni-spec-mcp, omni-ast-mcp"
---

# Трансляция ТЗ в строгий Contract Freeze, трейты и схемы

Категория: Архитектура и гигиена
Фазы: Explore, Plan
Активируемые MCP: omni-spec-mcp, omni-ast-mcp

## Компактная инструкция (Tier 0/1)
[arch-spec-to-contract] Трансляция ТЗ в строгий Contract Freeze, трейты и схемы. Активирует MCP: omni-spec-mcp, omni-ast-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 01: arch-spec-to-contract
Категория: Архитектура и гигиена
Назначение: Трансляция ТЗ в строгий Contract Freeze, трейты и схемы
Триггеры фаз: Explore, Plan
Сигнатуры ошибок: нет
Подключаемые MCP: omni-spec-mcp, omni-ast-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
