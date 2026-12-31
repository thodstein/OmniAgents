---
name: flutter-rust-bridge-ui
description: "Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация. MCP: omni-lsp-mcp, omni-adb-mcp."
allowed-tools: "Read, Grep, Glob, omni-lsp-mcp, omni-adb-mcp"
---

# Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация

Категория: Rust / Win32 / Flutter / Android
Фазы: Implement, Debug
Активируемые MCP: omni-lsp-mcp, omni-adb-mcp

## Компактная инструкция (Tier 0/1)
[flutter-rust-bridge-ui] Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация. Активирует MCP: omni-lsp-mcp, omni-adb-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 07: flutter-rust-bridge-ui
Категория: Rust / Win32 / Flutter / Android
Назначение: Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация
Триггеры фаз: Implement, Debug
Сигнатуры ошибок: RenderFlex overflow, FrbException
Подключаемые MCP: omni-lsp-mcp, omni-adb-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
