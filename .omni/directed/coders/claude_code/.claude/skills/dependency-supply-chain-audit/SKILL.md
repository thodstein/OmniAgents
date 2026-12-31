---
name: dependency-supply-chain-audit
description: "Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat). MCP: omni-dep-graph-mcp, omni-sec-mcp."
allowed-tools: "Read, Grep, Glob, omni-dep-graph-mcp, omni-sec-mcp"
---

# Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat)

Категория: Безопасность, Отладка, Качество
Фазы: Review, Release
Активируемые MCP: omni-dep-graph-mcp, omni-sec-mcp

## Компактная инструкция (Tier 0/1)
[dependency-supply-chain-audit] Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat). Активирует MCP: omni-dep-graph-mcp, omni-sec-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 19: dependency-supply-chain-audit
Категория: Безопасность, Отладка, Качество
Назначение: Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat)
Триггеры фаз: Review, Release
Сигнатуры ошибок: RUSTSEC
Подключаемые MCP: omni-dep-graph-mcp, omni-sec-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
