---
id: protocol-quic-p2p-mcp
index: 11
category: "Протоколы, БД, Крипто, Поиск"
title: "iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP"
source: core_pack
shadow_eval_passed: true
phases: [Plan, Implement]
activates_mcp: [omni-net-diag-mcp, omni-api-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".toml"]
error_signatures: ["ConnectionReset", "MCP_TIMEOUT"]
---

# SKILL 11: protocol-quic-p2p-mcp

## Назначение
iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** quic, iroh, p2p, noise, mcp, acp
- **Фазы жизненного цикла:** Plan → Implement
- **Активные файловые маски:** .rs, .toml
- **Сигнатуры ошибок (Error Signature Trigger):** ConnectionReset, MCP_TIMEOUT

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-net-diag-mcp`
- `omni-api-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
