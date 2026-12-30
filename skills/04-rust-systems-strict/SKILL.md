---
id: rust-systems-strict
index: 4
category: "Rust / Win32 / Flutter / Android"
title: "Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Debug, Review]
activates_mcp: [omni-ast-mcp, omni-lsp-mcp, omni-build-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", "Cargo.toml"]
error_signatures: ["E0597", "E0382", "E0502", "clippy::unwrap_used"]
---

# SKILL 04: rust-systems-strict

## Назначение
Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** rust, cargo, clippy, lifetime, borrow, ownership
- **Фазы жизненного цикла:** Implement → Debug → Review
- **Активные файловые маски:** .rs, Cargo.toml
- **Сигнатуры ошибок (Error Signature Trigger):** E0597, E0382, E0502, clippy::unwrap_used

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-ast-mcp`
- `omni-lsp-mcp`
- `omni-build-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
