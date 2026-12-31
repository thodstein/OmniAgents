---
name: security-redteam-audit
description: "Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate. MCP: omni-sec-mcp, omni-guard-mcp, omni-crypto-audit-mcp."
allowed-tools: "Read, Grep, Glob, omni-sec-mcp, omni-guard-mcp, omni-crypto-audit-mcp"
---

# Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate

Категория: Безопасность, Отладка, Качество
Фазы: Review, Verify
Активируемые MCP: omni-sec-mcp, omni-guard-mcp, omni-crypto-audit-mcp

## Компактная инструкция (Tier 0/1)
[security-redteam-audit] Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate. Активирует MCP: omni-sec-mcp, omni-guard-mcp, omni-crypto-audit-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 18: security-redteam-audit
Категория: Безопасность, Отладка, Качество
Назначение: Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate
Триггеры фаз: Review, Verify
Сигнатуры ошибок: PrivacyViolation
Подключаемые MCP: omni-sec-mcp, omni-guard-mcp, omni-crypto-audit-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
