---
name: git-bisect-archaeology
description: "Автоматический git bisect Hunter через gitoxide для поиска регрессий. MCP: omni-git-mcp, omni-build-mcp."
allowed-tools: "Read, Grep, Glob, omni-git-mcp, omni-build-mcp"
---

# Автоматический git bisect Hunter через gitoxide для поиска регрессий

Категория: Безопасность, Отладка, Качество
Фазы: Debug
Активируемые MCP: omni-git-mcp, omni-build-mcp

## Компактная инструкция (Tier 0/1)
[git-bisect-archaeology] Автоматический git bisect Hunter через gitoxide для поиска регрессий. Активирует MCP: omni-git-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 21: git-bisect-archaeology
Категория: Безопасность, Отладка, Качество
Назначение: Автоматический git bisect Hunter через gitoxide для поиска регрессий
Триггеры фаз: Debug
Сигнатуры ошибок: нет
Подключаемые MCP: omni-git-mcp, omni-build-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
