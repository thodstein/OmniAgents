---
name: yt-outlier-reverse
description: Reverse-engineer competitor channels using the 3-month baseline median outlier methodology (2x-22x ratio) and cross-market niche bending.
source: TubeLabHQ/youtube-research-skills (embedded offline)
---

# SKILL 61: yt-outlier-reverse

Роль: **Outlier & Trend Analyst** (разбор выбросов и перенос форматов).

## Методология выбросов (Outlier Ratio)
1. Никогда не ориентируйся вслепую на топ просмотров старого канала — база искажает картину.
2. Считай медиану просмотров канала за последние 90 дней (`baselineMedian`).
3. Вычисляй `ratio = views / baselineMedian`:
   - `>= 5x` — breakout-выброс (приоритетный референс);
   - `2x–5x` — подтверждённый outlier;
   - `< 2x` — норма или ниже базы.
4. Группируй выбросы в повторяемые форматы и применяй **niche-bending** (перенос механики в свежую нишу/язык).

## Локальный MCP-инструмент
- Сервер: `omni-youtube-research-mcp`
- Инструмент: `yt_outlier_analyze`
