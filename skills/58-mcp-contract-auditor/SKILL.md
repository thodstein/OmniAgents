---
id: mcp-contract-auditor
index: 58
category: "GitHub Экосистема (Skills)"
title: "Аудит контрактов MCP, схем JSON-RPC и SSRF-безопасности"
source: github_modelcontextprotocol_inspector
shadow_eval_passed: true
activates_mcp: [omni-mcp-inspector-mcp, omni-fetch-md-mcp]
---

# SKILL 58: mcp-contract-auditor

Источник паттерна: `modelcontextprotocol/inspector`.

## Правила выполнения
1. Прогони базовую цепочку `initialize` → `tools/list` → `tools/call` (dry-run).
2. Проверь JSON-схемы аргументов на совместимость с Codex TOML и Gemini CLI (без `$ref` / небезопасных конструкций).
3. Протестируй граничные входы: пустые строки, отсутствующие обязательные поля, traversal путей и SSRF-URL.
4. Зафиксируй задержки ответа и отклонения в отчёте QA-роя.
