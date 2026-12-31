---
name: model-migration-retrain
description: "Model-Swap Re-Compile: перенос .omnidistill.zst на новую локальную модель в 1 клик. MCP: omni-distill-mcp, omni-eval-mcp."
allowed-tools: "Read, Grep, Glob, omni-distill-mcp, omni-eval-mcp"
---

# Model-Swap Re-Compile: перенос .omnidistill.zst на новую локальную модель в 1 клик

Категория: Обновления, Архив и Дистилляция
Фазы: Release, Implement
Активируемые MCP: omni-distill-mcp, omni-eval-mcp

## Компактная инструкция (Tier 0/1)
[model-migration-retrain] Model-Swap Re-Compile: перенос .omnidistill.zst на новую локальную модель в 1 клик. Активирует MCP: omni-distill-mcp, omni-eval-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 50: model-migration-retrain
Категория: Обновления, Архив и Дистилляция
Назначение: Model-Swap Re-Compile: перенос .omnidistill.zst на новую локальную модель в 1 клик
Триггеры фаз: Release, Implement
Сигнатуры ошибок: нет
Подключаемые MCP: omni-distill-mcp, omni-eval-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
