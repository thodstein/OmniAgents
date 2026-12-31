---
name: token-context-hygiene
description: "8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill). MCP: omni-ast-mcp, omni-memory-mcp."
allowed-tools: "Read, Grep, Glob, omni-ast-mcp, omni-memory-mcp"
---

# 8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill)

Категория: Архитектура и гигиена
Фазы: Explore, Plan, Implement
Активируемые MCP: omni-ast-mcp, omni-memory-mcp

## Компактная инструкция (Tier 0/1)
[token-context-hygiene] 8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill). Активирует MCP: omni-ast-mcp, omni-memory-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 03: token-context-hygiene
Категория: Архитектура и гигиена
Назначение: 8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill)
Триггеры фаз: Explore, Plan, Implement
Сигнатуры ошибок: нет
Подключаемые MCP: omni-ast-mcp, omni-memory-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
