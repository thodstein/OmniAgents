---
name: release-omnimod-factory
description: "Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3. MCP: omni-release-factory-mcp, omni-archive-mcp."
allowed-tools: "Read, Grep, Glob, omni-release-factory-mcp, omni-archive-mcp"
---

# Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3

Категория: 3D, Фото, Видео, Релизы
Фазы: Release
Активируемые MCP: omni-release-factory-mcp, omni-archive-mcp

## Компактная инструкция (Tier 0/1)
[release-omnimod-factory] Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3. Активирует MCP: omni-release-factory-mcp, omni-archive-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 30: release-omnimod-factory
Категория: 3D, Фото, Видео, Релизы
Назначение: Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3
Триггеры фаз: Release
Сигнатуры ошибок: нет
Подключаемые MCP: omni-release-factory-mcp, omni-archive-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
