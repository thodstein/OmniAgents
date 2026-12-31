---
name: fuzz-chaos-resilience
description: "Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit. MCP: omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp."
allowed-tools: "Read, Grep, Glob, omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp"
---

# Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit

Категория: Автономный QA и Кросс-репо
Фазы: Verify, Debug
Активируемые MCP: omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp

## Компактная инструкция (Tier 0/1)
[fuzz-chaos-resilience] Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit. Активирует MCP: omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 34: fuzz-chaos-resilience
Категория: Автономный QA и Кросс-репо
Назначение: Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit
Триггеры фаз: Verify, Debug
Сигнатуры ошибок: TOKIO_DEADLOCK
Подключаемые MCP: omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
