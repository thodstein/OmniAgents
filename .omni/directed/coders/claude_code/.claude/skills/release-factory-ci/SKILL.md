---
name: release-factory-ci
description: "Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json. MCP: omni-release-factory-mcp, omni-github-mcp, omni-ci-local-mcp."
allowed-tools: "Read, Grep, Glob, omni-release-factory-mcp, omni-github-mcp, omni-ci-local-mcp"
---

# Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json

Категория: Обновления, Архив и Дистилляция
Фазы: Release
Активируемые MCP: omni-release-factory-mcp, omni-github-mcp, omni-ci-local-mcp

## Компактная инструкция (Tier 0/1)
[release-factory-ci] Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json. Активирует MCP: omni-release-factory-mcp, omni-github-mcp, omni-ci-local-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 43: release-factory-ci
Категория: Обновления, Архив и Дистилляция
Назначение: Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json
Триггеры фаз: Release
Сигнатуры ошибок: нет
Подключаемые MCP: omni-release-factory-mcp, omni-github-mcp, omni-ci-local-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
