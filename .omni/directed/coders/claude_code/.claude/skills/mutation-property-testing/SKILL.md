---
name: mutation-property-testing
description: "Property-based тесты (proptest), мутационное тестирование и Test-Impact. MCP: omni-test-gen-mcp, omni-build-mcp."
allowed-tools: "Read, Grep, Glob, omni-test-gen-mcp, omni-build-mcp"
---

# Property-based тесты (proptest), мутационное тестирование и Test-Impact

Категория: Безопасность, Отладка, Качество
Фазы: Verify
Активируемые MCP: omni-test-gen-mcp, omni-build-mcp

## Компактная инструкция (Tier 0/1)
[mutation-property-testing] Property-based тесты (proptest), мутационное тестирование и Test-Impact. Активирует MCP: omni-test-gen-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 22: mutation-property-testing
Категория: Безопасность, Отладка, Качество
Назначение: Property-based тесты (proptest), мутационное тестирование и Test-Impact
Триггеры фаз: Verify
Сигнатуры ошибок: test result: FAILED
Подключаемые MCP: omni-test-gen-mcp, omni-build-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
