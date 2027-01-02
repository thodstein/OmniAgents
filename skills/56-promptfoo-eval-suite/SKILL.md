---
id: promptfoo-eval-suite
index: 56
category: "GitHub Экосистема (Skills)"
title: "Детерминированные eval-тесты и контракты API (promptfoo)"
source: github_promptfoo
shadow_eval_passed: true
activates_mcp: [omni-eval-mcp, omni-playwright-a11y-mcp]
---

# SKILL 56: promptfoo-eval-suite

Источник паттерна: `promptfoo/promptfoo`.

## Правила выполнения
1. Для каждого ключевого сценария или эндпоинта сформулируй тест-кейс со строгими утверждениями (`assert`).
2. Проверяй: HTTP-статус, валидность JSON-схемы, время ответа, отсутствие утечек секретов и отсутствие XSS.
3. Экспортируй набор в YAML через QA-рой и прогоняй перед каждым релизом.
4. Критичные падения автоматически переводи в TODO активной сессии.
