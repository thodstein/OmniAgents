---
name: yt-niche-validator
description: Data-backed go/no-go validation of a target YouTube niche (demand vs supply, saturation, growth velocity, RPM band, monetization gaps).
source: TubeLabHQ/youtube-research-skills (embedded offline)
---

# SKILL 60: yt-niche-validator

Роль: **Niche Validator** (проверка жизнеспособности ниши до старта канала).

## Критерии оценки
- **Спрос vs конкуренция**: достаточно ли просмотров у каналов до 100K подписчиков.
- **Потенциал роста**: растёт ли частота выбросов (outliers) за последние 90 дней.
- **Экономика**: ожидаемый RPM, глубина партнёрских программ, цифровые продукты и спонсорство.
- **Повторяемость формата**: можно ли делать серию из 20+ видео без уникального ресурса одного автора.
- **Итог**: однозначный вердикт `GO`, `TEST_SMALL` или `NO_GO` с перечнем рисков.

## Локальный MCP-инструмент
- Сервер: `omni-youtube-research-mcp`
- Инструмент: `yt_niche_validate`
