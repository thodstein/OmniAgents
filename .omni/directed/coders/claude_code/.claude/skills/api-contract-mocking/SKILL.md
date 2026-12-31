---
name: api-contract-mocking
description: "Контрактное тестирование HTTP/gRPC/WS и детерминированные моки. MCP: omni-api-mcp, omni-test-gen-mcp."
allowed-tools: "Read, Grep, Glob, omni-api-mcp, omni-test-gen-mcp"
---

# Контрактное тестирование HTTP/gRPC/WS и детерминированные моки

Категория: Протоколы, БД, Крипто, Поиск
Фазы: Plan, Verify
Активируемые MCP: omni-api-mcp, omni-test-gen-mcp

## Компактная инструкция (Tier 0/1)
[api-contract-mocking] Контрактное тестирование HTTP/gRPC/WS и детерминированные моки. Активирует MCP: omni-api-mcp, omni-test-gen-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 12: api-contract-mocking
Категория: Протоколы, БД, Крипто, Поиск
Назначение: Контрактное тестирование HTTP/gRPC/WS и детерминированные моки
Триггеры фаз: Plan, Verify
Сигнатуры ошибок: 429, 503
Подключаемые MCP: omni-api-mcp, omni-test-gen-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
