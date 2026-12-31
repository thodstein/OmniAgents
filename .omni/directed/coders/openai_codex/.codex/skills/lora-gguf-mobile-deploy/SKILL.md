---
name: lora-gguf-mobile-deploy
description: "Конвертация adapter.gguf, Shadow Exam Gate, --lora и Wi-Fi/iroh OTA на Android. MCP: omni-distill-mcp, omni-eval-mcp, omni-adb-mcp."
allowed-tools: "Read, Grep, Glob, omni-distill-mcp, omni-eval-mcp, omni-adb-mcp"
---

# Конвертация adapter.gguf, Shadow Exam Gate, --lora и Wi-Fi/iroh OTA на Android

Категория: Обновления, Архив и Дистилляция
Фазы: Verify, Release
Активируемые MCP: omni-distill-mcp, omni-eval-mcp, omni-adb-mcp

## Компактная инструкция (Tier 0/1)
[lora-gguf-mobile-deploy] Конвертация adapter.gguf, Shadow Exam Gate, --lora и Wi-Fi/iroh OTA на Android. Активирует MCP: omni-distill-mcp, omni-eval-mcp, omni-adb-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 49: lora-gguf-mobile-deploy
Категория: Обновления, Архив и Дистилляция
Назначение: Конвертация adapter.gguf, Shadow Exam Gate, --lora и Wi-Fi/iroh OTA на Android
Триггеры фаз: Verify, Release
Сигнатуры ошибок: SHADOW_EXAM_FAILED
Подключаемые MCP: omni-distill-mcp, omni-eval-mcp, omni-adb-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
