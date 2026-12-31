---
name: browser-cdp-automation
description: "Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR. MCP: omni-browser-mcp, omni-visual-qa-mcp."
allowed-tools: "Read, Grep, Glob, omni-browser-mcp, omni-visual-qa-mcp"
---

# Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR

Категория: Протоколы, БД, Крипто, Поиск
Фазы: Explore, Verify
Активируемые MCP: omni-browser-mcp, omni-visual-qa-mcp

## Компактная инструкция (Tier 0/1)
[browser-cdp-automation] Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR. Активирует MCP: omni-browser-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 16: browser-cdp-automation
Категория: Протоколы, БД, Крипто, Поиск
Назначение: Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR
Триггеры фаз: Explore, Verify
Сигнатуры ошибок: CDP_DETACHED
Подключаемые MCP: omni-browser-mcp, omni-visual-qa-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
