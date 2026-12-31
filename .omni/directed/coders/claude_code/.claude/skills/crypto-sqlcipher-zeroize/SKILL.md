---
name: crypto-sqlcipher-zeroize
description: "Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3. MCP: omni-crypto-audit-mcp, omni-sec-mcp."
allowed-tools: "Read, Grep, Glob, omni-crypto-audit-mcp, omni-sec-mcp"
---

# Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3

Категория: Протоколы, БД, Крипто, Поиск
Фазы: Implement, Review
Активируемые MCP: omni-crypto-audit-mcp, omni-sec-mcp

## Компактная инструкция (Tier 0/1)
[crypto-sqlcipher-zeroize] Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3. Активирует MCP: omni-crypto-audit-mcp, omni-sec-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 13: crypto-sqlcipher-zeroize
Категория: Протоколы, БД, Крипто, Поиск
Назначение: Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3
Триггеры фаз: Implement, Review
Сигнатуры ошибок: SQLITE_NOTADB, ZEROIZE_LEAK
Подключаемые MCP: omni-crypto-audit-mcp, omni-sec-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
