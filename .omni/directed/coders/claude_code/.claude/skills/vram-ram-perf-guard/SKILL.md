---
name: vram-ram-perf-guard
description: "Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка. MCP: omni-perf-mcp, omni-gc-mcp."
allowed-tools: "Read, Grep, Glob, omni-perf-mcp, omni-gc-mcp"
---

# Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка

Категория: Безопасность, Отладка, Качество
Фазы: Implement, Verify
Активируемые MCP: omni-perf-mcp, omni-gc-mcp

## Компактная инструкция (Tier 0/1)
[vram-ram-perf-guard] Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка. Активирует MCP: omni-perf-mcp, omni-gc-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 25: vram-ram-perf-guard
Категория: Безопасность, Отладка, Качество
Назначение: Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка
Триггеры фаз: Implement, Verify
Сигнатуры ошибок: CUDA out of memory, VRAM_CEILING
Подключаемые MCP: omni-perf-mcp, omni-gc-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
