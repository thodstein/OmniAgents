---
id: security-redteam-audit
index: 18
category: "Безопасность, Отладка, Качество"
title: "Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate"
source: core_pack
shadow_eval_passed: true
phases: [Review, Verify]
activates_mcp: [omni-sec-mcp, omni-guard-mcp, omni-crypto-audit-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".rs", ".ts"]
error_signatures: ["PrivacyViolation"]
---

# SKILL 18: security-redteam-audit

## Назначение
Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** security, redteam, gitleaks, privacy, audit, безопасность
- **Фазы жизненного цикла:** Review → Verify
- **Активные файловые маски:** .rs, .ts
- **Сигнатуры ошибок (Error Signature Trigger):** PrivacyViolation

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-sec-mcp`
- `omni-guard-mcp`
- `omni-crypto-audit-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
