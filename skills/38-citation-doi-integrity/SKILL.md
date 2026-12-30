---
id: citation-doi-integrity
index: 38
category: "Наука и Медицина"
title: "Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции"
source: core_pack
shadow_eval_passed: true
phases: [Verify, Review]
activates_mcp: [omni-citation-gate-mcp, omni-science-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".md"]
error_signatures: ["FAKE_DOI", "RETRACTED_PAPER"]
---

# SKILL 38: citation-doi-integrity

## Назначение
Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** doi, pmid, citation, retraction, ссылки
- **Фазы жизненного цикла:** Verify → Review
- **Активные файловые маски:** .md
- **Сигнатуры ошибок (Error Signature Trigger):** FAKE_DOI, RETRACTED_PAPER

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-citation-gate-mcp`
- `omni-science-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
