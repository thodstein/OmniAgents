---
name: visual-golden-regression
description: "Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер. MCP: omni-visual-qa-mcp, omni-image-mcp."
allowed-tools: "Read, Grep, Glob, omni-visual-qa-mcp, omni-image-mcp"
---

# Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер

Категория: Автономный QA и Кросс-репо
Фазы: Verify, Review
Активируемые MCP: omni-visual-qa-mcp, omni-image-mcp

## Компактная инструкция (Tier 0/1)
[visual-golden-regression] Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер. Активирует MCP: omni-visual-qa-mcp, omni-image-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 33: visual-golden-regression
Категория: Автономный QA и Кросс-репо
Назначение: Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер
Триггеры фаз: Verify, Review
Сигнатуры ошибок: DSSIM_EXCEEDED
Подключаемые MCP: omni-visual-qa-mcp, omni-image-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
