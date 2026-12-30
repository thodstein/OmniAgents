---
id: dependency-supply-chain-audit
index: 19
category: "Безопасность, Отладка, Качество"
title: "Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat)"
source: core_pack
shadow_eval_passed: true
phases: [Review, Release]
activates_mcp: [omni-dep-graph-mcp, omni-sec-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: ["Cargo.toml", "Cargo.lock", "package.json"]
error_signatures: ["RUSTSEC"]
---

# SKILL 19: dependency-supply-chain-audit

## Назначение
Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat)

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** cve, cargo-deny, supply-chain, dependencies, bloat
- **Фазы жизненного цикла:** Review → Release
- **Активные файловые маски:** Cargo.toml, Cargo.lock, package.json
- **Сигнатуры ошибок (Error Signature Trigger):** RUSTSEC

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-dep-graph-mcp`
- `omni-sec-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
