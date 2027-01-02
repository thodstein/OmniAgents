export type LifecyclePhase =
  | 'Explore'
  | 'Plan'
  | 'Implement'
  | 'Debug'
  | 'Verify'
  | 'Review'
  | 'Release';

export type CoderTier = 'Tier0Local' | 'Tier1Fast' | 'Tier2Frontier';

export interface SkillDefinition {
  id: string;
  index: number;
  category: string;
  title: string;
  summary: string;
  keywords: string[];
  fileGlobs: string[];
  errorSignatures: string[];
  phases: LifecyclePhase[];
  activatesMcp: string[];
  requires: string[];
  conflictsWith: string[];
  compactBody: string;
  fullBody: string;
  source: 'core_pack' | 'agent_authored';
  shadowEvalPassed: boolean;
}

export interface McpServerDefinition {
  id: string;
  domainId: number;
  domainName: string;
  contour: 1 | 2;
  stack: string;
  capabilities: string;
  tools: string[];
  transport?: 'builtin' | 'streamable-http' | 'stdio';
  endpointUrl?: string;
  command?: string;
  args?: string[];
  cwd?: string;
  authEnvKey?: string;
  isExternal?: boolean;
  lastProbeOk?: boolean;
  lastProbeAt?: string;
  lastLatencyMs?: number;
  lastProbeError?: string;
  protocolVersion?: string;
}

export interface AutonomyFeature {
  id: number;
  group: string;
  title: string;
  description: string;
  targetTab: string;
}

export interface DonorToolRecord {
  id: string;
  domain: string;
  domainLabel: string;
  upstreamRepo: string;
  contour: 1 | 2;
  integration: string;
  whatWeTake: string;
  pinnedVersion: string;
  upstreamLatest: string;
  customPatches: string[];
  smokeTestCmd: string;
  blake3: string;
  status: 'up_to_date' | 'update_available' | 'rolled_back';
  lastCheckedAt: string;
}

export interface CoderPlatformDefinition {
  id: string;
  name: string;
  connectionMode: string;
  configFiles: string[];
  adaptationSummary: string;
  tier: CoderTier;
  maxRuleBytes?: number;
  maxSkills?: number;
}

// Complete 50 SKILL.md Core Pack (exact 1-50 from Spec v8.1 Section 4)
const RAW_SKILLS: Array<[number, string, string, string, string[], string[], string[], LifecyclePhase[], string[]]> = [
  // 1-3 Architecture & Hygiene
  [1, 'arch-spec-to-contract', 'Архитектура и гигиена', 'Трансляция ТЗ в строгий Contract Freeze, трейты и схемы', ['spec', 'contract', 'architecture', 'schema', 'тз', 'контракт'], ['Cargo.toml', 'schema', '.md'], [], ['Explore', 'Plan'], ['omni-spec-mcp', 'omni-ast-mcp']],
  [2, 'spec-traceability-guard', 'Архитектура и гигиена', 'Трассировка требований [REQ-ID] через tracey без потерь', ['tracey', 'req-id', 'traceability', 'требования'], ['.rs', '.md'], ['REQ-MISSING'], ['Plan', 'Verify', 'Review'], ['omni-spec-mcp', 'omni-fs-mcp']],
  [3, 'token-context-hygiene', 'Архитектура и гигиена', '8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill)', ['token', 'context', 'skeleton', 'rtk', 'spill', 'экономия'], ['.rs', '.ts'], [], ['Explore', 'Plan', 'Implement'], ['omni-ast-mcp', 'omni-memory-mcp']],

  // 4-10 Rust / Win32 / Flutter / Android
  [4, 'rust-systems-strict', 'Rust / Win32 / Flutter / Android', 'Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker', ['rust', 'cargo', 'clippy', 'lifetime', 'borrow', 'ownership'], ['.rs', 'Cargo.toml'], ['E0597', 'E0382', 'E0502', 'clippy::unwrap_used'], ['Implement', 'Debug', 'Review'], ['omni-ast-mcp', 'omni-lsp-mcp', 'omni-build-mcp']],
  [5, 'win32-session0-services', 'Rust / Win32 / Flutter / Android', 'Службы Windows Session 0, Job Objects, Event Viewer и IPC', ['win32', 'session0', 'windows', 'service', 'job object'], ['.rs', 'win32'], ['ERROR_ACCESS_DENIED', 'Win32'], ['Implement', 'Debug'], ['omni-win-sys-mcp', 'omni-build-mcp']],
  [6, 'win-crashdump-forensics', 'Rust / Win32 / Flutter / Android', 'Анализ Windows crash dumps, PDB-символов и stack trace', ['crash', 'dump', 'minidump', 'pdb', 'access violation'], ['.dmp', '.rs'], ['STATUS_ACCESS_VIOLATION', '0xC0000005'], ['Debug'], ['omni-debug-mcp', 'omni-win-sys-mcp']],
  [7, 'flutter-rust-bridge-ui', 'Rust / Win32 / Flutter / Android', 'Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация', ['flutter', 'dart', 'frb', 'impeller', 'widget', 'apk'], ['.dart', 'pubspec.yaml'], ['RenderFlex overflow', 'FrbException'], ['Implement', 'Debug'], ['omni-lsp-mcp', 'omni-adb-mcp']],
  [8, 'ui-design-system-wcag', 'Rust / Win32 / Flutter / Android', 'Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика', ['wcag', 'contrast', 'theme', 'ui', 'design', 'дизайн'], ['.dart', '.tsx', '.css'], ['WCAG_FAIL'], ['Plan', 'Implement', 'Review'], ['omni-design-mcp', 'omni-visual-qa-mcp']],
  [9, 'android-ndk-adb-loop', 'Rust / Win32 / Flutter / Android', 'Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика', ['android', 'ndk', 'adb', 'arm64', 'logcat', 'apk'], ['.dart', 'build.gradle', '.rs'], ['UnsatisfiedLinkError', 'INSTALL_FAILED'], ['Implement', 'Debug', 'Verify'], ['omni-adb-mcp', 'omni-android-qa-mcp']],
  [10, 'adb-perf-battery-audit', 'Rust / Win32 / Flutter / Android', 'Профилирование dumpsys gfxinfo, jank frames и батареи на Android', ['gfxinfo', 'jank', 'battery', 'perf', 'android'], ['.dart'], ['Choreographer: Skipped'], ['Verify', 'Review'], ['omni-adb-mcp', 'omni-perf-mcp']],

  // 11-17 Protocols, DB, Crypto, Search, Browser
  [11, 'protocol-quic-p2p-mcp', 'Протоколы, БД, Крипто, Поиск', 'iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP', ['quic', 'iroh', 'p2p', 'noise', 'mcp', 'acp'], ['.rs', '.toml'], ['ConnectionReset', 'MCP_TIMEOUT'], ['Plan', 'Implement'], ['omni-net-diag-mcp', 'omni-api-mcp']],
  [12, 'api-contract-mocking', 'Протоколы, БД, Крипто, Поиск', 'Контрактное тестирование HTTP/gRPC/WS и детерминированные моки', ['api', 'grpc', 'websocket', 'http', 'mock', 'contract'], ['.rs', '.proto', '.ts'], ['429', '503'], ['Plan', 'Verify'], ['omni-api-mcp', 'omni-test-gen-mcp']],
  [13, 'crypto-sqlcipher-zeroize', 'Протоколы, БД, Крипто, Поиск', 'Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3', ['crypto', 'sqlcipher', 'zeroize', 'hkdf', 'blake3', 'encryption', 'крипто'], ['.rs', '.sql'], ['SQLITE_NOTADB', 'ZEROIZE_LEAK'], ['Implement', 'Review'], ['omni-crypto-audit-mcp', 'omni-sec-mcp']],
  [14, 'db-sqlite-migrations-perf', 'Протоколы, БД, Крипто, Поиск', 'SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции', ['sqlite', 'fts5', 'sqlite-vec', 'sql', 'migration', 'explain'], ['.sql', '.rs'], ['SQLITE_BUSY', 'SQLITE_LOCKED'], ['Implement', 'Debug'], ['omni-db-mcp', 'omni-perf-mcp']],
  [15, 'free-web-research-verify', 'Протоколы, БД, Крипто, Поиск', 'Бесплатный мета-поиск (0 ₽) с HTML->Markdown и защитой от injection', ['search', 'web', 'research', 'поиск', 'searxng'], ['.toml'], [], ['Explore', 'Plan'], ['omni-search-mcp', 'omni-docs-mcp']],
  [16, 'browser-cdp-automation', 'Протоколы, БД, Крипто, Поиск', 'Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR', ['browser', 'cdp', 'chromiumoxide', 'axtree', 'som', 'браузер'], ['.rs'], ['CDP_DETACHED'], ['Explore', 'Verify'], ['omni-browser-mcp', 'omni-visual-qa-mcp']],
  [17, 'offline-knowledge-packing', 'Протоколы, БД, Крипто, Поиск', 'Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs', ['offline', 'docs', 'context7', 'tantivy', 'zstd', 'lock'], ['Cargo.lock', 'pubspec.lock'], [], ['Explore', 'Release'], ['omni-docs-mcp', 'omni-archive-mcp']],

  // 18-26 Security, Debug, Quality, Perf
  [18, 'security-redteam-audit', 'Безопасность, Отладка, Качество', 'Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate', ['security', 'redteam', 'gitleaks', 'privacy', 'audit', 'безопасность'], ['.rs', '.ts'], ['PrivacyViolation'], ['Review', 'Verify'], ['omni-sec-mcp', 'omni-guard-mcp', 'omni-crypto-audit-mcp']],
  [19, 'dependency-supply-chain-audit', 'Безопасность, Отладка, Качество', 'Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat)', ['cve', 'cargo-deny', 'supply-chain', 'dependencies', 'bloat'], ['Cargo.toml', 'Cargo.lock', 'package.json'], ['RUSTSEC'], ['Review', 'Release'], ['omni-dep-graph-mcp', 'omni-sec-mcp']],
  [20, 'root-cause-debugger', 'Безопасность, Отладка, Качество', 'Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины', ['debug', 'bug', 'repro', 'panic', 'отладка', 'ошибка'], ['.rs', '.ts', '.dart'], ['panicked at', 'Error:'], ['Debug'], ['omni-debug-mcp', 'omni-repl-mcp', 'omni-build-mcp']],
  [21, 'git-bisect-archaeology', 'Безопасность, Отладка, Качество', 'Автоматический git bisect Hunter через gitoxide для поиска регрессий', ['bisect', 'regression', 'git', 'history', 'commit'], ['.git'], [], ['Debug'], ['omni-git-mcp', 'omni-build-mcp']],
  [22, 'mutation-property-testing', 'Безопасность, Отладка, Качество', 'Property-based тесты (proptest), мутационное тестирование и Test-Impact', ['proptest', 'mutants', 'test', 'impact', 'nextest', 'тесты'], ['.rs', '.test.ts'], ['test result: FAILED'], ['Verify'], ['omni-test-gen-mcp', 'omni-build-mcp']],
  [23, 'cross-model-reviewer', 'Безопасность, Отладка, Качество', 'Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости', ['review', 'best-of-n', 'swarm', 'diff', 'ревью'], ['.rs', '.ts'], [], ['Review'], ['omni-git-mcp', 'omni-switch-mcp']],
  [24, 'ai-slop-cleanup-refactor', 'Безопасность, Отладка, Качество', 'Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг', ['slop', 'cleanup', 'refactor', 'ast-grep', 'gc'], ['.rs', '.ts'], ['dbg!(', 'todo!('], ['Review', 'Release'], ['omni-refactor-mcp', 'omni-gc-mcp']],
  [25, 'vram-ram-perf-guard', 'Безопасность, Отладка, Качество', 'Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка', ['vram', 'rtx', '3060', 'gpu', 'oom', 'ram', 'memory'], ['.toml', '.py', '.rs'], ['CUDA out of memory', 'VRAM_CEILING'], ['Implement', 'Verify'], ['omni-perf-mcp', 'omni-gc-mcp']],
  [26, 'local-llm-prompt-tuning', 'Безопасность, Отладка, Качество', 'Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей', ['local', 'llama', 'gguf', 'prompt', 'compact', 'qwen', 'gemma'], ['.md', '.toml'], [], ['Plan', 'Implement'], ['omni-promptlab-mcp', 'omni-distill-mcp']],

  // 27-30 3D, Photo, Video, Releases
  [27, 'media-3d-cad-mesh-qa', '3D, Фото, Видео, Релизы', 'B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android', ['3d', 'cad', 'glb', 'gltf', 'meshopt', 'truck'], ['.glb', '.gltf', '.step'], [], ['Implement', 'Verify'], ['omni-3d-cad-mcp', 'omni-3d-kit-mcp']],
  [28, 'media-blender-vlm-loop', '3D, Фото, Видео, Релизы', 'Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM', ['blender', 'turntable', 'wireframe', 'vlm', '3d'], ['.blend', '.glb'], [], ['Implement', 'Verify'], ['omni-blender-mcp', 'omni-visual-qa-mcp']],
  [29, 'media-photo-video-nvenc', '3D, Фото, Видео, Релизы', 'FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper', ['ffmpeg', 'nvenc', 'video', 'audio', 'comfyui', 'resvg', 'видео'], ['.mp4', '.wav', '.svg'], ['NVENC', 'h264_nvenc'], ['Implement', 'Verify'], ['omni-ffmpeg-mcp', 'omni-image-mcp', 'omni-audio-mcp', 'omni-comfyui-mcp']],
  [30, 'release-omnimod-factory', '3D, Фото, Видео, Релизы', 'Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3', ['omnimod', 'package', 'release', 'hub'], ['.omnimod', 'Cargo.toml'], [], ['Release'], ['omni-release-factory-mcp', 'omni-archive-mcp']],

  // 31-35 Autonomous QA & Cross-Repo
  [31, 'windows-uia-desktop-qa', 'Автономный QA и Кросс-репо', 'Автономное UI-тестирование Windows через uiautomation-rs и xcap', ['uia', 'windows', 'desktop', 'xcap', 'qa'], ['.rs'], [], ['Verify'], ['omni-uia-win-mcp', 'omni-visual-qa-mcp']],
  [32, 'android-chaos-offline-qa', 'Автономный QA и Кросс-репо', 'ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии', ['chaos', 'scrcpy', 'maestro', 'offline', 'android'], ['.yaml', '.dart'], ['ANR in'], ['Verify'], ['omni-adb-chaos-mcp', 'omni-android-qa-mcp']],
  [33, 'visual-golden-regression', 'Автономный QA и Кросс-репо', 'Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер', ['dssim', 'ssim', 'golden', 'visual', 'screenshot'], ['.png', '.webp'], ['DSSIM_EXCEEDED'], ['Verify', 'Review'], ['omni-visual-qa-mcp', 'omni-image-mcp']],
  [34, 'fuzz-chaos-resilience', 'Автономный QA и Кросс-репо', 'Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit', ['fuzz', 'bolero', 'insta', 'deadlock', 'tokio'], ['.rs'], ['TOKIO_DEADLOCK'], ['Verify', 'Debug'], ['omni-fuzz-mcp', 'omni-chaos-mcp', 'omni-async-trace-mcp']],
  [35, 'cross-repo-polyglot-sync', 'Автономный QA и Кросс-репо', 'Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом', ['polyglot', 'cross-repo', 'monorepo', 'sync'], ['Cargo.toml', 'pubspec.yaml', 'package.json'], [], ['Implement', 'Verify'], ['omni-git-mcp', 'omni-fs-mcp', 'omni-workspace-bridge-mcp']],

  // 36-38 Science & Medicine
  [36, 'science-evidence-factcheck', 'Наука и Медицина', 'Фактчекинг по PubMed, OpenAlex, Semantic Scholar, arXiv с грейдингом 1A–4', ['science', 'pubmed', 'openalex', 'arxiv', 'evidence', 'наука'], ['.md'], [], ['Explore', 'Verify'], ['omni-science-mcp', 'omni-citation-gate-mcp']],
  [37, 'medical-literature-audit', 'Наука и Медицина', 'Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС', ['medical', 'clinical', 'cochrane', 'openfda', 'медицина'], ['.md'], [], ['Explore', 'Verify'], ['omni-med-verify-mcp', 'omni-citation-gate-mcp']],
  [38, 'citation-doi-integrity', 'Наука и Медицина', 'Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции', ['doi', 'pmid', 'citation', 'retraction', 'ссылки'], ['.md'], ['FAKE_DOI', 'RETRACTED_PAPER'], ['Verify', 'Review'], ['omni-citation-gate-mcp', 'omni-science-mcp']],

  // 39-42 Presentations & Infographics
  [39, 'slides-verbatim-lossless', 'Презентации и Инфографика', '100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate', ['slides', 'verbatim', 'pptx', 'презентация', 'дословно', 'статья'], ['.pptx', '.typ', '.md'], ['TRUNCATION_DETECTED'], ['Implement', 'Verify'], ['omni-article-ingest-mcp', 'omni-slides-mcp', 'omni-typst-mcp']],
  [40, 'slides-executive-storytelling', 'Презентации и Инфографика', 'Сокращённый Executive-режим презентаций с тезисами и Speaker Notes', ['executive', 'deck', 'storytelling', 'speaker notes', 'слайды'], ['.pptx', '.typ'], [], ['Plan', 'Implement'], ['omni-slides-mcp', 'omni-briefing-mcp']],
  [41, 'slides-visual-bg-wcag', 'Презентации и Инфографика', 'Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA', ['scrim', 'background', 'wcag', 'luminance', 'фон', 'слайд'], ['.pptx', '.png'], ['LOW_CONTRAST'], ['Implement', 'Verify'], ['omni-slides-mcp', 'omni-design-mcp', 'omni-visual-qa-mcp']],
  [42, 'diagram-chart-visualizer', 'Презентации и Инфографика', 'Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG', ['diagram', 'd2', 'svg', 'chart', 'инфографика', 'схема'], ['.d2', '.svg'], [], ['Plan', 'Implement'], ['omni-diagram-mcp', 'omni-image-mcp']],

  // 43-50 Updates, Archive, Knowledge & Model Distillation
  [43, 'release-factory-ci', 'Обновления, Архив и Дистилляция', 'Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json', ['release', 'workflow_dispatch', 'github', 'ci', 'релиз', 'latest.json'], ['.github/workflows/release.yml'], [], ['Release'], ['omni-release-factory-mcp', 'omni-github-mcp', 'omni-ci-local-mcp']],
  [44, 'upstream-donor-sync', 'Обновления, Архив и Дистилляция', 'Выборочное/пакетное обновление доноров, Patch-Overlay, Canary и Rollback', ['donor', 'upstream', 'patch', 'rollback', 'донор', 'обновление'], ['tools.lock.toml', '.patch'], ['CANARY_SMOKE_FAILED'], ['Release', 'Verify'], ['omni-updater-mcp', 'omni-archive-mcp']],
  [45, 'archive-version-governance', 'Обновления, Архив и Дистилляция', 'Автоархивация старых версий бинарей, конфигов, навыков и LoRA в archive/', ['archive', 'version', 'rollback', 'blake3', 'архив'], ['archive/'], [], ['Release'], ['omni-archive-mcp', 'omni-gc-mcp']],
  [46, 'agent-knowledge-curation', 'Обновления, Архив и Дистилляция', 'Дозапись агентами новых знаний, навыков и доноров через Shadow Eval', ['knowledge', 'skill', 'curation', 'shadow eval', 'знания'], ['SKILL.md'], [], ['Review', 'Release'], ['omni-knowledge-write-mcp', 'omni-eval-mcp']],
  [47, 'local-model-distillation', 'Обновления, Архив и Дистилляция', 'Сбор золотых SFT-трасс и ORPO-пар исправлений от Tier 2 моделей', ['distill', 'sft', 'orpo', 'dpo', 'lora', 'обучение', 'дистилляция'], ['omni-distill.toml', '.omnidistill.zst'], [], ['Implement', 'Review'], ['omni-distill-mcp', 'omni-memory-mcp']],
  [48, 'dataset-curation-orpo', 'Обновления, Архив и Дистилляция', 'Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped', ['dataset', 'replay', 'dedup', 'airgapped', 'датасет'], ['.omnidistill.zst'], ['PrivacyViolation'], ['Verify', 'Release'], ['omni-distill-mcp', 'omni-sec-mcp']],
  [49, 'lora-gguf-mobile-deploy', 'Обновления, Архив и Дистилляция', 'Конвертация adapter.gguf, Shadow Exam Gate, --lora и Wi-Fi/iroh OTA на Android', ['gguf', 'lora', 'ota', 'shadow exam', 'q4_k_m', 'android'], ['.gguf'], ['SHADOW_EXAM_FAILED'], ['Verify', 'Release'], ['omni-distill-mcp', 'omni-eval-mcp', 'omni-adb-mcp']],
  [50, 'model-migration-retrain', 'Обновления, Архив и Дистилляция', 'Model-Swap Re-Compile: перенос .omnidistill.zst на новую локальную модель в 1 клик', ['migration', 'retrain', 'template', 'qwen', 'gemma', 'llama', 'deepseek', 'перенос'], ['.omnidistill.zst'], [], ['Release', 'Implement'], ['omni-distill-mcp', 'omni-eval-mcp']],
];

export const CORE_SKILLS_50: SkillDefinition[] = RAW_SKILLS.map(
  ([index, id, category, title, keywords, fileGlobs, errorSignatures, phases, activatesMcp]) => ({
    id,
    index,
    category,
    title,
    summary: title,
    keywords,
    fileGlobs,
    errorSignatures,
    phases,
    activatesMcp,
    requires: index > 3 ? ['token-context-hygiene'] : [],
    conflictsWith: id === 'slides-verbatim-lossless' ? ['slides-executive-storytelling'] : id === 'slides-executive-storytelling' ? ['slides-verbatim-lossless'] : [],
    compactBody: `[${id}] ${title}. Активирует MCP: ${activatesMcp.join(', ')}. Соблюдать PrivacyGate и Zero-Unwrap.`,
    fullBody: `# SKILL ${String(index).padStart(2, '0')}: ${id}\nКатегория: ${category}\nНазначение: ${title}\nТриггеры фаз: ${phases.join(', ')}\nСигнатуры ошибок: ${errorSignatures.length ? errorSignatures.join(', ') : 'нет'}\nПодключаемые MCP: ${activatesMcp.join(', ')}\nПравило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.`,
    source: 'core_pack',
    shadowEvalPassed: true,
  }),
);

// Complete 72 MCP Servers across all 10 Domains (exact Spec v8.1 Section 7)
export const MCP_SERVERS_72: McpServerDefinition[] = [
  // Domain 1: Code, AST, LSP, Spec (5)
  { id: 'omni-ast-mcp', domainId: 1, domainName: 'Код, AST, LSP, ТЗ', contour: 1, stack: 'Rust (К1)', capabilities: 'tree-sitter + ruskel .skeleton, replace_symbol_body', tools: ['generate_skeleton', 'replace_symbol_body', 'list_ast_symbols'] },
  { id: 'omni-lsp-mcp', domainId: 1, domainName: 'Код, AST, LSP, ТЗ', contour: 1, stack: 'Rust (К1)', capabilities: 'rust-analyzer / dart / clangd диагностика и go-to-def', tools: ['lsp_diagnostics', 'lsp_definition', 'lsp_references'] },
  { id: 'omni-refactor-mcp', domainId: 1, domainName: 'Код, AST, LSP, ТЗ', contour: 1, stack: 'Rust (К1)', capabilities: 'ast-grep структурный рефакторинг по дереву', tools: ['ast_grep_search', 'ast_grep_rewrite'] },
  { id: 'omni-spec-mcp', domainId: 1, domainName: 'Код, AST, LSP, ТЗ', contour: 1, stack: 'Rust (К1)', capabilities: 'tracey [REQ-ID] матрица трассировки ТЗ', tools: ['tracey_verify', 'extract_requirements'] },
  { id: 'omni-dep-graph-mcp', domainId: 1, domainName: 'Код, AST, LSP, ТЗ', contour: 1, stack: 'Rust (К1)', capabilities: 'cargo-udeps / cargo-bloat / cargo-deny граф зависимостей', tools: ['dep_audit', 'bloat_report', 'unused_deps'] },

  // Domain 2: FS, Git, GitHub, CI/Releases (5)
  { id: 'omni-fs-mcp', domainId: 2, domainName: 'ФС, Git, GitHub, CI/Releases', contour: 1, stack: 'Rust (К1)', capabilities: 'Песочница ФС + атомарные патчи + Diff-Only чтение', tools: ['read_file_diff', 'atomic_batch_write', 'read_slice'] },
  { id: 'omni-git-mcp', domainId: 2, domainName: 'ФС, Git, GitHub, CI/Releases', contour: 1, stack: 'Rust (К1)', capabilities: 'gitoxide: git worktree, automated bisect Hunter', tools: ['git_worktree_create', 'git_bisect_run', 'git_diff_names'] },
  { id: 'omni-worktree-mcp', domainId: 2, domainName: 'ФС, Git, GitHub, CI/Releases', contour: 1, stack: 'Node/Git (К1)', capabilities: 'Изолированные ветки git worktree per-agent, .worktreeinclude без секретов, live diff и слияние', tools: ['omni_worktree_create', 'omni_worktree_diff', 'omni_worktree_merge'] },
  { id: 'omni-github-mcp', domainId: 2, domainName: 'ФС, Git, GitHub, CI/Releases', contour: 1, stack: 'Rust (К1)', capabilities: 'octocrab: PR, Issues, Releases и Actions', tools: ['gh_list_releases', 'gh_create_pr', 'gh_trigger_workflow'] },
  { id: 'omni-ci-local-mcp', domainId: 2, domainName: 'ФС, Git, GitHub, CI/Releases', contour: 1, stack: 'Rust (К1)', capabilities: 'Локальный прогон CI Stop-Gates до push', tools: ['ci_run_gates', 'ci_validate_yaml'] },
  { id: 'omni-release-factory-mcp', domainId: 2, domainName: 'ФС, Git, GitHub, CI/Releases', contour: 1, stack: 'Rust (К1)', capabilities: 'Сборка и публикация релизов по кнопке (workflow_dispatch, latest.json, BLAKE3)', tools: ['build_release_manifest', 'dispatch_release', 'verify_checksums'] },

  // Domain 3: Search, Browser, Docs, Science (7)
  { id: 'omni-search-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'Rust (К1)', capabilities: 'Бесплатный мета-поиск (5 профилей, RoadShield, HTML->MD, SQLite кэш)', tools: ['meta_search', 'fetch_clean_md'] },
  { id: 'omni-browser-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'Rust (К1)', capabilities: 'chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark, HAR', tools: ['cdp_navigate', 'cdp_axtree_som', 'cdp_capture_har'] },
  { id: 'omni-docs-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'Rust (К1)', capabilities: 'Офлайн Context7 (Tantivy + sqlite-vec + Zstd Knowledge Packs)', tools: ['docs_search_offline', 'pack_lockfile_docs'] },
  { id: 'omni-doc-parse-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'Rust (К1)', capabilities: 'Парсинг PDF, DOCX, XLSX, EPUB и OCR без Python', tools: ['parse_document', 'extract_tables'] },
  { id: 'omni-science-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'Rust (К1)', capabilities: 'PubMed, Europe PMC, Semantic Scholar, OpenAlex, arXiv, Grading 1A–4', tools: ['science_search', 'grade_evidence'] },
  { id: 'omni-med-verify-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'Rust (К1)', capabilities: 'Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС верификация', tools: ['med_trial_lookup', 'drug_safety_check'] },
  { id: 'omni-citation-gate-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'Rust (К1)', capabilities: 'HTTP-проверка каждого DOI/PMID и блокировка отозванных статей', tools: ['verify_doi_pmid', 'check_retraction_status'] },

  // Domain 4: Build, Debug, Tests, Perf (8)
  { id: 'omni-build-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'cargo / flutter / cmake с CLI-компрессором rtk (-60..90%)', tools: ['build_rtk', 'cluster_compiler_errors'] },
  { id: 'omni-debug-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'DAP-отладка и разбор Windows crash dumps', tools: ['analyze_crashdump', 'dap_step'] },
  { id: 'omni-perf-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'Flamegraphs, контроль <=5.2 ГБ VRAM и 32 ГБ RAM', tools: ['profile_flamegraph', 'vram_budget_check'] },
  { id: 'omni-test-gen-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'proptest, cargo-mutants, cargo-nextest и Test-Impact за 2 с', tools: ['run_test_impact', 'run_mutation_suite'] },
  { id: 'omni-repl-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'Live Interactive Sandbox REPL с автоочисткой', tools: ['repl_eval', 'repl_reset'] },
  { id: 'omni-fuzz-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'cargo-fuzz, bolero и insta snapshot-тесты', tools: ['fuzz_target', 'insta_review'] },
  { id: 'omni-chaos-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'Chaos-инъекция сетевых, дисковых и OOM сбоев', tools: ['inject_fault', 'verify_recovery'] },
  { id: 'omni-async-trace-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Rust (К1)', capabilities: 'tokio-console Live Async Deadlock Inspector', tools: ['inspect_tokio_tasks', 'detect_deadlocks'] },

  // Domain 5: DB, API, Network, Crypto (4)
  { id: 'omni-db-mcp', domainId: 5, domainName: 'БД, API, Сеть, Крипто', contour: 1, stack: 'Rust (К1)', capabilities: 'SQLite / SQLCipher / Postgres / DuckDB + EXPLAIN QUERY PLAN', tools: ['db_explain', 'db_migrate_dryrun'] },
  { id: 'omni-api-mcp', domainId: 5, domainName: 'БД, API, Сеть, Крипто', contour: 1, stack: 'Rust (К1)', capabilities: 'HTTP / gRPC / WebSocket клиент и локальный mock-сервер', tools: ['api_probe', 'mock_server_start'] },
  { id: 'omni-net-diag-mcp', domainId: 5, domainName: 'БД, API, Сеть, Крипто', contour: 1, stack: 'Rust (К1)', capabilities: 'Диагностика RoadShield (sing-box, Zapret, ByeDPI, Sticky IP, DNS/WebRTC leak)', tools: ['roadshield_route_test', 'check_dns_webrtc_leak'] },
  { id: 'omni-crypto-audit-mcp', domainId: 5, domainName: 'БД, API, Сеть, Крипто', contour: 1, stack: 'Rust (К1)', capabilities: 'Аудит omnicore_crypto, Master DEK, HKDF-SHA256 и zeroize', tools: ['audit_zeroize', 'verify_blake3_tree'] },

  // Domain 6: Windows & Environment (3)
  { id: 'omni-win-sys-mcp', domainId: 6, domainName: 'Windows и Окружение', contour: 1, stack: 'Rust (К1)', capabilities: 'Службы Session 0, Job Objects, Event Viewer и WinDivert', tools: ['win_service_status', 'job_object_kill'] },
  { id: 'omni-env-doctor-mcp', domainId: 6, domainName: 'Windows и Окружение', contour: 1, stack: 'Rust (К1)', capabilities: 'Self-Healing Dev Environment диагностика тулчейна', tools: ['doctor_check', 'doctor_heal'] },
  { id: 'omni-uia-win-mcp', domainId: 6, domainName: 'Windows и Окружение', contour: 1, stack: 'Rust (К1)', capabilities: 'Windows UI Automation (uiautomation-rs + xcap скриншоты)', tools: ['uia_tree', 'uia_click', 'xcap_window'] },

  // Domain 7: Android, ADB & UI QA (4)
  { id: 'omni-adb-mcp', domainId: 7, domainName: 'Android, ADB и UI QA', contour: 1, stack: 'Rust / Dart (К1)', capabilities: 'USB/Wi-Fi ADB, dumpsys gfxinfo, logcat и Hot-Reload', tools: ['adb_devices', 'adb_gfxinfo', 'adb_hot_reload'] },
  { id: 'omni-android-qa-mcp', domainId: 7, domainName: 'Android, ADB и UI QA', contour: 1, stack: 'Rust / Dart (К1)', capabilities: 'flutter-device-agent и Maestro E2E сценарии', tools: ['maestro_run', 'flutter_tree'] },
  { id: 'omni-visual-qa-mcp', domainId: 7, domainName: 'Android, ADB и UI QA', contour: 1, stack: 'Rust (К1)', capabilities: 'dssim-core Golden Master регрессия и Before/After', tools: ['dssim_compare', 'golden_update'] },
  { id: 'omni-adb-chaos-mcp', domainId: 7, domainName: 'Android, ADB и UI QA', contour: 1, stack: 'Rust (К1)', capabilities: 'scrcpy-видео падений и Android Offline Chaos тесты', tools: ['scrcpy_record_crash', 'adb_toggle_airplane'] },

  // Domain 8: Memory, Security, Archive, Hygiene (6)
  { id: 'omni-memory-mcp', domainId: 8, domainName: 'Память, Безопасность, Архив, Гигиена', contour: 1, stack: 'Rust (К1)', capabilities: '4-уровневая память (DAG, Episodic, AST, Procedural) + Handoff', tools: ['memory_query', 'memory_handoff', 'dag_update'] },
  { id: 'omni-guard-mcp', domainId: 8, domainName: 'Память, Безопасность, Архив, Гигиена', contour: 1, stack: 'Rust (К1)', capabilities: 'dcg SIMD-фильтр команд <10 мкс и Pre-Tool CAS снапшоты', tools: ['dcg_evaluate', 'cas_snapshot', 'cas_rollback'] },
  { id: 'omni-sec-mcp', domainId: 8, domainName: 'Память, Безопасность, Архив, Гигиена', contour: 1, stack: 'Rust (К1)', capabilities: 'gitleaks санитайзер, CVE аудит и PrivacyGate', tools: ['gitleaks_scan', 'privacy_gate_check'] },
  { id: 'omni-gc-mcp', domainId: 8, domainName: 'Память, Безопасность, Архив, Гигиена', contour: 1, stack: 'Rust (К1)', capabilities: 'OmniGC: чистка CAS, tmp, сиротских worktree, cargo-sweep, VRAM Reaper', tools: ['gc_run_sweep', 'gc_reap_vram'] },
  { id: 'omni-archive-mcp', domainId: 8, domainName: 'Память, Безопасность, Архив, Гигиена', contour: 1, stack: 'Rust (К1)', capabilities: 'Автоархивация версий приложений, доноров, конфигов и LoRA в archive/', tools: ['archive_version', 'archive_list', 'archive_restore'] },
  { id: 'omni-knowledge-write-mcp', domainId: 8, domainName: 'Память, Безопасность, Архив, Гигиена', contour: 1, stack: 'Rust (К1)', capabilities: 'Дозапись агентами новых навыков, рецептов и доноров через Shadow Eval', tools: ['knowledge_propose_skill', 'knowledge_commit'] },

  // Domain 9: 3D, Photo, Video, Audio, Presentations (14)
  { id: 'omni-3d-cad-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'B-Rep CAD моделирование и экспорт STEP/OBJ на truck', tools: ['cad_build_solid', 'cad_export_mesh'] },
  { id: 'omni-3d-kit-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'Валидатор и оптимизатор GLB/glTF через meshopt для Android', tools: ['glb_validate', 'glb_meshopt'] },
  { id: 'omni-image-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'resvg / image-rs: SVG->WebP/AVIF, очистка EXIF, PII-блюр', tools: ['svg_to_webp', 'strip_exif_blur_pii'] },
  { id: 'omni-design-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'Аудит omnicore_theme и проверка контрастности WCAG AA/AAA', tools: ['wcag_contrast_audit', 'compute_scrim'] },
  { id: 'omni-ffmpeg-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'FFmpeg NVENC RTX 3060, обязательный dryRun, ffprobe и Contact-Sheets', tools: ['ffmpeg_dry_run', 'generate_contact_sheet', 'detect_scenes'] },
  { id: 'omni-audio-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'Офлайн whisper.cpp STT, sherpa-onnx VAD/TTS и EBU R128', tools: ['whisper_transcribe', 'sherpa_tts', 'normalize_r128'] },
  { id: 'omni-slides-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'Нативный Rust OOXML .pptx (Verbatim 100% / Condensed + WCAG + VLM QA)', tools: ['build_pptx_verbatim', 'build_pptx_executive', 'verify_zero_truncation'] },
  { id: 'omni-typst-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'Миллисекундный рендер PDF/PNG слайдов на typst (touying/polylux)', tools: ['typst_compile_pdf', 'typst_render_png'] },
  { id: 'omni-diagram-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust + d2 (К1)', capabilities: 'Векторные схемы и графики из кода (D2 -> SVG)', tools: ['d2_render_svg', 'chart_to_svg'] },
  { id: 'omni-article-ingest-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'Извлечение структуры и иллюстраций из URL/PDF/DOCX/MD/EPUB', tools: ['ingest_article', 'extract_sections'] },
  { id: 'omni-briefing-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'Rust (К1)', capabilities: 'Multi-Format Publishing: 1 источник -> Deck + PDF + SVG + Audio Briefing', tools: ['publish_multi_format', 'generate_audio_briefing'] },
  { id: 'omni-blender-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 2, stack: 'uv Sidecar (К2)', capabilities: 'Blender Bridge: 6 ракурсов, wireframe, X-ray, Turntable Diff (<=5.2 ГБ)', tools: ['blender_render_6views', 'blender_turntable_diff'] },
  { id: 'omni-comfyui-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 2, stack: 'uv Sidecar (К2)', capabilities: 'ComfyUI workflow, автоочистка VRAM и comfy-debugger (<=5.2 ГБ)', tools: ['comfy_run_graph', 'comfy_free_vram'] },
  { id: 'omni-3d-gen-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 2, stack: 'uv Sidecar (К2)', capabilities: 'Адаптеры Tripo3D / Meshy / локальных 3D-генераторов (<=5.2 ГБ)', tools: ['gen_3d_mesh', 'retopo_preview'] },
  { id: 'omni-allsports-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'TypeScript + Three.js (К1)', capabilities: '3D Биомеханика Booca All Sports: 1678 видов спорта, 1928 движений, 25 мышц и refine-motion edits.json', tools: ['omni_allsports_motion_query', 'omni_allsports_motion_refine', 'omni_allsports_biomechanics_audit', 'omni_allsports_study_compare'] },

  // Domain 10: Ecosystem, Updater, Distillation & Meta (16 -> total 72 servers!)
  { id: 'omni-workspace-bridge-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Мост с OmniOffice/DocRadar, VaultCore, Live Notch и BodyBuildHealth', tools: ['bridge_sync_hub', 'live_notch_notify'] },
  { id: 'omni-promptlab-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Бенчмарки системных промптов и token budget inspector', tools: ['prompt_bench', 'token_budget_check'] },
  { id: 'omni-switch-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'OmniSwitch: пул аккаунтов, 5h/7d квоты, Round-Robin, Auto-Failover 429', tools: ['switch_select_account', 'switch_failover_429'] },
  { id: 'omni-route-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Node/TS (К1)', capabilities: 'OmniRoute Universal AI Gateway: Virtual Combos, 429 Circuit Breaker, RTK-сжатие и Франкенштейн-роутинг', tools: ['omni_route_select', 'omni_route_status', 'omni_route_frankenstein'] },
  { id: 'omni-acp-p2p-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'ACP + P2P (К1)', capabilities: 'Единая шина ACP JSON-RPC 2.0 (session/new, session/prompt) и двусторонний P2P Multi-Agent Handoff с Loop Guard', tools: ['omni_acp_dispatch', 'omni_p2p_handoff', 'omni_task_subroute'] },
  { id: 'omni-triggers-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Event-Driven OS Triggers, Clipboard Watch и перехват стектрейсов', tools: ['trigger_register', 'clipboard_parse_stacktrace'] },
  { id: 'omni-voice-pair-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Дуплексный Voice-First Pair Programming (Hands-Free + биометрия)', tools: ['voice_session_start', 'voice_command_dispatch'] },
  { id: 'omni-updater-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'One-Click App Self-Updater (latest.json) и Selective Upstream Donor Sync', tools: ['check_app_update', 'sync_donor_tool', 'rollback_donor_tool'] },
  { id: 'omni-distill-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 2, stack: 'Rust (К1) + uv (К2)', capabilities: 'Сбор SFT/ORPO трасс, .omnidistill.zst экспорт, Model-Swap и QLoRA <=5.2 ГБ', tools: ['distill_collect', 'distill_export_zst', 'distill_recompile_model', 'distill_train_qlora'] },
  { id: 'omni-eval-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Automated Shadow Exam Gate для новых LoRA-адаптеров и навыков', tools: ['eval_shadow_exam', 'eval_promote_lora'] },
  { id: 'omni-swarm-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Оркестрация 4 топологий OmniSwarm (Pipeline, Worktree, Best-of-N, Red-Team)', tools: ['swarm_dispatch', 'swarm_arbitrate'] },
  { id: 'omni-sync-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Компилятор правил OmniSync для всех 7 кодеров + 3-Way Merge', tools: ['omnisync_compile', 'omnisync_validate_antigravity'] },
  { id: 'omni-replay-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Детерминированный Replay .omnisess и Fork from Step N на другого кодера', tools: ['session_replay', 'session_fork_step'] },
  { id: 'omni-mobile-sync-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'LAN mDNS / iroh P2P QUIC синхронизация, QR Noise_IK и Android OTA LoRA', tools: ['mobile_pair_qr', 'mobile_ota_push'] },
  { id: 'omni-budget-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Policy-as-Code BudgetRunwayGuard (шаги/токены/время) и Cost ROI', tools: ['budget_status', 'budget_resume_hitl'] },
  { id: 'omni-context-xray-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Context X-Ray инспектор и Live Pruning веток контекста', tools: ['xray_breakdown', 'xray_prune_node'] },
  { id: 'omni-watcher-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Background Watchers файловой системы, CI и алертов NVMe/VRAM', tools: ['watcher_list', 'watcher_trigger'] },
  { id: 'omni-discover-meta-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'Rust (К1)', capabilities: 'Мета-инструмент omni_discover_tools для Lazy Hydration (75–92% экономии)', tools: ['omni_discover_tools'] },

  // Additional GitHub Ecosystem & Official MCP Patterns (6 servers -> 82 total across 10 domains)
  { id: 'omni-seq-think-mcp', domainId: 1, domainName: 'Код, AST, LSP, ТЗ', contour: 1, stack: 'TypeScript (К1)', capabilities: 'modelcontextprotocol/servers (sequential-thinking): пошаговое ветвление гипотез и самопроверка', tools: ['think_step', 'think_branch', 'think_conclude'] },
  { id: 'omni-fetch-md-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'TypeScript (К1)', capabilities: 'modelcontextprotocol/servers (fetch): SSRF-защищённое извлечение Markdown из веб-страниц', tools: ['fetch_markdown', 'extract_links'] },
  { id: 'omni-markitdown-mcp', domainId: 9, domainName: '3D, Фото, Видео, Аудио, Презентации', contour: 1, stack: 'TypeScript (К1)', capabilities: 'microsoft/markitdown: конвертация документов, HTML и таблиц в чистый Markdown для LLM', tools: ['convert_to_md', 'extract_tables_md'] },
  { id: 'omni-playwright-a11y-mcp', domainId: 4, domainName: 'Сборка, Отладка, Тесты, Перф', contour: 1, stack: 'Node/TS (К1)', capabilities: 'microsoft/playwright-mcp: снимки дерева доступности (A11y) и сценарии проверки UI', tools: ['a11y_snapshot', 'a11y_click', 'a11y_assert'] },
  { id: 'omni-mcp-inspector-mcp', domainId: 10, domainName: 'Экосистема, Апдейтер и Дистилляция', contour: 1, stack: 'TypeScript (К1)', capabilities: 'modelcontextprotocol/inspector: валидация JSON-схем, контрактов и задержек MCP-серверов', tools: ['inspect_server_schema', 'fuzz_tool_args'] },
  { id: 'omni-memory-graph-mcp', domainId: 8, domainName: 'Память, Безопасность, Архив, Гигиена', contour: 1, stack: 'TypeScript (К1)', capabilities: 'modelcontextprotocol/servers (memory): граф сущностей и связей между сессиями агентов', tools: ['graph_upsert_entity', 'graph_link', 'graph_query'] },
  { id: 'omni-youtube-research-mcp', domainId: 3, domainName: 'Поиск, Браузер, Доки, Наука', contour: 1, stack: 'TypeScript (К1)', capabilities: 'TubeLabHQ/youtube-research-skills (offline): поиск и валидация ниш, анализ выбросов 2x-22x, comment mining, упаковка CTR и монетизация', tools: ['yt_niche_find', 'yt_niche_validate', 'yt_outlier_analyze', 'yt_comment_mine', 'yt_packaging_generate', 'yt_revenue_sponsors'] },
];

// Additional GitHub-inspired agent skills (stored as real SKILL.md on disk in skills/53..58-*/)
export const GITHUB_ECOSYSTEM_SKILLS: SkillDefinition[] = [
  {
    index: 53,
    id: 'sequential-thinking-solver',
    category: 'GitHub Экосистема (Skills)',
    title: 'Пошаговое мышление и ветвление гипотез (sequential-thinking)',
    summary: 'Структурирует сложные инженерные задачи через проверяемые шаги, ветки и ревизию догадок.',
    keywords: ['thinking', 'hypothesis', 'branch', 'reasoning', 'анализ', 'гипотеза'],
    fileGlobs: ['*.ts', '*.rs', '*.md'],
    errorSignatures: [],
    phases: ['Plan', 'Implement', 'Review'],
    activatesMcp: ['omni-seq-think-mcp'],
    requires: ['token-context-hygiene'],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[sequential-thinking-solver] Решай через явные шаги, проверяй альтернативные ветки и фиксируй вывод.',
    fullBody: '# SKILL 53: sequential-thinking-solver\nИсточник: modelcontextprotocol/servers (server-sequential-thinking)\n1. Разбей задачу на атомарные гипотезы.\n2. Для рискованных решений создай минимум 2 ветки сравнения.\n3. При новой ошибке пересмотри предыдущий шаг, не накапливай костыли.',
  },
  {
    index: 54,
    id: 'conventional-commit-pr',
    category: 'GitHub Экосистема (Skills)',
    title: 'Conventional Commits и генератор PR-описаний',
    summary: 'Формирует атомарные коммиты (feat/fix/refactor/test) и структурированный PR-шаблон по diff.',
    keywords: ['commit', 'pr', 'changelog', 'conventional', 'git', 'коммит'],
    fileGlobs: ['.git', 'CHANGELOG.md'],
    errorSignatures: [],
    phases: ['Review', 'Release'],
    activatesMcp: ['omni-git-mcp', 'omni-github-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[conventional-commit-pr] Атомарные Conventional Commits + секции Summary, Risk, Test Plan.',
    fullBody: '# SKILL 54: conventional-commit-pr\nИсточник: anthropics/skills + VoltAgent/claude-code-skills\n1. Проверь git diff и сгруппируй правки по смыслу.\n2. Используй формат `<type>(<scope>): <imperative>`.\n3. Добавь в описание PR: что изменено, риски и команды проверки.',
  },
  {
    index: 55,
    id: 'arch-graph-mapper',
    category: 'GitHub Экосистема (Skills)',
    title: 'Карта архитектуры и зависимостей модулей (archify)',
    summary: 'Строит граф импортов, границ слоёв и горячих точек связности по кодовой базе.',
    keywords: ['architecture', 'graph', 'dependencies', 'layers', 'архитектура', 'зависимости'],
    fileGlobs: ['src/', 'server/', 'crates/'],
    errorSignatures: [],
    phases: ['Explore', 'Plan', 'Review'],
    activatesMcp: ['omni-ast-mcp', 'omni-memory-graph-mcp', 'omni-diagram-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[arch-graph-mapper] Выявляй циклы импортов, перегруженные модули и фиксируй связи в графе памяти.',
    fullBody: '# SKILL 55: arch-graph-mapper\nИсточник: obra/superpowers + archify/Understand-Anything\n1. Построй карту входных точек, сервисов и движков.\n2. Найди циклические зависимости и модули-монолиты.\n3. Сохрани ключевые связи в `omni-memory-graph-mcp` и выдай компактную D2-диаграмму.',
  },
  {
    index: 56,
    id: 'promptfoo-eval-suite',
    category: 'GitHub Экосистема (Skills)',
    title: 'Детерминированные eval-тесты и контракты API (promptfoo)',
    summary: 'Генерирует YAML-наборы регрессионных проверок для промптов, агентов и HTTP-контрактов.',
    keywords: ['promptfoo', 'eval', 'regression', 'yaml', 'qa', 'тестирование'],
    fileGlobs: ['*.yaml', '*.yml', '*.test.ts'],
    errorSignatures: [],
    phases: ['Verify', 'Release'],
    activatesMcp: ['omni-eval-mcp', 'omni-playwright-a11y-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[promptfoo-eval-suite] Формируй утверждения assert (json-schema, latency, security) для каждой фичи.',
    fullBody: '# SKILL 56: promptfoo-eval-suite\nИсточник: promptfoo/promptfoo\n1. Опиши тест-кейсы с входным промптом и строгими утверждениями.\n2. Добавь проверки времени ответа, валидного JSON и отсутствия утечек секретов.\n3. Запускай прогон перед каждым релизом через QA-рой.',
  },
  {
    index: 57,
    id: 'swarm-orchestrator-play',
    category: 'GitHub Экосистема (Skills)',
    title: 'Оркестрация роя: Handoff, Hive, Writer+Judge, Hierarchical',
    summary: 'Подбирает оптимальную топологию мульти-агентного роя и контролирует согласие участников.',
    keywords: ['swarm', 'handoff', 'multi-agent', 'hive', 'judge', 'рой'],
    fileGlobs: ['*.ts', '*.md'],
    errorSignatures: [],
    phases: ['Plan', 'Implement', 'Verify'],
    activatesMcp: ['omni-swarm-mcp', 'omni-acp-p2p-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[swarm-orchestrator-play] Для линейных задач — handoff, для аудита — parallel_hive, для кода — writer_judge.',
    fullBody: '# SKILL 57: swarm-orchestrator-play\nИсточник: openai/swarm + claude-flow\n1. Выбери топологию под задачу (handoff / parallel_hive / writer_judge / hierarchical).\n2. Ограничь `maxHandoffs` против зацикливания.\n3. Экспортируй шаги с консенсусом в TODO активной сессии.',
  },
  {
    index: 58,
    id: 'mcp-contract-auditor',
    category: 'GitHub Экосистема (Skills)',
    title: 'Аудит контрактов MCP, схем JSON-RPC и SSRF-безопасности',
    summary: 'Проверяет MCP-серверы на валидность схем, устойчивость к плохим входам и таймаутам.',
    keywords: ['mcp', 'inspector', 'json-rpc', 'schema', 'ssrf', 'audit'],
    fileGlobs: ['*.json', '*.ts', '*.mjs'],
    errorSignatures: ['INVALID_SCHEMA', 'SSRF_BLOCKED'],
    phases: ['Verify', 'Review'],
    activatesMcp: ['omni-mcp-inspector-mcp', 'omni-fetch-md-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[mcp-contract-auditor] Прогоняй initialize → tools/list → tools/call и проверяй SSRF/таймауты.',
    fullBody: '# SKILL 58: mcp-contract-auditor\nИсточник: modelcontextprotocol/inspector\n1. Проверь JSON-схемы аргументов (особенно совместимость с Gemini/Codex TOML).\n2. Выполни фаззинг граничных значений (`null`, пустые строки, длинные пути).\n3. Замерь задержку и зафиксируй отчёт в `QA-рой`.',
  },
  {
    index: 59,
    id: 'yt-niche-finder',
    category: 'YouTube Research (TubeLab)',
    title: 'Поиск ненасыщенных YouTube-ниш (niche-finder)',
    summary: 'Находит растущие и faceless-подниши по соотношению спроса, конкуренции, возраста каналов и RPM.',
    keywords: ['youtube', 'niche', 'tubelab', 'scout', 'ниша', 'ютуб'],
    fileGlobs: ['*.md', '*.json'],
    errorSignatures: [],
    phases: ['Explore', 'Plan'],
    activatesMcp: ['omni-youtube-research-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[yt-niche-finder] Оценивай спрос на канал, возраст лидеров и RPM через yt_niche_find.',
    fullBody: '# SKILL 59: yt-niche-finder\nИсточник: TubeLabHQ/youtube-research-skills\n1. Оцени спрос vs предложение.\n2. Ищи молодые каналы с высоким avgViews/subscribers.\n3. Проверь RPM и повторяемость формата.',
  },
  {
    index: 60,
    id: 'yt-niche-validator',
    category: 'YouTube Research (TubeLab)',
    title: 'Валидация YouTube-ниши GO/NO_GO (niche-validator)',
    summary: 'Рассчитывает скор жизнеспособности ниши, насыщенность, диапазон RPM и риски до запуска канала.',
    keywords: ['youtube', 'validate', 'rpm', 'saturation', 'валидация', 'ниша'],
    fileGlobs: ['*.md', '*.json'],
    errorSignatures: [],
    phases: ['Plan', 'Review'],
    activatesMcp: ['omni-youtube-research-mcp'],
    requires: ['yt-niche-finder'],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[yt-niche-validator] Выноси честный вердикт GO / TEST_SMALL / NO_GO через yt_niche_validate.',
    fullBody: '# SKILL 60: yt-niche-validator\nИсточник: TubeLabHQ/youtube-research-skills\n1. Проверь плотность конкурентов и возраст лидеров.\n2. Оцени RPM и дополнительные слои монетизации.\n3. Сформируй вердикт с рисками.',
  },
  {
    index: 61,
    id: 'yt-outlier-reverse',
    category: 'YouTube Research (TubeLab)',
    title: 'Разбор выбросов 2x–22x и Niche Bending (reverse-engineer)',
    summary: 'Считает 3-месячную медиану канала, выделяет breakout-видео (>=5x) и переносит формат в свежую нишу.',
    keywords: ['youtube', 'outlier', 'reverse', 'niche-bending', 'выброс', 'конкуренты'],
    fileGlobs: ['*.md', '*.json'],
    errorSignatures: [],
    phases: ['Explore', 'Plan'],
    activatesMcp: ['omni-youtube-research-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[yt-outlier-reverse] Сравнивай просмотры с медианой за 90 дней (2x–22x) через yt_outlier_analyze.',
    fullBody: '# SKILL 61: yt-outlier-reverse\nИсточник: TubeLabHQ/youtube-research-skills\n1. Вычисли baselineMedian.\n2. Отдели outliers >= 2x и breakout >= 5x.\n3. Перенеси механику в смежную аудиторию (niche-bending).',
  },
  {
    index: 62,
    id: 'yt-comment-mining',
    category: 'YouTube Research (TubeLab)',
    title: 'Анализ комментариев YouTube (comment-mining)',
    summary: 'Извлекает вопросы, возражения, жалобы, прямые запросы на видео и частые формулировки зрителей.',
    keywords: ['youtube', 'comments', 'audience', 'pain-points', 'комментарии', 'боли'],
    fileGlobs: ['*.txt', '*.md', '*.json'],
    errorSignatures: [],
    phases: ['Explore', 'Plan'],
    activatesMcp: ['omni-youtube-research-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[yt-comment-mining] Выделяй вопросы, возражения, запросы и биграммы через yt_comment_mine.',
    fullBody: '# SKILL 62: yt-comment-mining\nИсточник: TubeLabHQ/youtube-research-skills\n1. Раздели комментарии на вопросы, возражения и запросы.\n2. Извлеки повторяющиеся фразы аудитории.\n3. Предложи темы следующих роликов.',
  },
  {
    index: 63,
    id: 'yt-title-thumbnail-packaging',
    category: 'YouTube Research (TubeLab)',
    title: 'Упаковка видео: заголовки, обложки и хук (packaging)',
    summary: 'Формулы CTR-заголовков (45–68 символов под мобильную выдачу), концепты обложек и хук первых 15 секунд.',
    keywords: ['youtube', 'title', 'thumbnail', 'ctr', 'hook', 'обложка', 'заголовок'],
    fileGlobs: ['*.md'],
    errorSignatures: [],
    phases: ['Implement', 'Review'],
    activatesMcp: ['omni-youtube-research-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[yt-title-thumbnail-packaging] Заголовок 45–68 символов + обложка без дублирования через yt_packaging_generate.',
    fullBody: '# SKILL 63: yt-title-thumbnail-packaging\nИсточник: TubeLabHQ/youtube-research-skills\n1. Проверь мобильную длину заголовков.\n2. Обложка дополняет заголовок (1–3 слова, сильный контраст).\n3. Хук первых 15 секунд подтверждает обещание.',
  },
  {
    index: 64,
    id: 'yt-revenue-sponsors',
    category: 'YouTube Research (TubeLab)',
    title: 'Монетизация и поиск спонсоров (revenue-maxxing)',
    summary: 'Оценивает AdSense, affiliate, цифровые продукты, вилку спонсорской интеграции и генерирует питч.',
    keywords: ['youtube', 'revenue', 'sponsors', 'affiliate', 'monetization', 'спонсоры', 'доход'],
    fileGlobs: ['*.md', '*.json'],
    errorSignatures: [],
    phases: ['Plan', 'Release'],
    activatesMcp: ['omni-youtube-research-mcp'],
    requires: [],
    conflictsWith: [],
    source: 'agent_authored',
    shadowEvalPassed: true,
    compactBody: '[yt-revenue-sponsors] Строй 4-слойную монетизацию и питч спонсору через yt_revenue_sponsors.',
    fullBody: '# SKILL 64: yt-revenue-sponsors\nИсточник: TubeLabHQ/youtube-research-skills\n1. Посчитай AdSense RPM + affiliate + продукт.\n2. Оцени вилку интеграции по CPM.\n3. Сформируй короткий питч для бренда.',
  },
];


// Complete 48 Autonomy Features (exact 1-48 from Spec v8.1 Section 9)
export const AUTONOMY_FEATURES_48: AutonomyFeature[] = [
  // 1-18 Core, Swarm & Economy
  { id: 1, group: 'Ядро, рой и экономия', title: '4 топологии OmniSwarm', description: 'Pipeline, Parallel Worktree, Competitive Best-of-N и Red-Team арбитраж', targetTab: 'fleet' },
  { id: 2, group: 'Ядро, рой и экономия', title: 'Multi-File Atomic Transactions', description: 'Атомарная запись пачки файлов с откатом при синтаксической ошибке tree-sitter', targetTab: 'coder' },
  { id: 3, group: 'Ядро, рой и экономия', title: 'Test-Impact Analysis за 2 с', description: 'Запуск только затронутых тестов по AST-графу изменений', targetTab: 'fleet' },
  { id: 4, group: 'Ядро, рой и экономия', title: 'Automated git bisect Hunter', description: 'Автоматический бинарный поиск коммита-виновника регрессии через gitoxide', targetTab: 'coder' },
  { id: 5, group: 'Ядро, рой и экономия', title: 'Spec-Driven Living Contract', description: 'Трассировка каждого требования ТЗ по тегам [REQ-ID] через tracey', targetTab: 'mcp' },
  { id: 6, group: 'Ядро, рой и экономия', title: 'Pre-Flight Deep Prompt Enhancer', description: 'Локальная Tier 0 доработка промпта до отправки в облако', targetTab: 'coder' },
  { id: 7, group: 'Ядро, рой и экономия', title: 'Shadow Speculative Pre-Warming', description: 'Упреждающий прогрев .skeleton и индексов до первого шага агента', targetTab: 'coder' },
  { id: 8, group: 'Ядро, рой и экономия', title: 'Smart Model Router & Quota Shield', description: 'Автомаршрутизация Tier 0 / Tier 1 / Tier 2 с защитой 5h/7d квот', targetTab: 'sync' },
  { id: 9, group: 'Ядро, рой и экономия', title: 'Policy-as-Code Budget & Runway Guard', description: 'Жёсткие лимиты 40 шагов / 250k токенов / 30 мин с HITL-паузой', targetTab: 'coder' },
  { id: 10, group: 'Ядро, рой и экономия', title: 'Live Flutter Hot-Reload + Wi-Fi ADB', description: 'Автоцикл визуальной проверки правок Flutter на реальном смартфоне', targetTab: 'mobile' },
  { id: 11, group: 'Ядро, рой и экономия', title: 'Windows Job Objects + BLAKE3 Snapshots', description: 'Принудительное завершение дерева процессов и Time-Travel Rollback', targetTab: 'coder' },
  { id: 12, group: 'Ядро, рой и экономия', title: 'Детерминированный Replay & Fork', description: 'Воспроизведение .omnisess и ветвление Fork from Step N на другого кодера', targetTab: 'coder' },
  { id: 13, group: 'Ядро, рой и экономия', title: 'Context X-Ray & Live Pruning', description: 'Визуализация распределения токенов и точечное обрезание узлов', targetTab: 'coder' },
  { id: 14, group: 'Ядро, рой и экономия', title: 'Live Interactive Sandbox REPL', description: 'Безопасная песочница проверки гипотез с автоочисткой при закрытии', targetTab: 'mcp' },
  { id: 15, group: 'Ядро, рой и экономия', title: 'Project Brain vs Global Brain', description: 'Изолированная память проекта под PrivacyGate против глобального опыта', targetTab: 'coder' },
  { id: 16, group: 'Ядро, рой и экономия', title: 'Self-Healing Dev Environment', description: 'Самолечение тулчейна Rust/Flutter/ADB через omni-env-doctor-mcp', targetTab: 'releases' },
  { id: 17, group: 'Ядро, рой и экономия', title: 'Профили автономности и Workspace', description: 'Autopilot / Standard / Paranoid и изоляция профилей проектов', targetTab: 'fleet' },
  { id: 18, group: 'Ядро, рой и экономия', title: 'Background Watchers + Cost & ROI', description: 'Фоновые наблюдатели и подсчёт сэкономленных токенов и бюджета', targetTab: 'fleet' },

  // 19-30 Autonomous QA, Triggers, Voice & Science
  { id: 19, group: 'Автономный QA, голос и наука', title: 'Repro-First Bug Fixing', description: 'Сначала падающий тест воспроизведения, затем минимальный фикс', targetTab: 'coder' },
  { id: 20, group: 'Автономный QA, голос и наука', title: 'Мультимодальная видео-отладка', description: 'Screen Recording -> Contact-Sheets с таймкодами -> Code Fix', targetTab: 'studio' },
  { id: 21, group: 'Автономный QA, голос и наука', title: 'Full-Spectrum Autonomous QA', description: 'Windows UIA, Android scrcpy/Maestro, Web CDP, dssim-core, Fuzzing, Chaos', targetTab: 'fleet' },
  { id: 22, group: 'Автономный QA, голос и наука', title: 'Event-Driven OS Triggers & Clipboard', description: 'Перехват стектрейсов из буфера обмена и системных событий', targetTab: 'mcp' },
  { id: 23, group: 'Автономный QA, голос и наука', title: 'Voice-First Pair Programming', description: 'Дуплексный голосовой цикл sherpa-onnx VAD + whisper.cpp + TTS', targetTab: 'mobile' },
  { id: 24, group: 'Автономный QA, голос и наука', title: 'Cross-Repo Polyglot Transactions', description: 'Согласованные правки Rust + Flutter + TypeScript как единый коммит', targetTab: 'coder' },
  { id: 25, group: 'Автономный QA, голос и наука', title: 'Smart Dependency Upgrade Assistant', description: 'Безопасный апгрейд зависимостей с проверкой CVE и тестов', targetTab: 'releases' },
  { id: 26, group: 'Автономный QA, голос и наука', title: 'Live Async Deadlock Inspector', description: 'Инспекция зависших async-задач через tokio-console', targetTab: 'mcp' },
  { id: 27, group: 'Автономный QA, голос и наука', title: 'Scientific & Medical Fact-Check Gate', description: 'Грейдинг доказательности 1A–4 и HTTP-проверка DOI/PMID + ретракции', targetTab: 'studio' },
  { id: 28, group: 'Автономный QA, голос и наука', title: 'Interactive Mobile Terminal & Code', description: 'PTY/ACP терминал, .skeleton проводник и свайп Hunk Diff в Android APK', targetTab: 'mobile' },
  { id: 29, group: 'Автономный QA, голос и наука', title: 'Android Widgets & Quick Settings', description: 'Glance виджеты статуса флота/обучения и плитка быстрой задачи', targetTab: 'mobile' },
  { id: 30, group: 'Автономный QA, голос и наука', title: 'Multimodal Mobile Bug Reporter', description: 'Отправка фото, видео, PDF или GLB со смартфона сразу в задачу агента', targetTab: 'mobile' },

  // 31-36 Presentations Studio
  { id: 31, group: 'Студия презентаций из статей', title: 'Article-to-Presentation (Verbatim 100%)', description: '100% текста без обрезаний + Zero-Truncation Integrity Gate vs Executive', targetTab: 'studio' },
  { id: 32, group: 'Студия презентаций из статей', title: 'Adaptive Background & Scrim Engine', description: 'Карта яркости фона, авто-scrim и строгий контраст WCAG AA/AAA', targetTab: 'studio' },
  { id: 33, group: 'Студия презентаций из статей', title: 'Automated Visual Infographics (D2/SVG)', description: 'Генерация чистых векторных архитектурных схем и графиков', targetTab: 'studio' },
  { id: 34, group: 'Студия презентаций из статей', title: 'Multi-Format Knowledge Publishing', description: '1 источник -> .pptx + Typst PDF + SVG + Audio Briefing', targetTab: 'studio' },
  { id: 35, group: 'Студия презентаций из статей', title: 'Zero-Hallucination Grounded Deck Mode', description: 'Автовынос проверенных DOI/PMID и уровней 1A–4 в футер каждого слайда', targetTab: 'studio' },
  { id: 36, group: 'Студия презентаций из статей', title: 'Live Slide Preview & Presenter Remote', description: 'Предпросмотр слайдов и мобильный пульт докладчика в Android APK', targetTab: 'mobile' },

  // 37-42 Self-Updater, Releases, Archive & Knowledge
  { id: 37, group: 'Самообновление, релизы и архив', title: 'One-Click App Self-Updater', description: 'Обновление Windows .exe/.omnimod и Android .apk по latest.json + BLAKE3', targetTab: 'releases' },
  { id: 38, group: 'Самообновление, релизы и архив', title: 'Selective & Batch Upstream Donor Sync', description: 'Обновление 1 донора, категории или всех сразу с Patch-Overlay и Rollback', targetTab: 'releases' },
  { id: 39, group: 'Самообновление, релизы и архив', title: 'One-Click GitHub Release Factory', description: '.github/workflows/release.yml с workflow_dispatch, SHA256/BLAKE3 и Releases', targetTab: 'releases' },
  { id: 40, group: 'Самообновление, релизы и архив', title: 'Automated Version Archiver', description: 'Ни одна версия не пропадает: архив бинарей, конфигов и LoRA в archive/', targetTab: 'releases' },
  { id: 41, group: 'Самообновление, релизы и архив', title: 'Agent Self-Knowledge Expansion', description: 'Агенты сами добавляют новые SKILL.md и паттерны через Shadow Eval', targetTab: 'mcp' },
  { id: 42, group: 'Самообновление, релизы и архив', title: 'Unified Release & Donor Health Matrix', description: 'Единая матрица локальных версий, upstream доноров, патчей и архивов', targetTab: 'releases' },

  // 43-48 OmniDistill Local Trainer
  { id: 43, group: 'OmniDistill: обучение локальных моделей', title: 'Verified Golden Trace & ORPO Collector', description: 'Захват только верифицированных решений Tier 2 и пар rejected -> chosen', targetTab: 'distill' },
  { id: 44, group: 'OmniDistill: обучение локальных моделей', title: 'Portable .omnidistill.zst Datasets', description: 'Модель-независимый формат с 1-клик перекомпиляцией под новую локальную модель', targetTab: 'distill' },
  { id: 45, group: 'OmniDistill: обучение локальных моделей', title: 'VRAM-Safe Idle GPU Trainer (<=5.2 ГБ)', description: 'QLoRA 4-bit NF4 SFT->ORPO на RTX 3060 с preemption и освобождением за <3 с', targetTab: 'distill' },
  { id: 46, group: 'OmniDistill: обучение локальных моделей', title: 'Replay Buffer 25% & Hot-Swap LoRAs', description: 'Защита от забывания, доменные адаптеры и изоляция lora-airgap.gguf', targetTab: 'distill' },
  { id: 47, group: 'OmniDistill: обучение локальных моделей', title: 'Automated Shadow Exam Gate', description: 'Контрольный экзамен нового adapter.gguf на реальных задачах до прода', targetTab: 'distill' },
  { id: 48, group: 'OmniDistill: обучение локальных моделей', title: 'Seamless PC & Android ARM64 OTA Sync', description: 'Горячий --lora на ПК и Q4_K_M доставка на смартфон по Wi-Fi/iroh P2P', targetTab: 'distill' },
];

// Complete 74 Open-Source Donors across all 8 Domains (100% of Spec v8.1 Section 14.1–14.8, zero remainders)
type RawDonorTuple = [
  id: string,
  domain: string,
  domainLabel: string,
  upstreamRepo: string,
  contour: 1 | 2,
  integration: string,
  whatWeTake: string,
  pinnedVersion: string,
  upstreamLatest: string,
  customPatches: string[],
  smokeTestCmd: string,
];

const RAW_DONORS_74: RawDonorTuple[] = [
  // 14.1 Orchestration & ACP (7)
  ['agent-client-protocol', '14.1', '14.1 Оркестрация и ACP', 'agentclientprotocol/agent-client-protocol', 1, 'Rust Крейт', 'Единая шина JSON-RPC 2.0 ACP', '0.9.4', '0.9.5', ['patches/acp-win-job-object.patch'], 'acp --version'],
  ['codex-acp', '14.1', '14.1 Оркестрация и ACP', 'zed-industries/codex-acp', 1, 'Rust Бинарь', 'ACP-адаптер OpenAI Codex и трансляция MCP', '0.5.2', '0.5.2', ['patches/codex-toml-mcp.patch'], 'codex-acp --health'],
  ['openai-codex', '14.1', '14.1 Оркестрация и ACP', 'openai/codex', 1, 'Rust CLI / App Server', 'Windows-песочница Codex, reasoning_effort и config.toml', '0.18.0', '0.19.0', ['patches/codex-win-sandbox.patch'], 'codex --version'],
  ['opencode', '14.1', '14.1 Оркестрация и ACP', 'anomalyco/opencode', 1, 'ACP + HTTP/SSE', 'Режимы build/plan и двусторонняя синхронизация с Android APK', '1.2.8', '1.3.0', ['patches/opencode-android-sync.patch'], 'opencode --version'],
  ['goose', '14.1', '14.1 Оркестрация и ACP', 'block/goose', 1, 'Rust Паттерн', 'Чистый Rust-цикл агента и оркестрация локальных MCP-вызовов', '1.1.2', '1.1.4', [], 'goose --version'],
  ['gemini-cli', '14.1', '14.1 Оркестрация и ACP', 'google-gemini/gemini-cli', 1, 'ACP (--experimental-acp)', 'Поддержка GEMINI.md, OAuth и санитизация JSON-схем MCP', '0.9.0', '0.9.2', ['patches/gemini-schema-sanitizer.patch'], 'gemini --version'],
  ['vibe-kanban', '14.1', '14.1 Оркестрация и ACP', 'BloopAI/vibe-kanban', 1, 'Паттерн Worktree', 'Канбан-оркестрация «1 задача = 1 git worktree»', '0.4.1', '0.4.1', [], 'worktree --check'],

  // 14.2 Search, Browser, Docs (5)
  ['searxng', '14.2', '14.2 Поиск, Браузер, Доки', 'searxng/searxng', 1, 'Агрегатор 0 ₽', 'Бесплатный мета-поиск по 5 профилям через RoadShield', '2026.11', '2026.12', ['patches/searx-roadshield.patch'], 'search --probe'],
  ['chromiumoxide', '14.2', '14.2 Поиск, Браузер, Доки', 'mattsse/chromiumoxide', 1, 'Rust Крейт', 'Чистый Rust CDP-браузер, AdBlock, AXTree+SoM, перехват HAR', '0.7.0', '0.7.2', ['patches/cdp-adblock-som.patch'], 'cdp --smoke'],
  ['lol-html', '14.2', '14.2 Поиск, Браузер, Доки', 'cloudflare/lol-html', 1, 'Rust Крейт', 'Потоковый HTML->Markdown с вырезанием prompt-injection', '2.4.0', '2.4.1', [], 'lol-html --bench'],
  ['tantivy', '14.2', '14.2 Поиск, Браузер, Доки', 'quickwit-oss/tantivy', 1, 'Rust Крейт', 'Локальный Context7 BM25-поиск по lock-файлам за <5 мс', '0.22.0', '0.22.0', [], 'tantivy --bench'],
  ['doc-parsers-rust', '14.2', '14.2 Поиск, Браузер, Доки', 'lopdf/docx-rs/calamine', 1, 'Rust Крейты', 'Офлайн-парсинг PDF, DOCX, XLSX и EPUB без Python', '0.35.0', '0.35.1', [], 'doc-parse --smoke'],

  // 14.3 Rules, Skills, Switcher (8)
  ['agentsync', '14.3', '14.3 Правила, Навыки, Свитчер', 'x0c/agentsync', 1, 'Rust Бинарь', 'Синхронизация канонических правил на 27 кодеров + split >24 КБ', '1.2.0', '1.2.4', ['patches/agentsync-antigravity-24kb.patch'], 'agentsync --version'],
  ['ruler', '14.3', '14.3 Правила, Навыки, Свитчер', 'intellectronica/ruler', 1, 'Паттерн Overlay', 'Вложенные правила монорепо и 3-Way Merge оверлеев', '0.8.2', '0.8.2', [], 'ruler --check'],
  ['superpowers', '14.3', '14.3 Правила, Навыки, Свитчер', 'obra/superpowers', 1, 'Markdown Pack', 'Конвейер боевых инженерных навыков SKILL.md', '3.4.0', '3.4.0', [], 'skills validate'],
  ['agentic-awesome-skills', '14.3', '14.3 Правила, Навыки, Свитчер', 'sickn33/agentic-awesome-skills', 1, 'Валидатор <=128', 'Валидация стека навыков aas stack validate (<=128 для Antigravity)', '1.6.0', '1.6.2', [], 'aas stack validate'],
  ['cli-proxy-api', '14.3', '14.3 Правила, Навыки, Свитчер', 'router-for-me/CLIProxyAPI', 1, 'Go/Rust Прокси', 'OAuth-прокси, Canonical IR транслятор и трекинг 5h/7d квот', '1.9.1', '1.9.3', ['patches/cliproxy-sticky-ip.patch'], 'cliproxy --health'],
  ['cc-switch', '14.3', '14.3 Правила, Навыки, Свитчер', 'farion1231/cc-switch', 1, 'Rust Бинарь', 'Нативный атомарный свитчер CLI-профилей под VaultCore E2EE', '2.1.0', '2.1.3', ['patches/cc-switch-vaultcore-e2ee.patch'], 'cc-switch status --json'],
  ['ccs', '14.3', '14.3 Правила, Навыки, Свитчер', 'kaitranntt/ccs', 1, 'Паттерн CLI Switch', 'Мгновенная подмена конфигураций и контекстных профилей', '0.7.1', '0.7.1', [], 'ccs --version'],
  ['tensorzero', '14.3', '14.3 Правила, Навыки, Свитчер', 'tensorzero/tensorzero', 1, 'Rust Роутер', 'Детерминированный роутинг Tier 0/1/2 <1 мс и Auto-Failover 429', '2026.2', '2026.3', [], 'tz-gateway --health'],
  ['acp-ts-sdk', '14.3', '14.3 Правила, Навыки, Свитчер', 'kodizm/acp', 1, 'ACP JSON-RPC 2.0', 'Единый протокол Agent Client Protocol (initialize, session/new, session/prompt, session/cancel) для CLI-кодеров', '0.9.4', '0.9.4', [], 'omni-acp --version'],
  ['claude-code-router', '14.3', '14.3 Правила, Навыки, Свитчер', 'musistudio/claude-code-router', 1, 'Sub-Router + Messages Proxy', 'Anthropic /v1/messages прокси и динамический суб-роутинг thinking/background/longContext с лимитом бюджета сессии', '1.4.2', '1.4.2', [], 'ccr --version'],

  // 14.4 MCP, Memory, Security, GC (16)
  ['multi-agent-bridge', '14.4', '14.4 MCP, Память, Безопасность, GC', 'KeeVeeG/multi-agent-bridge', 1, 'P2P MCP Bridge', 'Двусторонний P2P обмен задачами и контекстом между сессиями Claude/Codex/Gemini с maxHops Loop Guard', '1.3.0', '1.3.0', [], 'omni-p2p-bridge --check'],
  ['git-worktree-harness', '14.4', '14.4 MCP, Память, Безопасность, GC', 'ComposioHQ/agent-orchestrator', 1, 'Git Worktree + .worktreeinclude', 'Изолированные ветки git worktree на каждого агента с безопасным переносом файлов по .worktreeinclude и авто-слиянием', '0.6.1', '0.6.1', [], 'git worktree list'],
  ['rust-mcp-sdk', '14.4', '14.4 MCP, Память, Безопасность, GC', 'rust-mcp-stack/rust-mcp-sdk', 1, 'Rust Крейт', 'Нативный MCP-протокол 2026-07-28 (stdio + HTTP/SSE Bearer)', '0.6.0', '0.6.2', [], 'mcp-gateway --health'],
  ['rtk', '14.4', '14.4 MCP, Память, Безопасность, GC', 'rtk-ai/rtk', 1, 'Rust Бинарь', 'Сжатие CLI-вывода (-60..90%) 100+ команд за <25 мс', '1.4.2', '1.5.0', ['patches/rtk-cargo-cluster.patch'], 'rtk --version'],
  ['claude-mem', '14.4', '14.4 MCP, Память, Безопасность, GC', 'thedotmack/claude-mem', 1, 'Паттерн Хуков', 'Автозахват эпизодических решений через Pre/PostToolUse хуки', '1.3.0', '1.3.1', [], 'memory --check'],
  ['beads', '14.4', '14.4 MCP, Память, Безопасность, GC', 'gastownhall/beads', 1, 'Git-Backed DAG', 'Рабочая память подзадач DAG для Handoff и Fork from Step N', '0.5.4', '0.5.4', [], 'beads status'],
  ['serena', '14.4', '14.4 MCP, Память, Безопасность, GC', 'oraios/serena', 1, 'Паттерн Символов', 'Семантическое чтение и точечная правка replace_symbol_body', '0.9.1', '0.9.3', [], 'ast-mcp --symbols'],
  ['ruskel', '14.4', '14.4 MCP, Память, Безопасность, GC', 'cortesi/ruskel', 1, 'Rust Крейт', 'Генерация компактных AST .skeleton без тел функций', '0.1.9', '0.2.0', ['patches/ruskel-compact-skeleton.patch'], 'ruskel --version'],
  ['sqlite-vec', '14.4', '14.4 MCP, Память, Безопасность, GC', 'asg017/sqlite-vec', 1, 'C/Rust Расширение', 'Локальный векторный поиск и дедупликация (>0.92) в SQLCipher', '0.1.6', '0.1.7', [], 'sqlite-vec --selftest'],
  ['gitoxide', '14.4', '14.4 MCP, Память, Безопасность, GC', 'GitoxideLabs/gitoxide', 1, 'Rust Крейт', 'Pure Rust Git, worktree и automated bisect без libgit2', '0.41.0', '0.41.0', [], 'gix --version'],
  ['dcg', '14.4', '14.4 MCP, Память, Безопасность, GC', 'Dicklesworthstone/destructive_command_guard', 1, 'Rust Бинарь', '3-ступенчатый SIMD-фильтр разрушительных команд <10 мкс', '0.8.1', '0.8.2', ['patches/dcg-win-session0.patch'], 'dcg check --safe-probe'],
  ['ast-grep', '14.4', '14.4 MCP, Память, Безопасность, GC', 'ast-grep/ast-grep', 1, 'Rust Бинарь', 'Структурный поиск и рефакторинг по AST-дереву', '0.36.0', '0.36.2', [], 'sg --version'],
  ['tracey', '14.4', '14.4 MCP, Память, Безопасность, GC', 'bearcove/tracey', 1, 'Rust Бинарь', 'Трассировка [REQ-ID] в живых контрактах ТЗ', '0.4.3', '0.4.3', [], 'tracey verify --help'],
  ['blake3', '14.4', '14.4 MCP, Память, Безопасность, GC', 'BLAKE3-team/BLAKE3', 1, 'Rust Крейт', 'SIMD-хеширование CAS-снапшотов, Меркл-деревьев и релизов', '1.8.0', '1.8.2', [], 'b3sum --version'],
  ['gitleaks', '14.4', '14.4 MCP, Память, Безопасность, GC', 'gitleaks/gitleaks', 1, 'Go/Rust Правила', 'Санитайзер ключей/токенов перед коммитом и записью в OmniDistill', '8.24.0', '8.24.2', [], 'gitleaks version'],
  ['cargo-sweep', '14.4', '14.4 MCP, Память, Безопасность, GC', 'holmgr/cargo-sweep', 1, 'Rust Бинарь', 'Автоочистка старых target/ старше 14 дней (экономия 10–40 ГБ)', '0.7.0', '0.7.0', [], 'cargo sweep --version'],

  // 14.5 APK, 3D/Media, Net, Updater (17)
  ['flutter-rust-bridge', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'fzyzcjy/flutter_rust_bridge', 1, 'Rust/Dart FFI v2', 'Нулевой-оверхед FFI мост ядра Rust в Flutter Android APK', '2.8.0', '2.9.0', [], 'flutter_rust_bridge_codegen --version'],
  ['iroh', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'n0-computer/iroh', 1, 'Rust Крейт', 'QUIC P2P связь ПК <-> Android с Noise_IK и OTA LoRA', '0.32.0', '0.32.1', ['patches/iroh-noise-ik-qr.patch'], 'iroh --version'],
  ['happy', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'slopus/happy', 1, 'Паттерн Mobile PTY', 'Интерактивный мобильный PTY/ACP-терминал и свайп Hunk Diff', '0.6.0', '0.6.1', [], 'happy-pty --check'],
  ['whisper-cpp', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'ggml-org/whisper.cpp', 1, 'C++/Rust (К1)', 'Офлайн STT распознавание речи на ПК и Android', '1.7.4', '1.7.5', [], 'whisper-cli --help'],
  ['sherpa-onnx', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'k2-fsa/sherpa-onnx', 1, 'C++/Dart (К1)', 'Офлайн VAD и нейро-TTS для дуплексного Hands-Free голоса', '1.11.0', '1.11.2', [], 'sherpa-onnx --version'],
  ['truck', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'ricosjp/truck', 1, 'Rust Крейт', 'Чистый Rust B-Rep CAD движок для параметрических 3D-моделей', '0.5.0', '0.5.0', [], 'truck --smoke'],
  ['meshoptimizer', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'zeux/meshoptimizer', 1, 'C++/Rust (К1)', 'Оптимизация и квантование GLB/glTF мешей для Android и BodyBuildHealth', '0.22.0', '0.22.0', [], 'gltfpack --version'],
  ['blender-mcp', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'ahujasid/mcp-for-blender', 2, 'Контур 2 uv', '6 ракурсов, wireframe, X-ray и Turntable Diff для VLM-проверки', '1.3.0', '1.3.2', ['patches/blender-6view-vlm.patch'], 'mcp tools/list'],
  ['resvg', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'linebender/resvg', 1, 'Rust Крейт', 'Детерминированный рендер SVG->WebP/AVIF и проверка графики', '0.45.0', '0.45.1', [], 'resvg --version'],
  ['comfyui-mcp', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'artokun/comfyui-mcp', 2, 'Контур 2 uv', 'ComfyUI workflow, comfy-debugger и автоочистка VRAM <=5.2 ГБ', '0.7.4', '0.8.0', ['patches/comfyui-vram-reaper.patch'], 'mcp tools/list'],
  ['opencut', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'OpenCut-app/OpenCut', 1, 'Видео-пайплайн', 'Монтажные таймлайны, ASS/SRT и интеграция с FFmpeg NVENC', '0.4.0', '0.4.2', [], 'opencut --check'],
  ['sing-box', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'SagerNet/sing-box', 1, 'Go Бинарь', 'RoadShield VLESS/Reality, Hysteria2, TUIC, WireGuard + Sticky IP', '1.11.4', '1.11.6', ['patches/sing-box-sticky-ip.patch'], 'sing-box version'],
  ['amneziawg-go', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'amnezia-vpn/amneziawg-go', 1, 'Go Бинарь', 'Обфусцированный WireGuard-туннель для устойчивого RoadShield', '0.2.12', '0.2.13', [], 'amneziawg-go --version'],
  ['zapret', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'bol-van/zapret', 1, 'C/WinDivert', 'DPI Bypass без VPN на уровне WinDivert Windows x64', '70.3', '70.5', [], 'winws --version'],
  ['byedpi', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'hufrea/byedpi', 1, 'C Бинарь', 'Локальный SOCKS5 DPI Bypass без VPN для ПК и Android', '0.16.4', '0.16.6', [], 'ciadpi --version'],
  ['uv', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'astral-sh/uv', 1, 'Rust Бинарь', 'Нативный менеджер изолированных песочниц Контура 2 OmniPyLab', '0.6.10', '0.6.14', [], 'uv --version'],
  ['mise', '14.5', '14.5 APK, 3D/Медиа, Сеть, Апдейтер', 'jdx/mise', 1, 'Rust Паттерн', 'Механика lock-файлов инструментов, версий и атомарного отката', '2026.2', '2026.3', [], 'mise --version'],

  // 14.6 Autonomous QA & Profiling (11)
  ['cargo-nextest', '14.6', '14.6 Автономный QA и Профилирование', 'nextest-rs/nextest', 1, 'Rust Бинарь', 'Изолированный сверхбыстрый раннер тестов и Test-Impact', '0.9.92', '0.9.95', [], 'cargo nextest --version'],
  ['insta', '14.6', '14.6 Автономный QA и Профилирование', 'mitsuhiko/insta', 1, 'Rust Крейт', 'Детерминированные snapshot-тесты структур, diff и JSON', '1.42.0', '1.42.2', [], 'cargo insta --version'],
  ['cargo-fuzz', '14.6', '14.6 Автономный QA и Профилирование', 'rust-fuzz/cargo-fuzz', 1, 'Rust Бинарь', 'Покрытие парсеров и шлюзов непрерывным фаззингом', '0.12.0', '0.12.0', [], 'cargo fuzz --version'],
  ['bolero', '14.6', '14.6 Автономный QA и Профилирование', 'camshaft/bolero', 1, 'Rust Крейт', 'Property-based и fuzz-тестирование инвариантов PrivacyGate', '0.13.0', '0.13.1', [], 'cargo bolero --version'],
  ['uiautomation-rs', '14.6', '14.6 Автономный QA и Профилирование', 'leexgone/uiautomation-rs', 1, 'Rust Крейт', 'Нативный Windows UI Automation для автономного QA десктопа', '0.18.0', '0.18.1', [], 'uia-win --smoke'],
  ['xcap', '14.6', '14.6 Автономный QA и Профилирование', 'nashaofu/xcap', 1, 'Rust Крейт', 'Быстрый захват окон и мониторов для VLM и Golden Master', '0.4.0', '0.4.1', [], 'xcap --probe'],
  ['dssim', '14.6', '14.6 Автономный QA и Профилирование', 'kornelski/dssim', 1, 'Rust Крейт', 'Перцептивная SSIM Golden Master визуальная регрессия UI', '3.3.1', '3.3.1', [], 'dssim --version'],
  ['scrcpy', '14.6', '14.6 Автономный QA и Профилирование', 'Genymobile/scrcpy', 1, 'C Бинарь', 'Запись видео падений Android APK и поток в Contact-Sheets', '3.1.0', '3.2.0', [], 'scrcpy --version'],
  ['flutter-device-agent', '14.6', '14.6 Автономный QA и Профилирование', 'kohnejn3/flutter-device-agent', 1, 'Dart/ADB Агент', 'Инспекция дерева виджетов Flutter на реальном смартфоне', '0.5.0', '0.5.1', [], 'fda --ping'],
  ['maestro', '14.6', '14.6 Автономный QA и Профилирование', 'mobile-dev-inc/Maestro', 1, 'YAML E2E QA', 'Декларативные E2E сценарии и Chaos-прогоны Android APK', '1.39.0', '1.39.2', [], 'maestro --version'],
  ['tokio-console', '14.6', '14.6 Автономный QA и Профилирование', 'tokio-rs/console', 1, 'Rust Инспектор', 'Live Async Deadlock Inspector и диагностика задач Tokio', '0.1.13', '0.1.13', [], 'tokio-console --version'],

  // 14.7 Presentations & Infographics (5)
  ['typst', '14.7', '14.7 Презентации и Инфографика', 'typst/typst', 1, 'Rust Бинарь', 'Миллисекундная вёрстка PDF/PNG слайдов (touying/polylux)', '0.13.1', '0.13.1', ['patches/typst-touying-wcag.patch'], 'typst --version'],
  ['quick-xml-zip', '14.7', '14.7 Презентации и Инфографика', 'quick-xml+zip', 1, 'Rust Крейты', 'Нативный Pure Rust OOXML .pptx экспорт без Python (0% python-pptx)', '0.37.2', '0.37.4', [], 'omni-slides --selftest'],
  ['d2', '14.7', '14.7 Презентации и Инфографика', 'terrastruct/d2', 1, 'Go Бинарь', 'Векторные схемы архитектуры и инфографика SVG из кода', '0.6.9', '0.7.0', [], 'd2 --version'],
  ['marp', '14.7', '14.7 Презентации и Инфографика', 'marp-team/marp', 1, 'DSL Паттерн', 'Декларативные директивы фоновых картинок и split-bg в слайдах', '4.1.0', '4.1.2', [], 'marp --version'],
  ['reveal-js', '14.7', '14.7 Презентации и Инфографика', 'hakimel/reveal.js', 1, 'HTML5 Экспорт', 'Автономный HTML5-экспорт презентаций и пульт докладчика', '5.1.0', '5.1.0', [], 'reveal --check'],

  // 14.8 Distillation & Local Models (7)
  ['unsloth-trainer', '14.8', '14.8 Дистилляция и локальные модели', 'unslothai/unsloth', 2, 'Контур 2 uv', '2x скорость и -70% VRAM для QLoRA/ORPO/DPO на RTX 3060 6 ГБ', '2026.2.1', '2026.3.0', ['patches/unsloth-rtx3060-preempt.patch'], 'python trainer.py --smoke'],
  ['llama-factory', '14.8', '14.8 Дистилляция и локальные модели', 'hiyouga/LLaMA-Factory', 2, 'Контур 2 uv', 'Шаблоны для 100+ семейств моделей (Qwen/Gemma/Llama/DeepSeek)', '0.9.3', '0.9.4', [], 'llamafactory-cli version'],
  ['trl', '14.8', '14.8 Дистилляция и локальные модели', 'huggingface/trl', 2, 'Контур 2 uv', 'Двухфазные тренеры SFTTrainer и ORPOTrainer/DPOTrainer', '0.15.2', '0.16.0', [], 'python -c "import trl"'],
  ['peft', '14.8', '14.8 Дистилляция и локальные модели', 'huggingface/peft', 2, 'Контур 2 uv', 'Низкоранговые доменные адаптеры LoRA (r=16..32, alpha=32)', '0.14.0', '0.14.1', [], 'python -c "import peft"'],
  ['bitsandbytes', '14.8', '14.8 Дистилляция и локальные модели', 'bitsandbytes-foundation/bitsandbytes', 2, 'Контур 2 uv', '4-bit NF4 квантование и Paged AdamW 8-bit с RAM-оффлоадом', '0.45.2', '0.45.3', [], 'python -c "import bitsandbytes"'],
  ['liger-kernel', '14.8', '14.8 Дистилляция и локальные модели', 'linkedin/Liger-Kernel', 2, 'Контур 2 uv', 'Fused Triton-ядра: снижение пикового VRAM на 40–60%', '0.5.3', '0.5.3', [], 'python -c "import liger_kernel"'],
  ['llama-cpp', '14.8', '14.8 Дистилляция и локальные модели', 'ggml-org/llama.cpp', 1, 'C++/Rust (К1)', 'Инференс, convert_lora_to_gguf, --lora hot-swap, llama-quantize Q4_K_M', 'b4890', 'b4942', ['patches/llama-lora-hotswap-vram-cap.patch'], 'llama-cli --version'],
];

function stableHex32(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const part = (n: number) => n.toString(16).padStart(8, '0');
  return `${part(h1)}${part(h2)}${part((h1 ^ 0xa5a5a5a5) >>> 0)}${part((h2 ^ 0x5a5a5a5a) >>> 0)}`;
}

export const INITIAL_DONOR_TOOLS: DonorToolRecord[] = RAW_DONORS_74.map(
  ([id, domain, domainLabel, upstreamRepo, contour, integration, whatWeTake, pinnedVersion, upstreamLatest, customPatches, smokeTestCmd]) => ({
    id,
    domain,
    domainLabel,
    upstreamRepo,
    contour,
    integration,
    whatWeTake,
    pinnedVersion,
    upstreamLatest,
    customPatches,
    smokeTestCmd,
    blake3: stableHex32(`${id}@${pinnedVersion}:${upstreamRepo}`),
    status: pinnedVersion !== upstreamLatest ? 'update_available' : 'up_to_date',
    lastCheckedAt: '2026-12-30T11:40:00Z',
  }),
);

// Complete 8 Coders & AI Platforms (exact Spec v8.1 Section 3)
export const CODER_PLATFORMS_8: CoderPlatformDefinition[] = [
  { id: 'omnicoder', name: 'OmniCoder (Rust)', connectionMode: 'Нативный цикл OmniHarness (llama.cpp + LoRA + OmniSwitch)', configFiles: ['canonical/AGENTS.core.md', 'canonical/skill-router.toml'], adaptationSummary: 'OmniSkillRouter v2, Smart Router (Tier 0/1/2), Prompt Cache Guard, Atomic Diff, OmniDistill, OmniGC', tier: 'Tier0Local' },
  { id: 'opencode', name: 'OpenCode', connectionMode: 'ACP + HTTP/SSE сервер / CLI', configFiles: ['AGENTS.md', 'opencode.json', '.opencode/skills/'], adaptationSummary: 'Режимы build/plan, двусторонняя синхронизация с Android APK и OmniMCP Gateway', tier: 'Tier1Fast' },
  { id: 'claude_code', name: 'Claude Code', connectionMode: 'ACP / JSON stream + lifecycle-хуки', configFiles: ['CLAUDE.md', '.claude/settings.json', '.claude/skills/', '.mcp.json'], adaptationSummary: 'Хуки PreToolUse/PostToolUse/Stop для dcg, BLAKE3-снапшотов, аппрувов и сбора золотых трасс OmniDistill', tier: 'Tier2Frontier' },
  { id: 'openai_codex', name: 'ChatGPT / OpenAI Codex', connectionMode: 'ACP (codex-acp) + Codex App Server + OAuth/API', configFiles: ['AGENTS.md', '~/.codex/config.toml'], adaptationSummary: 'Автотрансляция MCP JSON -> TOML, reasoning_effort, Windows-песочница, сбор трасс OmniDistill', tier: 'Tier2Frontier' },
  { id: 'gemini_cli', name: 'Gemini CLI / Web', connectionMode: 'ACP (--experimental-acp) + Google OAuth', configFiles: ['GEMINI.md', '.gemini/settings.json'], adaptationSummary: 'Автосанитизация JSON-схем MCP (удаление $ref, oneOf, anyOf, additionalProperties, default)', tier: 'Tier1Fast' },
  { id: 'google_ai_studio', name: 'Google AI Studio', connectionMode: 'Generative Language API + System Instructions', configFiles: ['system_instructions.md', 'structured_schema.json'], adaptationSummary: 'Пул ключей (Round-Robin), трекинг RPM/RPD/TPM, роль Tier 1 (поиск, тесты, OCR, Vision)', tier: 'Tier1Fast' },
  { id: 'google_antigravity', name: 'Google Antigravity', connectionMode: 'agy CLI + Antigravity App/IDE', configFiles: ['AGENTS.md', '.agents/rules/*.md', '.agents/skills/', '~/.gemini/config/mcp_config.json'], adaptationSummary: 'Авторазбиение правил при >24 КБ, лимит <=128 навыков (aas stack validate), Allow/Ask/Deny', tier: 'Tier2Frontier', maxRuleBytes: 24576, maxSkills: 128 },
  { id: 'local_omnimodels', name: 'Локальные модели (OmniModels)', connectionMode: 'Нативный llama.cpp (CUDA / Vulkan / ARM64)', configFiles: ['compact.md', 'lora-rust.gguf', 'lora-flutter.gguf'], adaptationSummary: 'Квантование под <=5.2 ГБ VRAM, compact.md <=1200 токенов, горячие доменные LoRA, 100% офлайн', tier: 'Tier0Local' },
];
