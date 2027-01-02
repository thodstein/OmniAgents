# OmniAgents OS

Полностью автономная локальная среда управления ИИ-агентами, оркестрацией, MCP-инструментами, навыками (`SKILL.md`), IDE-инспектором, сборкой релизов и мобильным пультом.

Проект самодостаточен: фронтенд, сервер, тесты, встроенные локальные MCP-движки, пакеты промпт-шаблонов и 58 навыков находятся прямо внутри репозитория и работают без сторонних репозиториев и облачных ключей (при наличии ключей опционально подключаются внешние LLM и GitHub OAuth).

## Состав проекта

| Каталог / файл | Назначение |
| --- | --- |
| `src/` | React + TypeScript UI (12 вкладок + мобильный клиент), хуки, клиенты API и чистые движки (`src/engine/*`), модульные тесты (`omni_engines.test.ts`). |
| `server.ts`, `server/` | Express + Vite сервер (`port 3000`), GitHub OAuth & Git Data API пуш (`server/githubPush.ts`), remote/mobile bridge (`server/remoteBridgeServer.ts`). |
| `skills/` | 58 папок с реальными `SKILL.md` (архитектура, безопасность, отладка, QA, релизы, дистилляция, MCP). |
| `canonical/` | Канонические конфиги (`AGENTS.core.md`, `tools.lock.toml`, `skill-router.toml`, `sync-policy.toml`, overlays для кодеров и стеков). |
| `scripts/` | CLI-скрипты (`omni-mcp-stdio.mjs`, `verify-offline-bundle.mjs` и утилиты сборки/аудита). |
| `crates/` | 10 Rust-крейтов воркспейса (`Cargo.toml` / `Cargo.lock`) для нативной сборки. |
| `patches/` | 20 patch-overlay файлов (`.patch`). |
| `public/` | PWA-манифест, service worker (`sw.js`) и иконки приложения. |
| `mobile/` | Flutter-клиент для Android (`omni_agents_mobile`). |
| `sidecar/` | Python sidecar для OmniDistill (`omni-distill-trainer`). |
| `distill/`, `archive/` | Локальные манифесты релизов, датасеты, LoRA-артефакты и автоархив версий. |
| `.github/workflows/` | GitHub Actions (`ci-build.yml` и `release.yml`) для проверки, сборки и выпуска релизов. |

## Быстрый старт (локально)

```bash
npm install
npm run dev
```

Сервер запускается на `http://localhost:3000`.

## Проверки и сборка

```bash
npm run lint            # Проверка типов TypeScript (tsc --noEmit)
npm test                # Модульные тесты движков и push-сборки (node:test)
npm run build           # Продакшн-сборка фронтенда (vite build)
npm run verify:offline  # Проверка автономного бандла (skills, patches, встроенные движки)
```

## Переменные окружения (опционально)

Скопируйте `.env.example` в `.env`. Секреты не коммитятся (исключены в `.gitignore` и `server/githubPush.ts`).

- `GEMINI_API_KEY` — опционально, для облачных Gemini-вызовов.
- `GITHUB_TOKEN` или `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` — опционально, для прямого пуша из вкладки «Релизы» через GitHub Git Data API / OAuth.

## Пуш в GitHub и релизы

- **Встроенный прямой пуш (`Releases -> GitHub Direct Push`)**: собирает весь репозиторий (текстовые и бинарные файлы с проверкой BLAKE3, исключая `.env*`, `node_modules/`, `dist/`, `.omni/secrets`), поддерживает Dry-Run с разбивкой по каталогам и фильтром по всем файлам.
- **Git Push Bundle (`.zip`)**: скачивает полный архив проекта вместе с `push-to-github.sh`, `PUSH_INSTRUCTIONS.md` и `MANIFEST_SHA256.txt`.
- **GitHub Actions**: `.github/workflows/ci-build.yml` проверяет сборку и тесты на каждом пуше; `.github/workflows/release.yml` собирает релизный бандл (а опционально по `workflow_dispatch` — дополнительные платформенные цели).
