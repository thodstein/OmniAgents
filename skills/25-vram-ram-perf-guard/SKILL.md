---
id: vram-ram-perf-guard
index: 25
category: "Безопасность, Отладка, Качество"
title: "Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Verify]
activates_mcp: [omni-perf-mcp, omni-gc-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".toml", ".py", ".rs"]
error_signatures: ["CUDA out of memory", "VRAM_CEILING"]
---

# SKILL 25: vram-ram-perf-guard

## Назначение
Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** vram, rtx, 3060, gpu, oom, ram, memory
- **Фазы жизненного цикла:** Implement → Verify
- **Активные файловые маски:** .toml, .py, .rs
- **Сигнатуры ошибок (Error Signature Trigger):** CUDA out of memory, VRAM_CEILING

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-perf-mcp`
- `omni-gc-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
