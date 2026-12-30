---
id: api-contract-mocking
index: 12
category: "Протоколы, БД, Крипто, Поиск"
title: "Контрактное тестирование HTTP/gRPC/WS и детерминированные моки"
source: core_pack
shadow_eval_passed: true
phases: [Plan, Verify]
activates_mcp: [omni-api-mcp, omni-test-gen-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".proto", ".ts"]
error_signatures: ["429", "503"]
---

# SKILL 12: api-contract-mocking

## Назначение
Контрактное тестирование HTTP/gRPC/WS и детерминированные моки

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** api, grpc, websocket, http, mock, contract
- **Фазы жизненного цикла:** Plan → Verify
- **Активные файловые маски:** .rs, .proto, .ts
- **Сигнатуры ошибок (Error Signature Trigger):** 429, 503

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-api-mcp`
- `omni-test-gen-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
