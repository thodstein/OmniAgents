---
id: local-llm-prompt-tuning
index: 26
category: "Безопасность, Отладка, Качество"
title: "Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей"
source: core_pack
shadow_eval_passed: true
phases: [Plan, Implement]
activates_mcp: [omni-promptlab-mcp, omni-distill-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".md", ".toml"]
error_signatures: []
---

# SKILL 26: local-llm-prompt-tuning

## Назначение
Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** local, llama, gguf, prompt, compact, qwen, gemma
- **Фазы жизненного цикла:** Plan → Implement
- **Активные файловые маски:** .md, .toml
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-promptlab-mcp`
- `omni-distill-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
