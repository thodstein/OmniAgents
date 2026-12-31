---
name: adb-perf-battery-audit
description: "Профилирование dumpsys gfxinfo, jank frames и батареи на Android. MCP: omni-adb-mcp, omni-perf-mcp."
allowed-tools: "Read, Grep, Glob, omni-adb-mcp, omni-perf-mcp"
---

# Профилирование dumpsys gfxinfo, jank frames и батареи на Android

Категория: Rust / Win32 / Flutter / Android
Фазы: Verify, Review
Активируемые MCP: omni-adb-mcp, omni-perf-mcp

## Компактная инструкция (Tier 0/1)
[adb-perf-battery-audit] Профилирование dumpsys gfxinfo, jank frames и батареи на Android. Активирует MCP: omni-adb-mcp, omni-perf-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 10: adb-perf-battery-audit
Категория: Rust / Win32 / Flutter / Android
Назначение: Профилирование dumpsys gfxinfo, jank frames и батареи на Android
Триггеры фаз: Verify, Review
Сигнатуры ошибок: Choreographer: Skipped
Подключаемые MCP: omni-adb-mcp, omni-perf-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
