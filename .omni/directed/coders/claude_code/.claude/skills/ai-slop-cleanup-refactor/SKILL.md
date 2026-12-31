---
name: ai-slop-cleanup-refactor
description: "Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг. MCP: omni-refactor-mcp, omni-gc-mcp."
allowed-tools: "Read, Grep, Glob, omni-refactor-mcp, omni-gc-mcp"
---

# Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг

Категория: Безопасность, Отладка, Качество
Фазы: Review, Release
Активируемые MCP: omni-refactor-mcp, omni-gc-mcp

## Компактная инструкция (Tier 0/1)
[ai-slop-cleanup-refactor] Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг. Активирует MCP: omni-refactor-mcp, omni-gc-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 24: ai-slop-cleanup-refactor
Категория: Безопасность, Отладка, Качество
Назначение: Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг
Триггеры фаз: Review, Release
Сигнатуры ошибок: dbg!(, todo!(
Подключаемые MCP: omni-refactor-mcp, omni-gc-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
