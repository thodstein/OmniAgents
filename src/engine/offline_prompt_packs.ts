import type { PromptTemplateItem } from './agent_power_features';

/**
 * Fully embedded, offline-ready prompt packs inspired by danielmiessler/fabric & f/prompts.chat.
 * Bundled directly inside the repository so a fresh GitHub build works with ZERO external network.
 */
export const OFFLINE_BUNDLED_PROMPT_PACKS: PromptTemplateItem[] = [
  {
    id: 'gh-fabric-review-code',
    title: 'Fabric: Code Review (Principal Engineer)',
    category: 'review',
    body: 'Выступи в роли Principal Software Engineer. Разбери файл или diff {{target}}:\n1) Критичные баги, гонки и нарушение инвариантов.\n2) Уязвимости безопасности и утечки ресурсов.\n3) Конкретные минимальные патчи с приоритетом (P0/P1/P2).\n4) Что проверить тестами перед мержем.',
    variables: ['target'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
    pinned: true,
    sourceRepo: 'danielmiessler/fabric (embedded)',
  },
  {
    id: 'gh-fabric-analyze-threat-report',
    title: 'Fabric: Threat & Security Analysis',
    category: 'security',
    body: 'Выполни структурированный threat-modeling для {{target}}:\n- Поверхность атаки и границы доверия\n- Векторы SSRF / XSS / Traversal / Injection / утечки секретов\n- Вероятность × импакт для каждого риска\n- Конкретные меры защиты и негативные тесты.',
    variables: ['target'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
    sourceRepo: 'danielmiessler/fabric (embedded)',
  },
  {
    id: 'gh-fabric-write-pull-request',
    title: 'Fabric: Pull Request Summary',
    category: 'review',
    body: 'Составь чистое описание Pull Request по изменениям {{changes}}:\n- **Summary**: 2–3 предложения о сути правок\n- **Key Changes**: короткий список затронутых модулей\n- **Risk & Rollback**: что может пойти не так и как откатить\n- **Verification**: выполненные команды тестов/typecheck/сборки.',
    variables: ['changes'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
    sourceRepo: 'danielmiessler/fabric (embedded)',
  },
  {
    id: 'gh-fabric-improve-prompt',
    title: 'Fabric: Prompt Architect (Improve Prompt)',
    category: 'custom',
    body: 'Перепиши черновой промпт «{{draft}}» в чёткую системную инструкцию:\n- Роль и цель\n- Жёсткие ограничения и анти-паттерны\n- Формат вывода\n- Критерии самопроверки перед ответом.',
    variables: ['draft'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
    sourceRepo: 'danielmiessler/fabric (embedded)',
  },
  {
    id: 'gh-fabric-create-coding-feature',
    title: 'Fabric: Feature Implementation Spec',
    category: 'refactor',
    body: 'Спроектируй и реализуй фичу «{{feature}}» без регрессий:\n1) Инварианты и границы модулей\n2) Минимальный контракт API и типы\n3) Пошаговый план правок + граничные случаи\n4) План проверки (unit-тесты, lint, build).',
    variables: ['feature'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
    sourceRepo: 'danielmiessler/fabric (embedded)',
  },
  {
    id: 'gh-fabric-extract-wisdom',
    title: 'Fabric: Extract Wisdom (Architecture & Logs)',
    category: 'debug',
    body: 'Извлеки главные выводы из лога/документа {{source}}:\n- Корневая причина / ключевой инсайт\n- Принятые решения и компромиссы\n- Скрытые риски\n- 3–5 конкретных следующих действий (TODO).',
    variables: ['source'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
    sourceRepo: 'danielmiessler/fabric (embedded)',
  },
  {
    id: 'gh-promptschat-devs-pack',
    title: 'prompts.chat: Offline Dev Pack (TS/Test/Perf)',
    category: 'testing',
    body: 'Действуй как Senior Full-Stack инженер для задачи {{task}}:\n- Предложи минимальное воспроизводимое решение\n- Покрой критичные ветки детерминированными unit-тестами\n- Убедись в отсутствии внешних зависимостей в рантайме\n- Выведи итог с точными командами проверки.',
    variables: ['task'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
    sourceRepo: 'f/prompts.chat (embedded)',
  },
];
