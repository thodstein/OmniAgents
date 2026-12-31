---
name: local-llm-prompt-tuning
description: "Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей. MCP: omni-promptlab-mcp, omni-distill-mcp."
allowed-tools: "Read, Grep, Glob, omni-promptlab-mcp, omni-distill-mcp"
---

# Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей

Категория: Безопасность, Отладка, Качество
Фазы: Plan, Implement
Активируемые MCP: omni-promptlab-mcp, omni-distill-mcp

## Компактная инструкция (Tier 0/1)
[local-llm-prompt-tuning] Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей. Активирует MCP: omni-promptlab-mcp, omni-distill-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 26: local-llm-prompt-tuning
Категория: Безопасность, Отладка, Качество
Назначение: Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей
Триггеры фаз: Plan, Implement
Сигнатуры ошибок: нет
Подключаемые MCP: omni-promptlab-mcp, omni-distill-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
