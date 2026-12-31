---
name: db-sqlite-migrations-perf
description: "SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции. MCP: omni-db-mcp, omni-perf-mcp."
allowed-tools: "Read, Grep, Glob, omni-db-mcp, omni-perf-mcp"
---

# SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции

Категория: Протоколы, БД, Крипто, Поиск
Фазы: Implement, Debug
Активируемые MCP: omni-db-mcp, omni-perf-mcp

## Компактная инструкция (Tier 0/1)
[db-sqlite-migrations-perf] SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции. Активирует MCP: omni-db-mcp, omni-perf-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 14: db-sqlite-migrations-perf
Категория: Протоколы, БД, Крипто, Поиск
Назначение: SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции
Триггеры фаз: Implement, Debug
Сигнатуры ошибок: SQLITE_BUSY, SQLITE_LOCKED
Подключаемые MCP: omni-db-mcp, omni-perf-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
