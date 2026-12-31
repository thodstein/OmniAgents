---
name: protocol-quic-p2p-mcp
description: "iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP. MCP: omni-net-diag-mcp, omni-api-mcp."
allowed-tools: "Read, Grep, Glob, omni-net-diag-mcp, omni-api-mcp"
---

# iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP

Категория: Протоколы, БД, Крипто, Поиск
Фазы: Plan, Implement
Активируемые MCP: omni-net-diag-mcp, omni-api-mcp

## Компактная инструкция (Tier 0/1)
[protocol-quic-p2p-mcp] iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP. Активирует MCP: omni-net-diag-mcp, omni-api-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 11: protocol-quic-p2p-mcp
Категория: Протоколы, БД, Крипто, Поиск
Назначение: iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP
Триггеры фаз: Plan, Implement
Сигнатуры ошибок: ConnectionReset, MCP_TIMEOUT
Подключаемые MCP: omni-net-diag-mcp, omni-api-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
