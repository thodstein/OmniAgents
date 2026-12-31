---
name: android-ndk-adb-loop
description: "Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика. MCP: omni-adb-mcp, omni-android-qa-mcp."
allowed-tools: "Read, Grep, Glob, omni-adb-mcp, omni-android-qa-mcp"
---

# Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика

Категория: Rust / Win32 / Flutter / Android
Фазы: Implement, Debug, Verify
Активируемые MCP: omni-adb-mcp, omni-android-qa-mcp

## Компактная инструкция (Tier 0/1)
[android-ndk-adb-loop] Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика. Активирует MCP: omni-adb-mcp, omni-android-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 09: android-ndk-adb-loop
Категория: Rust / Win32 / Flutter / Android
Назначение: Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика
Триггеры фаз: Implement, Debug, Verify
Сигнатуры ошибок: UnsatisfiedLinkError, INSTALL_FAILED
Подключаемые MCP: omni-adb-mcp, omni-android-qa-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
