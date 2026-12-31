---
name: agent-knowledge-curation
description: "Дозапись агентами новых знаний, навыков и доноров через Shadow Eval. MCP: omni-knowledge-write-mcp, omni-eval-mcp."
allowed-tools: "Read, Grep, Glob, omni-knowledge-write-mcp, omni-eval-mcp"
---

# Дозапись агентами новых знаний, навыков и доноров через Shadow Eval

Категория: Обновления, Архив и Дистилляция
Фазы: Review, Release
Активируемые MCP: omni-knowledge-write-mcp, omni-eval-mcp

## Компактная инструкция (Tier 0/1)
[agent-knowledge-curation] Дозапись агентами новых знаний, навыков и доноров через Shadow Eval. Активирует MCP: omni-knowledge-write-mcp, omni-eval-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 46: agent-knowledge-curation
Категория: Обновления, Архив и Дистилляция
Назначение: Дозапись агентами новых знаний, навыков и доноров через Shadow Eval
Триггеры фаз: Review, Release
Сигнатуры ошибок: нет
Подключаемые MCP: omni-knowledge-write-mcp, omni-eval-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
