---
id: free-web-research-verify
index: 15
category: "Протоколы, БД, Крипто, Поиск"
title: "Бесплатный мета-поиск (0 ₽) с HTML->Markdown и защитой от injection"
source: core_pack
shadow_eval_passed: true
phases: [Explore, Plan]
activates_mcp: [omni-search-mcp, omni-docs-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".toml"]
error_signatures: []
---

# SKILL 15: free-web-research-verify

## Назначение
Бесплатный мета-поиск (0 ₽) с HTML->Markdown и защитой от injection

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** search, web, research, поиск, searxng
- **Фазы жизненного цикла:** Explore → Plan
- **Активные файловые маски:** .toml
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-search-mcp`
- `omni-docs-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
