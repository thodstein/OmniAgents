---
id: swarm-orchestrator-play
index: 57
category: "GitHub Экосистема (Skills)"
title: "Оркестрация роя: Handoff, Hive, Writer+Judge, Hierarchical"
source: github_openai_swarm_claude_flow
shadow_eval_passed: true
activates_mcp: [omni-swarm-mcp, omni-acp-p2p-mcp]
---

# SKILL 57: swarm-orchestrator-play

Источник паттерна: `openai/swarm` + `claude-flow`.

## Правила выполнения
1. Выбирай топологию по задаче:
   - `handoff` — последовательная передача между ролями (архитектор → кодер → ревьюер).
   - `parallel_hive` — параллельный мозговой штурм и аудит с нескольких ракурсов.
   - `writer_judge` — генерация решения + независимый строгий судья.
   - `hierarchical` — координатор декомпозирует цель и сводит результаты субагентов.
2. Всегда ограничивай `maxHandoffs` против бесконечных петель.
3. Проверяй итоговый индекс согласия (`consensusScore`) и переноси принятые шаги в TODO сессии.
