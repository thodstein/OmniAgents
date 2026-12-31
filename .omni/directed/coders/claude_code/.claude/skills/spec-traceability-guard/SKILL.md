---
name: spec-traceability-guard
description: "Трассировка требований [REQ-ID] через tracey без потерь. MCP: omni-spec-mcp, omni-fs-mcp."
allowed-tools: "Read, Grep, Glob, omni-spec-mcp, omni-fs-mcp"
---

# Трассировка требований [REQ-ID] через tracey без потерь

Категория: Архитектура и гигиена
Фазы: Plan, Verify, Review
Активируемые MCP: omni-spec-mcp, omni-fs-mcp

## Компактная инструкция (Tier 0/1)
[spec-traceability-guard] Трассировка требований [REQ-ID] через tracey без потерь. Активирует MCP: omni-spec-mcp, omni-fs-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 02: spec-traceability-guard
Категория: Архитектура и гигиена
Назначение: Трассировка требований [REQ-ID] через tracey без потерь
Триггеры фаз: Plan, Verify, Review
Сигнатуры ошибок: REQ-MISSING
Подключаемые MCP: omni-spec-mcp, omni-fs-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
