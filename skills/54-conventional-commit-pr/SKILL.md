---
id: conventional-commit-pr
index: 54
category: "GitHub Экосистема (Skills)"
title: "Conventional Commits и генератор PR-описаний"
source: github_anthropics_skills_voltagent
shadow_eval_passed: true
activates_mcp: [omni-git-mcp, omni-github-mcp]
---

# SKILL 54: conventional-commit-pr

Источник паттерна: `anthropics/skills` + `VoltAgent/claude-code-skills`.

## Правила выполнения
1. Изучи `git diff` и сгруппируй изменения в логические атомарные коммиты.
2. Формат сообщения: `<type>(<scope>): <imperative summary>` (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`).
3. Для PR обязательно укажи: **Summary**, **Risk / Breaking Changes**, **Verification Commands** (тесты, typecheck, сборка).
4. Не включай временные файлы, секреты и отладочные артефакты.
