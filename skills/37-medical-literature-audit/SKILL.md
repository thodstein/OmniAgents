---
id: medical-literature-audit
index: 37
category: "Наука и Медицина"
title: "Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС"
source: core_pack
shadow_eval_passed: true
phases: [Explore, Verify]
activates_mcp: [omni-med-verify-mcp, omni-citation-gate-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".md"]
error_signatures: []
---

# SKILL 37: medical-literature-audit

## Назначение
Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** medical, clinical, cochrane, openfda, медицина
- **Фазы жизненного цикла:** Explore → Verify
- **Активные файловые маски:** .md
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-med-verify-mcp`
- `omni-citation-gate-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
