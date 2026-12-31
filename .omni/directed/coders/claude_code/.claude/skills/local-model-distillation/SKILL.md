---
name: local-model-distillation
description: "Сбор золотых SFT-трасс и ORPO-пар исправлений от Tier 2 моделей. MCP: omni-distill-mcp, omni-memory-mcp."
allowed-tools: "Read, Grep, Glob, omni-distill-mcp, omni-memory-mcp"
---

# Сбор золотых SFT-трасс и ORPO-пар исправлений от Tier 2 моделей

Категория: Обновления, Архив и Дистилляция
Фазы: Implement, Review
Активируемые MCP: omni-distill-mcp, omni-memory-mcp

## Компактная инструкция (Tier 0/1)
[local-model-distillation] Сбор золотых SFT-трасс и ORPO-пар исправлений от Tier 2 моделей. Активирует MCP: omni-distill-mcp, omni-memory-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 47: local-model-distillation
Категория: Обновления, Архив и Дистилляция
Назначение: Сбор золотых SFT-трасс и ORPO-пар исправлений от Tier 2 моделей
Триггеры фаз: Implement, Review
Сигнатуры ошибок: нет
Подключаемые MCP: omni-distill-mcp, omni-memory-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
