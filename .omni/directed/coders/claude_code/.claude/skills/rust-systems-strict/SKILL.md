---
name: rust-systems-strict
description: "Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker. MCP: omni-ast-mcp, omni-lsp-mcp, omni-build-mcp."
allowed-tools: "Read, Grep, Glob, omni-ast-mcp, omni-lsp-mcp, omni-build-mcp"
---

# Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker

Категория: Rust / Win32 / Flutter / Android
Фазы: Implement, Debug, Review
Активируемые MCP: omni-ast-mcp, omni-lsp-mcp, omni-build-mcp

## Компактная инструкция (Tier 0/1)
[rust-systems-strict] Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker. Активирует MCP: omni-ast-mcp, omni-lsp-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 04: rust-systems-strict
Категория: Rust / Win32 / Flutter / Android
Назначение: Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker
Триггеры фаз: Implement, Debug, Review
Сигнатуры ошибок: E0597, E0382, E0502, clippy::unwrap_used
Подключаемые MCP: omni-ast-mcp, omni-lsp-mcp, omni-build-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
