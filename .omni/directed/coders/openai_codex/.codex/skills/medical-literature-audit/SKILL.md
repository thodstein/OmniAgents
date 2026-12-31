---
name: medical-literature-audit
description: "Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС. MCP: omni-med-verify-mcp, omni-citation-gate-mcp."
allowed-tools: "Read, Grep, Glob, omni-med-verify-mcp, omni-citation-gate-mcp"
---

# Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС

Категория: Наука и Медицина
Фазы: Explore, Verify
Активируемые MCP: omni-med-verify-mcp, omni-citation-gate-mcp

## Компактная инструкция (Tier 0/1)
[medical-literature-audit] Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС. Активирует MCP: omni-med-verify-mcp, omni-citation-gate-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 37: medical-literature-audit
Категория: Наука и Медицина
Назначение: Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС
Триггеры фаз: Explore, Verify
Сигнатуры ошибок: нет
Подключаемые MCP: omni-med-verify-mcp, omni-citation-gate-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
