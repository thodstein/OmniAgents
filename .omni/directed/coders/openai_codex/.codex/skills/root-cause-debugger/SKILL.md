---
name: root-cause-debugger
description: "Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины. MCP: omni-debug-mcp, omni-repl-mcp, omni-build-mcp."
allowed-tools: "Read, Grep, Glob, omni-debug-mcp, omni-repl-mcp, omni-build-mcp"
---

# Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины

Категория: Безопасность, Отладка, Качество
Фазы: Debug
Активируемые MCP: omni-debug-mcp, omni-repl-mcp, omni-build-mcp

## Компактная инструкция (Tier 0/1)
[root-cause-debugger] Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины. Активирует MCP: omni-debug-mcp, omni-repl-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 20: root-cause-debugger
Категория: Безопасность, Отладка, Качество
Назначение: Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины
Триггеры фаз: Debug
Сигнатуры ошибок: panicked at, Error:
Подключаемые MCP: omni-debug-mcp, omni-repl-mcp, omni-build-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
