---
name: cross-repo-polyglot-sync
description: "Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом. MCP: omni-git-mcp, omni-fs-mcp, omni-workspace-bridge-mcp."
allowed-tools: "Read, Grep, Glob, omni-git-mcp, omni-fs-mcp, omni-workspace-bridge-mcp"
---

# Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом

Категория: Автономный QA и Кросс-репо
Фазы: Implement, Verify
Активируемые MCP: omni-git-mcp, omni-fs-mcp, omni-workspace-bridge-mcp

## Компактная инструкция (Tier 0/1)
[cross-repo-polyglot-sync] Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом. Активирует MCP: omni-git-mcp, omni-fs-mcp, omni-workspace-bridge-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 35: cross-repo-polyglot-sync
Категория: Автономный QA и Кросс-репо
Назначение: Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом
Триггеры фаз: Implement, Verify
Сигнатуры ошибок: нет
Подключаемые MCP: omni-git-mcp, omni-fs-mcp, omni-workspace-bridge-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
