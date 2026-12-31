---
name: archive-version-governance
description: "Автоархивация старых версий бинарей, конфигов, навыков и LoRA в archive/. MCP: omni-archive-mcp, omni-gc-mcp."
allowed-tools: "Read, Grep, Glob, omni-archive-mcp, omni-gc-mcp"
---

# Автоархивация старых версий бинарей, конфигов, навыков и LoRA в archive/

Категория: Обновления, Архив и Дистилляция
Фазы: Release
Активируемые MCP: omni-archive-mcp, omni-gc-mcp

## Компактная инструкция (Tier 0/1)
[archive-version-governance] Автоархивация старых версий бинарей, конфигов, навыков и LoRA в archive/. Активирует MCP: omni-archive-mcp, omni-gc-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 45: archive-version-governance
Категория: Обновления, Архив и Дистилляция
Назначение: Автоархивация старых версий бинарей, конфигов, навыков и LoRA в archive/
Триггеры фаз: Release
Сигнатуры ошибок: нет
Подключаемые MCP: omni-archive-mcp, omni-gc-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
