---
name: android-chaos-offline-qa
description: "ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии. MCP: omni-adb-chaos-mcp, omni-android-qa-mcp."
allowed-tools: "Read, Grep, Glob, omni-adb-chaos-mcp, omni-android-qa-mcp"
---

# ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии

Категория: Автономный QA и Кросс-репо
Фазы: Verify
Активируемые MCP: omni-adb-chaos-mcp, omni-android-qa-mcp

## Компактная инструкция (Tier 0/1)
[android-chaos-offline-qa] ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии. Активирует MCP: omni-adb-chaos-mcp, omni-android-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 32: android-chaos-offline-qa
Категория: Автономный QA и Кросс-репо
Назначение: ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии
Триггеры фаз: Verify
Сигнатуры ошибок: ANR in
Подключаемые MCP: omni-adb-chaos-mcp, omni-android-qa-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
