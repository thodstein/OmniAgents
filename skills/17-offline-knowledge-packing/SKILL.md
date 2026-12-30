---
id: offline-knowledge-packing
index: 17
category: "Протоколы, БД, Крипто, Поиск"
title: "Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs"
source: core_pack
shadow_eval_passed: true
phases: [Explore, Release]
activates_mcp: [omni-docs-mcp, omni-archive-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: ["Cargo.lock", "pubspec.lock"]
error_signatures: []
---

# SKILL 17: offline-knowledge-packing

## Назначение
Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** offline, docs, context7, tantivy, zstd, lock
- **Фазы жизненного цикла:** Explore → Release
- **Активные файловые маски:** Cargo.lock, pubspec.lock
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-docs-mcp`
- `omni-archive-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
