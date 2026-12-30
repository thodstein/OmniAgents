---
id: crypto-sqlcipher-zeroize
index: 13
category: "Протоколы, БД, Крипто, Поиск"
title: "Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Review]
activates_mcp: [omni-crypto-audit-mcp, omni-sec-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".sql"]
error_signatures: ["SQLITE_NOTADB", "ZEROIZE_LEAK"]
---

# SKILL 13: crypto-sqlcipher-zeroize

## Назначение
Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** crypto, sqlcipher, zeroize, hkdf, blake3, encryption, крипто
- **Фазы жизненного цикла:** Implement → Review
- **Активные файловые маски:** .rs, .sql
- **Сигнатуры ошибок (Error Signature Trigger):** SQLITE_NOTADB, ZEROIZE_LEAK

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-crypto-audit-mcp`
- `omni-sec-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
