---
name: offline-knowledge-packing
description: "Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs. MCP: omni-docs-mcp, omni-archive-mcp."
allowed-tools: "Read, Grep, Glob, omni-docs-mcp, omni-archive-mcp"
---

# Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs

Категория: Протоколы, БД, Крипто, Поиск
Фазы: Explore, Release
Активируемые MCP: omni-docs-mcp, omni-archive-mcp

## Компактная инструкция (Tier 0/1)
[offline-knowledge-packing] Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs. Активирует MCP: omni-docs-mcp, omni-archive-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 17: offline-knowledge-packing
Категория: Протоколы, БД, Крипто, Поиск
Назначение: Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs
Триггеры фаз: Explore, Release
Сигнатуры ошибок: нет
Подключаемые MCP: omni-docs-mcp, omni-archive-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
