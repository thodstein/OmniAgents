---
id: win32-session0-services
index: 5
category: "Rust / Win32 / Flutter / Android"
title: "Службы Windows Session 0, Job Objects, Event Viewer и IPC"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Debug]
activates_mcp: [omni-win-sys-mcp, omni-build-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", "win32"]
error_signatures: ["ERROR_ACCESS_DENIED", "Win32"]
---

# SKILL 05: win32-session0-services

## Назначение
Службы Windows Session 0, Job Objects, Event Viewer и IPC

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** win32, session0, windows, service, job object
- **Фазы жизненного цикла:** Implement → Debug
- **Активные файловые маски:** .rs, win32
- **Сигнатуры ошибок (Error Signature Trigger):** ERROR_ACCESS_DENIED, Win32

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-win-sys-mcp`
- `omni-build-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
