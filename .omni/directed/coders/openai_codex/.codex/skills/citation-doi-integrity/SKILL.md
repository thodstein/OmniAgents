---
name: citation-doi-integrity
description: "Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции. MCP: omni-citation-gate-mcp, omni-science-mcp."
allowed-tools: "Read, Grep, Glob, omni-citation-gate-mcp, omni-science-mcp"
---

# Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции

Категория: Наука и Медицина
Фазы: Verify, Review
Активируемые MCP: omni-citation-gate-mcp, omni-science-mcp

## Компактная инструкция (Tier 0/1)
[citation-doi-integrity] Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции. Активирует MCP: omni-citation-gate-mcp, omni-science-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 38: citation-doi-integrity
Категория: Наука и Медицина
Назначение: Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции
Триггеры фаз: Verify, Review
Сигнатуры ошибок: FAKE_DOI, RETRACTED_PAPER
Подключаемые MCP: omni-citation-gate-mcp, omni-science-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
