---
name: win32-session0-services
description: "Службы Windows Session 0, Job Objects, Event Viewer и IPC. MCP: omni-win-sys-mcp, omni-build-mcp."
allowed-tools: "Read, Grep, Glob, omni-win-sys-mcp, omni-build-mcp"
---

# Службы Windows Session 0, Job Objects, Event Viewer и IPC

Категория: Rust / Win32 / Flutter / Android
Фазы: Implement, Debug
Активируемые MCP: omni-win-sys-mcp, omni-build-mcp

## Компактная инструкция (Tier 0/1)
[win32-session0-services] Службы Windows Session 0, Job Objects, Event Viewer и IPC. Активирует MCP: omni-win-sys-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 05: win32-session0-services
Категория: Rust / Win32 / Flutter / Android
Назначение: Службы Windows Session 0, Job Objects, Event Viewer и IPC
Триггеры фаз: Implement, Debug
Сигнатуры ошибок: ERROR_ACCESS_DENIED, Win32
Подключаемые MCP: omni-win-sys-mcp, omni-build-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
