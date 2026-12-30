---
id: cross-repo-polyglot-sync
index: 35
category: "Автономный QA и Кросс-репо"
title: "Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Verify]
activates_mcp: [omni-git-mcp, omni-fs-mcp, omni-workspace-bridge-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: ["Cargo.toml", "pubspec.yaml", "package.json"]
error_signatures: []
---

# SKILL 35: cross-repo-polyglot-sync

## Назначение
Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** polyglot, cross-repo, monorepo, sync
- **Фазы жизненного цикла:** Implement → Verify
- **Активные файловые маски:** Cargo.toml, pubspec.yaml, package.json
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-git-mcp`
- `omni-fs-mcp`
- `omni-workspace-bridge-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
