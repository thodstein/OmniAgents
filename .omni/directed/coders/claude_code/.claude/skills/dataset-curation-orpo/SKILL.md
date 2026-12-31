---
name: dataset-curation-orpo
description: "Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped. MCP: omni-distill-mcp, omni-sec-mcp."
allowed-tools: "Read, Grep, Glob, omni-distill-mcp, omni-sec-mcp"
---

# Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped

Категория: Обновления, Архив и Дистилляция
Фазы: Verify, Release
Активируемые MCP: omni-distill-mcp, omni-sec-mcp

## Компактная инструкция (Tier 0/1)
[dataset-curation-orpo] Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped. Активирует MCP: omni-distill-mcp, omni-sec-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 48: dataset-curation-orpo
Категория: Обновления, Архив и Дистилляция
Назначение: Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped
Триггеры фаз: Verify, Release
Сигнатуры ошибок: PrivacyViolation
Подключаемые MCP: omni-distill-mcp, omni-sec-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
