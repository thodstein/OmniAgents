---
id: db-sqlite-migrations-perf
index: 14
category: "Протоколы, БД, Крипто, Поиск"
title: "SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Debug]
activates_mcp: [omni-db-mcp, omni-perf-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".sql", ".rs"]
error_signatures: ["SQLITE_BUSY", "SQLITE_LOCKED"]
---

# SKILL 14: db-sqlite-migrations-perf

## Назначение
SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** sqlite, fts5, sqlite-vec, sql, migration, explain
- **Фазы жизненного цикла:** Implement → Debug
- **Активные файловые маски:** .sql, .rs
- **Сигнатуры ошибок (Error Signature Trigger):** SQLITE_BUSY, SQLITE_LOCKED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-db-mcp`
- `omni-perf-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
