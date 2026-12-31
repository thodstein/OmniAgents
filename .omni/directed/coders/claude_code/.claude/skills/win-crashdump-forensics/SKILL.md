---
name: win-crashdump-forensics
description: "Анализ Windows crash dumps, PDB-символов и stack trace. MCP: omni-debug-mcp, omni-win-sys-mcp."
allowed-tools: "Read, Grep, Glob, omni-debug-mcp, omni-win-sys-mcp"
---

# Анализ Windows crash dumps, PDB-символов и stack trace

Категория: Rust / Win32 / Flutter / Android
Фазы: Debug
Активируемые MCP: omni-debug-mcp, omni-win-sys-mcp

## Компактная инструкция (Tier 0/1)
[win-crashdump-forensics] Анализ Windows crash dumps, PDB-символов и stack trace. Активирует MCP: omni-debug-mcp, omni-win-sys-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 06: win-crashdump-forensics
Категория: Rust / Win32 / Flutter / Android
Назначение: Анализ Windows crash dumps, PDB-символов и stack trace
Триггеры фаз: Debug
Сигнатуры ошибок: STATUS_ACCESS_VIOLATION, 0xC0000005
Подключаемые MCP: omni-debug-mcp, omni-win-sys-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
