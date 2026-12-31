---
name: slides-verbatim-lossless
description: "100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate. MCP: omni-article-ingest-mcp, omni-slides-mcp, omni-typst-mcp."
allowed-tools: "Read, Grep, Glob, omni-article-ingest-mcp, omni-slides-mcp, omni-typst-mcp"
---

# 100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate

Категория: Презентации и Инфографика
Фазы: Implement, Verify
Активируемые MCP: omni-article-ingest-mcp, omni-slides-mcp, omni-typst-mcp

## Компактная инструкция (Tier 0/1)
[slides-verbatim-lossless] 100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate. Активирует MCP: omni-article-ingest-mcp, omni-slides-mcp, omni-typst-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 39: slides-verbatim-lossless
Категория: Презентации и Инфографика
Назначение: 100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate
Триггеры фаз: Implement, Verify
Сигнатуры ошибок: TRUNCATION_DETECTED
Подключаемые MCP: omni-article-ingest-mcp, omni-slides-mcp, omni-typst-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
