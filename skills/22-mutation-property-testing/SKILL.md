---
id: mutation-property-testing
index: 22
category: "Безопасность, Отладка, Качество"
title: "Property-based тесты (proptest), мутационное тестирование и Test-Impact"
source: core_pack
shadow_eval_passed: true
phases: [Verify]
activates_mcp: [omni-test-gen-mcp, omni-build-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".test.ts"]
error_signatures: ["test result: FAILED"]
---

# SKILL 22: mutation-property-testing

## Назначение
Property-based тесты (proptest), мутационное тестирование и Test-Impact

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** proptest, mutants, test, impact, nextest, тесты
- **Фазы жизненного цикла:** Verify
- **Активные файловые маски:** .rs, .test.ts
- **Сигнатуры ошибок (Error Signature Trigger):** test result: FAILED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-test-gen-mcp`
- `omni-build-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
