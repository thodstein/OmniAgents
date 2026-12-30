---
id: win-crashdump-forensics
index: 6
category: "Rust / Win32 / Flutter / Android"
title: "Анализ Windows crash dumps, PDB-символов и stack trace"
source: core_pack
shadow_eval_passed: true
phases: [Debug]
activates_mcp: [omni-debug-mcp, omni-win-sys-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".dmp", ".rs"]
error_signatures: ["STATUS_ACCESS_VIOLATION", "0xC0000005"]
---

# SKILL 06: win-crashdump-forensics

## Назначение
Анализ Windows crash dumps, PDB-символов и stack trace

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** crash, dump, minidump, pdb, access violation
- **Фазы жизненного цикла:** Debug
- **Активные файловые маски:** .dmp, .rs
- **Сигнатуры ошибок (Error Signature Trigger):** STATUS_ACCESS_VIOLATION, 0xC0000005

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-debug-mcp`
- `omni-win-sys-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
