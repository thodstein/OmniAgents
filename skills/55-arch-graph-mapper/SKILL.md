---
id: arch-graph-mapper
index: 55
category: "GitHub Экосистема (Skills)"
title: "Карта архитектуры и зависимостей модулей (archify)"
source: github_obra_superpowers_archify
shadow_eval_passed: true
activates_mcp: [omni-ast-mcp, omni-memory-graph-mcp, omni-diagram-mcp]
---

# SKILL 55: arch-graph-mapper

Источник паттерна: `obra/superpowers` + `archify` / `Understand-Anything`.

## Правила выполнения
1. Построй карту входных точек, API-маршрутов, UI-модулей и чистых движков.
2. Выяви циклические зависимости, дубли логики и перегруженные файлы.
3. Сохрани ключевые узлы и связи в `omni-memory-graph-mcp` для повторного использования между сессиями.
4. Выдай компактную текстовую или D2-схему с конкретными рекомендациями декомпозиции.
