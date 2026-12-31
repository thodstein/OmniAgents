---
name: cross-model-reviewer
description: "Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости. MCP: omni-git-mcp, omni-switch-mcp."
allowed-tools: "Read, Grep, Glob, omni-git-mcp, omni-switch-mcp"
---

# Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости

Категория: Безопасность, Отладка, Качество
Фазы: Review
Активируемые MCP: omni-git-mcp, omni-switch-mcp

## Компактная инструкция (Tier 0/1)
[cross-model-reviewer] Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости. Активирует MCP: omni-git-mcp, omni-switch-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 23: cross-model-reviewer
Категория: Безопасность, Отладка, Качество
Назначение: Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости
Триггеры фаз: Review
Сигнатуры ошибок: нет
Подключаемые MCP: omni-git-mcp, omni-switch-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
