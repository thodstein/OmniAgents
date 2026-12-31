---
name: science-evidence-factcheck
description: "Фактчекинг по PubMed, OpenAlex, Semantic Scholar, arXiv с грейдингом 1A–4. MCP: omni-science-mcp, omni-citation-gate-mcp."
allowed-tools: "Read, Grep, Glob, omni-science-mcp, omni-citation-gate-mcp"
---

# Фактчекинг по PubMed, OpenAlex, Semantic Scholar, arXiv с грейдингом 1A–4

Категория: Наука и Медицина
Фазы: Explore, Verify
Активируемые MCP: omni-science-mcp, omni-citation-gate-mcp

## Компактная инструкция (Tier 0/1)
[science-evidence-factcheck] Фактчекинг по PubMed, OpenAlex, Semantic Scholar, arXiv с грейдингом 1A–4. Активирует MCP: omni-science-mcp, omni-citation-gate-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 36: science-evidence-factcheck
Категория: Наука и Медицина
Назначение: Фактчекинг по PubMed, OpenAlex, Semantic Scholar, arXiv с грейдингом 1A–4
Триггеры фаз: Explore, Verify
Сигнатуры ошибок: нет
Подключаемые MCP: omni-science-mcp, omni-citation-gate-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
