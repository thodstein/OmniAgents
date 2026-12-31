---
name: upstream-donor-sync
description: "Выборочное/пакетное обновление доноров, Patch-Overlay, Canary и Rollback. MCP: omni-updater-mcp, omni-archive-mcp."
allowed-tools: "Read, Grep, Glob, omni-updater-mcp, omni-archive-mcp"
---

# Выборочное/пакетное обновление доноров, Patch-Overlay, Canary и Rollback

Категория: Обновления, Архив и Дистилляция
Фазы: Release, Verify
Активируемые MCP: omni-updater-mcp, omni-archive-mcp

## Компактная инструкция (Tier 0/1)
[upstream-donor-sync] Выборочное/пакетное обновление доноров, Patch-Overlay, Canary и Rollback. Активирует MCP: omni-updater-mcp, omni-archive-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 44: upstream-donor-sync
Категория: Обновления, Архив и Дистилляция
Назначение: Выборочное/пакетное обновление доноров, Patch-Overlay, Canary и Rollback
Триггеры фаз: Release, Verify
Сигнатуры ошибок: CANARY_SMOKE_FAILED
Подключаемые MCP: omni-updater-mcp, omni-archive-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
