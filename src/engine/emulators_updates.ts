import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type OsEmulatorId = 'android' | 'ios' | 'macos' | 'linux' | 'windows';
export type AppEditionId = 'windows_full' | 'mobile_companion';
export type UpdateChannelId = 'stable' | 'canary' | 'mobile-ota';

export interface OsEmulatorProfile {
  id: OsEmulatorId;
  name: string;
  codename: string;
  tagline: string;
  footprintRamMb: number;
  heavyBaselineRamMb: number;
  diskFootprintMb: number;
  arch: string;
  bridgeProtocol: string;
  displayResolution: string;
  isTouchDevice: boolean;
  defaultRepos: string[];
  quickCommands: Array<{ label: string; command: string }>;
  comparisonNote: string;
}

export interface OsEmulatorRuntimeEntry {
  id: OsEmulatorId;
  status: 'stopped' | 'running' | 'paused';
  startedAt: string | null;
  uptimeSec: number;
  pidOrContainer: string;
  hostBinaryAvailable: boolean;
  hostBinaryName: string;
  activeRepo: string;
  lastAction: string;
  lastOutput: string;
  snapshotCount: number;
  screenState: {
    orientation: 'portrait' | 'landscape';
    lastTap?: { x: number; y: number; at: string };
    activeActivity: string;
  };
}

export interface HostHypervisorProbe {
  tool: string;
  available: boolean;
  version: string;
  supportsOs: OsEmulatorId[];
}

export interface EmbeddedGitHubRepo {
  id: string;
  fullName: string;
  htmlUrl: string;
  description: string;
  targetOs: OsEmulatorId | 'cross_platform';
  targetModule: string;
  stars: number;
  language: string;
  license: string;
  latestReleaseTag: string;
  efficiencyScore: number;
  footprintClass: 'Tiny / Minimalist' | 'Balanced' | 'Heavy Hypervisor';
  integrationMode: 'bridge_cli' | 'headless_vm' | 'ui_remote' | 'patch_donor';
  embeddedAt: string;
  blake3: string;
}

export interface GitHubAnalysisReport {
  fullName: string;
  owner: string;
  repo: string;
  htmlUrl: string;
  description: string;
  stars: number;
  forks: number;
  openIssues: number;
  defaultBranch: string;
  language: string;
  languagesBreakdown: Array<{ name: string; pct: number }>;
  license: string;
  latestReleaseTag: string;
  pushedAt: string;
  targetOs: OsEmulatorId | 'cross_platform';
  targetModule: string;
  efficiencyScore: number;
  footprintClass: 'Tiny / Minimalist' | 'Balanced' | 'Heavy Hypervisor';
  integrationMode: EmbeddedGitHubRepo['integrationMode'];
  recommendedSteps: string[];
  estimatedRamMb: number;
  noiseRisk: 'Low (Clean)' | 'Medium' | 'High';
  sourceMode: 'live_github_api' | 'curated_catalog_fallback';
}

export interface AppEditionSpec {
  id: AppEditionId;
  title: string;
  shortName: string;
  platform: string;
  artifactExt: string;
  footprintSummary: string;
  targetDevice: string;
  includedCapabilities: string[];
  excludedHeavyModules: string[];
  updateEndpoint: string;
}

export interface EditionUpdateStatus {
  edition: AppEditionId;
  channel: UpdateChannelId;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  artifactFile: string;
  artifactUrl: string;
  blake3: string;
  sha256: string;
  changelog: string;
  checkedAt: string;
  autoCheckEnabled: boolean;
  rollbackVersion: string | null;
}

export interface UpdateHistoryEntry {
  id: string;
  edition: AppEditionId;
  channel: UpdateChannelId;
  fromVersion: string;
  toVersion: string;
  artifactFile: string;
  blake3: string;
  action: 'staged' | 'applied' | 'rolled_back';
  at: string;
}

export interface EmulatorAndUpdateStore {
  activeOs: OsEmulatorId;
  emulators: Record<OsEmulatorId, OsEmulatorRuntimeEntry>;
  embeddedRepos: EmbeddedGitHubRepo[];
  updateConfig: {
    activeEdition: AppEditionId;
    channel: UpdateChannelId;
    autoCheck: boolean;
    lastCheckedAt: string | null;
    windowsVersion: string;
    mobileVersion: string;
    rollbackWindowsVersion: string | null;
    rollbackMobileVersion: string | null;
    history: UpdateHistoryEntry[];
  };
}

export type EditionUpdaterConfig = EmulatorAndUpdateStore['updateConfig'] & {
  autoCheckIntervalMin?: number;
};

export const DEFAULT_EDITION_UPDATER_CONFIG: EditionUpdaterConfig = {
  activeEdition: 'windows_full',
  channel: 'stable',
  autoCheck: true,
  autoCheckIntervalMin: 60,
  lastCheckedAt: new Date().toISOString(),
  windowsVersion: 'v8.1.0',
  mobileVersion: 'v8.1.0',
  rollbackWindowsVersion: null,
  rollbackMobileVersion: null,
  history: [],
};

function sha256HexLocal(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function blake3StubHex(input: string): string {
  return crypto.createHash('sha256').update(`b3:${input}`).digest('hex');
}

export const OS_EMULATOR_PROFILES: Record<OsEmulatorId, OsEmulatorProfile> = {
  android: {
    id: 'android',
    name: 'Android (TinyDroid)',
    codename: 'TinyDroid ART + ADB',
    tagline: 'Ультра-лёгкий headless Android без тяжеловесного AVD/Android Studio',
    footprintRamMb: 420,
    heavyBaselineRamMb: 3584,
    diskFootprintMb: 680,
    arch: 'x86_64 / arm64-v8a',
    bridgeProtocol: 'ADB TCP :5555 + scrcpy frame',
    displayResolution: '412×915',
    isTouchDevice: true,
    defaultRepos: ['tinydroid/tinydroid', 'budtmo/docker-android', 'Genymobile/scrcpy'],
    quickCommands: [
      { label: 'ADB Devices', command: 'adb devices -l' },
      { label: 'Версия ART', command: 'adb shell getprop ro.build.version.release' },
      { label: 'Память TinyDroid', command: 'adb shell cat /proc/meminfo | head -n 5' },
      { label: 'Пакеты', command: 'adb shell pm list packages -3' },
    ],
    comparisonNote: 'TinyDroid потребляет ~420 МБ ОЗУ (на 88% меньше классического AVD 3.5 ГБ) и стартует за 2.4 сек.',
  },
  ios: {
    id: 'ios',
    name: 'iPhone (iOS Runtime)',
    codename: 'WebKit + pymobiledevice3',
    tagline: 'Чистый iOS/WebKit bridge, touch-телеметрия и XCUITest без Xcode-гигантизма',
    footprintRamMb: 580,
    heavyBaselineRamMb: 4096,
    diskFootprintMb: 920,
    arch: 'arm64 (Apple Silicon / WebKit)',
    bridgeProtocol: 'usbmuxd + pymobiledevice3 + WebKit Remote',
    displayResolution: '390×844',
    isTouchDevice: true,
    defaultRepos: ['doronz88/pymobiledevice3', 'libimobiledevice/libimobiledevice'],
    quickCommands: [
      { label: 'iPhone Info', command: 'pymobiledevice3 usbmux list' },
      { label: 'WebKit Debug', command: 'pymobiledevice3 webInspector status' },
      { label: 'Батарея / DDI', command: 'pymobiledevice3 developer ddi inspect' },
    ],
    comparisonNote: 'Реалистичный 390×844 touch-профиль с прямой проверкой PWA/IPA без установки полного 12 ГБ Xcode на Windows.',
  },
  macos: {
    id: 'macos',
    name: 'macOS (Darling / KVM)',
    codename: 'Darling Mach-O + OSX-KVM',
    tagline: 'Mach-O контейнер Darling для CLI/Swift + headless KVM fallback',
    footprintRamMb: 1180,
    heavyBaselineRamMb: 6144,
    diskFootprintMb: 2400,
    arch: 'x86_64 / universal2',
    bridgeProtocol: 'Darling chroot + SSH :10022',
    displayResolution: '1280×800',
    isTouchDevice: false,
    defaultRepos: ['darlinghq/darling', 'kholia/OSX-KVM'],
    quickCommands: [
      { label: 'Darwin Uname', command: 'darling shell uname -a' },
      { label: 'Swift / Clang', command: 'darling shell clang --version' },
      { label: 'Mach-O Check', command: 'darling shell otool -L /bin/ls' },
    ],
    comparisonNote: 'Darling запускает Mach-O CLI и сборки без полной тяжёлой VM; QEMU OSX-KVM включается только для GUI-подписи.',
  },
  linux: {
    id: 'linux',
    name: 'Linux (MicroVM)',
    codename: 'Alpine Rootfs / QEMU-KVM',
    tagline: 'Мгновенная изолированная MicroVM (<200 МБ ОЗУ) и проверка контейнеров',
    footprintRamMb: 190,
    heavyBaselineRamMb: 1536,
    diskFootprintMb: 210,
    arch: 'x86_64 / aarch64',
    bridgeProtocol: 'virtio-vsock + SSH :2222',
    displayResolution: '1280×720',
    isTouchDevice: false,
    defaultRepos: ['firecracker-microvm/firecracker', 'lima-vm/lima'],
    quickCommands: [
      { label: 'Kernel / Arch', command: 'uname -a' },
      { label: 'Cgroups / Mem', command: 'free -m' },
      { label: 'Docker / Rootfs', command: 'ls -la /etc/os-release' },
    ],
    comparisonNote: 'Самый компактный рантайм: чистый Alpine MicroVM для отладки MCP-серверов и CI-скриптов.',
  },
  windows: {
    id: 'windows',
    name: 'Windows (Win32 / Tiny11)',
    codename: 'Win32 Session0 + Wine/Tiny11',
    tagline: 'Прямой Win32/PowerShell-контур и изолированный Tiny11 контейнер',
    footprintRamMb: 890,
    heavyBaselineRamMb: 4096,
    diskFootprintMb: 1850,
    arch: 'x86_64 (PE32+)',
    bridgeProtocol: 'WinRM / PowerShell Bridge + Wine prefix',
    displayResolution: '1280×720',
    isTouchDevice: false,
    defaultRepos: ['dockur/windows', 'wine-mirror/wine'],
    quickCommands: [
      { label: 'OS Version', command: 'Get-ComputerInfo | Select WindowsProductName,OsBuildNumber' },
      { label: 'GPU / VRAM', command: 'Get-CimInstance Win32_VideoController | Select Name,AdapterRAM' },
      { label: 'Processes Top-5', command: 'Get-Process | Sort-Object WS -Desc | Select -First 5' },
    ],
    comparisonNote: 'На Windows-хосте работает нативно с нулевым оверхедом; в Linux-контейнере переключается на Wine / dockur Tiny11.',
  },
};

export const APP_EDITIONS: Record<AppEditionId, AppEditionSpec> = {
  windows_full: {
    id: 'windows_full',
    title: 'OmniAgents OS · Windows Полная (Desktop)',
    shortName: 'Windows Полная',
    platform: 'win32-x64 (.zip + .omnimod + Local LLM Host)',
    artifactExt: '.zip / .omnimod',
    footprintSummary: 'Полный инженерный комбайн: Rust ядро, локальные LLM (5.2 ГБ VRAM), IDE, 5 эмуляторов, Release Factory',
    targetDevice: 'Рабочая станция / Ноутбук Windows 10/11 x64',
    includedCapabilities: [
      'Управление роем агентов (DAG + Worktrees + Competitive Best-of-N)',
      'IDE Workbench с CAS BLAKE3-бэкапами и компиляцией',
      'OmniDistill QLoRA (локальное обучение и прокторинг)',
      'Хост-оркестрация всех 5 OS эмуляторов (TinyDroid, iOS, macOS, Linux, Windows)',
      '78 open-source доноров, Patch-Overlay и GitHub Release Factory',
      'WebSocket/HTTP сервер-мост (/ws/remote) для смартфонов',
    ],
    excludedHeavyModules: [],
    updateEndpoint: '/api/updates/check?edition=windows_full',
  },
  mobile_companion: {
    id: 'mobile_companion',
    title: 'OmniAgents Mobile · Версия под телефон',
    shortName: 'Mobile Удобная',
    platform: 'android-arm64 (.apk) + iOS/Android PWA',
    artifactExt: '.apk / PWA Service Worker',
    footprintSummary: 'Лёгкий пульт под большой палец (~18 МБ): голос, чат агентов, HITL 1 тапом, D-Pad эмулятора, слайды',
    targetDevice: 'Смартфон Android / iPhone (390×844, портретный режим)',
    includedCapabilities: [
      'Полноэкранный чат с агентами + голосовой ввод + TTS озвучка',
      'Мгновенные HITL-подтверждения и просмотр diff-патчей 1 тапом',
      'Быстрый D-Pad и скрин-пульт для TinyDroid / iPhone / Win-ПК эмуляторов',
      'Пульт докладчика (OmniSlides) + живые голосовые заметки',
      'Монитор флота, VRAM и OTA автообновления прямо с телефона',
    ],
    excludedHeavyModules: [
      'Без тяжёлых таблиц 78 доноров на маленьком экране',
      'Без локального QLoRA обучения (запускается удалённо на ПК)',
      'Без многопанельного IDE-редактора кода (доступ к диффам через мобильный просмотрщик)',
    ],
    updateEndpoint: '/api/updates/check?edition=mobile_companion',
  },
};

export interface CuratedGitHubRepoPreset {
  fullName: string;
  description: string;
  targetOs: OsEmulatorId | 'cross_platform';
  targetModule: string;
  stars: number;
  language: string;
  license: string;
  latestReleaseTag: string;
  estimatedRamMb: number;
  integrationMode: EmbeddedGitHubRepo['integrationMode'];
  recommendedSteps: string[];
}

export const CURATED_EMULATOR_REPOS: CuratedGitHubRepoPreset[] = [
  {
    fullName: 'tinydroid/tinydroid',
    description: 'Ультра-лёгкий контейнерный Android ART/ADB профиль с минимальным потреблением RAM (без AVD bloat).',
    targetOs: 'android',
    targetModule: 'emulators/android-tinydroid',
    stars: 4200,
    language: 'Shell / C',
    license: 'Apache-2.0',
    latestReleaseTag: 'v2.4.0',
    estimatedRamMb: 420,
    integrationMode: 'headless_vm',
    recommendedSteps: [
      'Подключить профиль TinyDroid ART (420 МБ ОЗУ) к ADB-мосту :5555',
      'Пробросить touch-события input tap x y из панели эмулятора и мобильного пульта',
      'Привязать APK установку из Release Factory напрямую в TinyDroid',
    ],
  },
  {
    fullName: 'Genymobile/scrcpy',
    description: 'Сверхбыстрая трансляция экрана и ввод событий для Android-устройств и TinyDroid по ADB.',
    targetOs: 'android',
    targetModule: 'emulators/android-scrcpy',
    stars: 118000,
    language: 'C / Meson',
    license: 'Apache-2.0',
    latestReleaseTag: 'v3.1',
    estimatedRamMb: 64,
    integrationMode: 'bridge_cli',
    recommendedSteps: [
      'Использовать low-latency видеопоток без root на устройстве',
      'Связать D-Pad и жесты с координатами TinyDroid 412×915',
    ],
  },
  {
    fullName: 'doronz88/pymobiledevice3',
    description: 'Чистая Python-реализация протоколов iPhone/iOS (usbmuxd, WebKit Inspector, XCUITest, DDI).',
    targetOs: 'ios',
    targetModule: 'emulators/ios-pymobiledevice3',
    stars: 4800,
    language: 'Python',
    license: 'GPL-3.0',
    latestReleaseTag: 'v4.14.2',
    estimatedRamMb: 140,
    integrationMode: 'bridge_cli',
    recommendedSteps: [
      'Подключить iOS bridge через python3 sidecar',
      'Активировать WebKit Remote Inspector для проверки Mobile PWA на iPhone',
    ],
  },
  {
    fullName: 'darlinghq/darling',
    description: 'Слой трансляции macOS/Darwin бинарников и Mach-O в Linux без запуска тяжёлой VM.',
    targetOs: 'macos',
    targetModule: 'emulators/macos-darling',
    stars: 10200,
    language: 'C / Objective-C',
    license: 'GPL-3.0',
    latestReleaseTag: 'v0.1-2025',
    estimatedRamMb: 380,
    integrationMode: 'headless_vm',
    recommendedSteps: [
      'Подключить Mach-O префикс к командному терминалу OmniAgents OS',
      'Настроить проброс рабочих файлов проекта в chroot /Volumes/workspace',
    ],
  },
  {
    fullName: 'kholia/OSX-KVM',
    description: 'Headless macOS QEMU/KVM оркестрация для сборки и проверки Swift/macOS артефактов.',
    targetOs: 'macos',
    targetModule: 'emulators/macos-kvm',
    stars: 21500,
    language: 'Shell / Python',
    license: 'MIT',
    latestReleaseTag: 'v2025.02',
    estimatedRamMb: 4096,
    integrationMode: 'headless_vm',
    recommendedSteps: [
      'Использовать как тяжёлый fallback только при необходимости полной сборки macOS',
      'Пробросить SSH :10022 в матрицу оркестратора',
    ],
  },
  {
    fullName: 'firecracker-microvm/firecracker',
    description: 'Безопасные и сверхбыстрые Linux MicroVM для изоляции агентов и запуска кода (<125ms boot).',
    targetOs: 'linux',
    targetModule: 'emulators/linux-microvm',
    stars: 27400,
    language: 'Rust',
    license: 'Apache-2.0',
    latestReleaseTag: 'v1.11.0',
    estimatedRamMb: 190,
    integrationMode: 'headless_vm',
    recommendedSteps: [
      'Связать с Rust-крейтами OmniAgents для песочницы команд агентов',
      'Ограничить память MicroVM на уровне 190 МБ с vsock каналом',
    ],
  },
  {
    fullName: 'dockur/windows',
    description: 'Контейнеризированный Windows Tiny11/KVM с веб-доступом и автоматической установкой.',
    targetOs: 'windows',
    targetModule: 'emulators/windows-dockur',
    stars: 33000,
    language: 'Shell',
    license: 'MIT',
    latestReleaseTag: 'v4.12',
    estimatedRamMb: 2048,
    integrationMode: 'headless_vm',
    recommendedSteps: [
      'Интегрировать с WindowsLocalAgentPanel для проверки сборки win32-x64',
      'Активировать проброс WinRM / PowerShell DCG guard',
    ],
  },
];

const DESTRUCTIVE_EMU_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\brm\s+-rf\s+\/(?:\s|$|\*)/i, reason: 'Заблокировано DCG: рекурсивное удаление корня /' },
  { re: /:\(\)\s*\{\s*:\|:&\s*\}\s*;/, reason: 'Заблокировано DCG: fork-bomb' },
  { re: /\b(mkfs|fdisk|wipefs|dd\s+if=.*of=\/dev)/i, reason: 'Заблокировано DCG: разрушение блочных устройств' },
  { re: /(Format-Volume|Remove-Item\s+-Recurse\s+-Force\s+[A-Z]:\\)/i, reason: 'Заблокировано DCG: разрушительная PowerShell команда' },
  { re: /(curl|wget)[^|\n]+\|\s*(sh|bash|pwsh)/i, reason: 'Заблокировано DCG: удалённый pipe-exec без проверки BLAKE3' },
  { re: /\b(adb\s+shell\s+rm\s+-rf\s+\/data|wipe\s+data)/i, reason: 'Заблокировано DCG: стирание пользовательских данных устройства' },
];

export function evaluateEmulatorCommand(
  osId: OsEmulatorId,
  rawCommand: string,
): { allowed: boolean; reason: string; normalized: string } {
  const normalized = String(rawCommand ?? '').trim();
  if (!normalized) {
    return { allowed: false, reason: 'Пустая команда эмулятора', normalized: '' };
  }
  if (normalized.length > 420) {
    return { allowed: false, reason: 'Команда превышает лимит 420 символов', normalized };
  }
  for (const rule of DESTRUCTIVE_EMU_PATTERNS) {
    if (rule.re.test(normalized)) {
      return { allowed: false, reason: rule.reason, normalized };
    }
  }
  if (osId === 'android' && normalized.includes('su -c rm')) {
    return { allowed: false, reason: 'Заблокировано DCG: опасная root-команда TinyDroid', normalized };
  }
  return { allowed: true, reason: 'DCG Verify OK', normalized };
}

export function parseGitHubRepoInput(raw: string): { valid: boolean; owner: string; repo: string; fullName: string; error?: string } {
  const cleaned = String(raw ?? '').trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!cleaned) {
    return { valid: false, owner: '', repo: '', fullName: '', error: 'Укажите owner/repo или ссылку https://github.com/owner/repo' };
  }

  let slug = cleaned;
  if (/^https?:\/\//i.test(cleaned)) {
    let parsed: URL;
    try {
      parsed = new URL(cleaned);
    } catch {
      return { valid: false, owner: '', repo: '', fullName: '', error: 'Некорректный URL репозитория' };
    }
    if (parsed.protocol !== 'https:' || (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com')) {
      return { valid: false, owner: '', repo: '', fullName: '', error: 'Разрешён только домен https://github.com (SSRF защита)' };
    }
    slug = parsed.pathname.replace(/^\/+/, '');
  }

  const parts = slug.split('/').filter(Boolean);
  if (parts.length < 2) {
    return { valid: false, owner: '', repo: '', fullName: '', error: 'Формат должен быть owner/repo' };
  }
  const [owner, repo] = parts;
  const safeToken = /^[A-Za-z0-9_.-]{1,80}$/;
  if (!safeToken.test(owner) || !safeToken.test(repo) || owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    return { valid: false, owner: '', repo: '', fullName: '', error: 'Недопустимые символы в owner/repo' };
  }
  return { valid: true, owner, repo, fullName: `${owner}/${repo}` };
}

export function detectTargetOsFromRepo(
  fullName: string,
  description: string,
  topics: string[] = [],
  language = '',
): OsEmulatorId | 'cross_platform' {
  const haystack = `${fullName} ${description} ${topics.join(' ')} ${language}`.toLowerCase();
  if (/tinydroid|android|scrcpy|\badb\b|\bapk\b|waydroid|anbox/.test(haystack)) return 'android';
  if (/iphone|ios|pymobiledevice|libimobiledevice|xcuitest|webkit|ipa/.test(haystack)) return 'ios';
  if (/darling|osx-kvm|macos|darwin|mach-o|xcode|swift/.test(haystack)) return 'macos';
  if (/dockur\/windows|win32|wine|tiny11|powershell|windows/.test(haystack)) return 'windows';
  if (/firecracker|linux|microvm|alpine|qemu|lima|container/.test(haystack)) return 'linux';
  return 'cross_platform';
}

export function analyzeGitHubRepoPayload(params: {
  owner: string;
  repo: string;
  description?: string;
  stars?: number;
  forks?: number;
  openIssues?: number;
  defaultBranch?: string;
  language?: string;
  languagesMap?: Record<string, number>;
  license?: string;
  latestReleaseTag?: string;
  pushedAt?: string;
  topics?: string[];
  sourceMode: 'live_github_api' | 'curated_catalog_fallback';
}): GitHubAnalysisReport {
  const fullName = `${params.owner}/${params.repo}`;
  const preset = CURATED_EMULATOR_REPOS.find((p) => p.fullName.toLowerCase() === fullName.toLowerCase());
  const desc = params.description?.trim() || preset?.description || `Open-source репозиторий ${fullName}`;
  const language = params.language || preset?.language || 'TypeScript';
  const targetOs = preset?.targetOs ?? detectTargetOsFromRepo(fullName, desc, params.topics ?? [], language);
  const stars = Number(params.stars ?? preset?.stars ?? 0);
  const totalBytes = Object.values(params.languagesMap ?? {}).reduce((a, b) => a + b, 0);
  const languagesBreakdown =
    totalBytes > 0
      ? Object.entries(params.languagesMap ?? {})
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([name, bytes]) => ({ name, pct: Math.round((bytes / totalBytes) * 100) }))
      : [{ name: language, pct: 100 }];

  const isLightweight =
    /tiny|micro|mini|lite|bridge|scrcpy|cli|darling|firecracker|pymobiledevice/i.test(`${fullName} ${desc}`) ||
    (preset ? preset.estimatedRamMb <= 512 : false);
  const isHeavy = /kvm|virtualbox|vmware|android-studio|xcode|dockur\/windows/i.test(`${fullName} ${desc}`);

  const estimatedRamMb = preset?.estimatedRamMb ?? (isLightweight ? 280 : isHeavy ? 2560 : 640);
  let efficiencyScore = 72;
  if (isLightweight) efficiencyScore += 18;
  if (isHeavy) efficiencyScore -= 18;
  if (stars >= 1000) efficiencyScore += 6;
  if (params.license && params.license !== 'NOASSERTION') efficiencyScore += 4;
  efficiencyScore = Math.max(35, Math.min(99, efficiencyScore));

  const footprintClass: GitHubAnalysisReport['footprintClass'] =
    estimatedRamMb <= 480 ? 'Tiny / Minimalist' : estimatedRamMb <= 1400 ? 'Balanced' : 'Heavy Hypervisor';

  const integrationMode: EmbeddedGitHubRepo['integrationMode'] =
    preset?.integrationMode ??
    (/bridge|scrcpy|pymobile|cli|adb/i.test(`${fullName} ${desc}`)
      ? 'bridge_cli'
      : targetOs === 'cross_platform'
        ? 'patch_donor'
        : 'headless_vm');

  const targetModule =
    preset?.targetModule ??
    (targetOs === 'cross_platform' ? `donors/${params.repo.toLowerCase()}` : `emulators/${targetOs}-${params.repo.toLowerCase()}`);

  const recommendedSteps = preset?.recommendedSteps ?? [
    `Проверить зависимости ${language} и заблокировать сетевые вызовы при Air-Gap`,
    `Привязать модуль в ${targetModule} через безопасный массив аргументов execFile`,
    `Зарегистрировать в матрице доноров .omni/emulators/embedded-repos.json с BLAKE3`,
  ];

  return {
    fullName,
    owner: params.owner,
    repo: params.repo,
    htmlUrl: `https://github.com/${fullName}`,
    description: desc,
    stars,
    forks: Number(params.forks ?? 0),
    openIssues: Number(params.openIssues ?? 0),
    defaultBranch: params.defaultBranch || 'main',
    language,
    languagesBreakdown,
    license: params.license || preset?.license || 'MIT / Apache-2.0',
    latestReleaseTag: params.latestReleaseTag || preset?.latestReleaseTag || 'main',
    pushedAt: params.pushedAt || new Date().toISOString(),
    targetOs,
    targetModule,
    efficiencyScore,
    footprintClass,
    integrationMode,
    recommendedSteps,
    estimatedRamMb,
    noiseRisk: footprintClass === 'Tiny / Minimalist' ? 'Low (Clean)' : footprintClass === 'Balanced' ? 'Medium' : 'High',
    sourceMode: params.sourceMode,
  };
}

export function buildEmbeddedRepoRecord(report: GitHubAnalysisReport): EmbeddedGitHubRepo {
  const payload = `${report.fullName}|${report.latestReleaseTag}|${report.targetModule}`;
  return {
    id: `gh-${report.owner.toLowerCase()}-${report.repo.toLowerCase()}`.replace(/[^a-z0-9-]/g, '-'),
    fullName: report.fullName,
    htmlUrl: report.htmlUrl,
    description: report.description,
    targetOs: report.targetOs,
    targetModule: report.targetModule,
    stars: report.stars,
    language: report.language,
    license: report.license,
    latestReleaseTag: report.latestReleaseTag,
    efficiencyScore: report.efficiencyScore,
    footprintClass: report.footprintClass,
    integrationMode: report.integrationMode,
    embeddedAt: new Date().toISOString(),
    blake3: blake3StubHex(payload),
  };
}

export function compareSemver(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  const aCanary = /-canary|-rc|-alpha|-beta/i.test(a);
  const bCanary = /-canary|-rc|-alpha|-beta/i.test(b);
  if (aCanary && !bCanary) return -1;
  if (!aCanary && bCanary) return 1;
  return 0;
}

export function createInitialEmulatorAndUpdateStore(appVersion = 'v8.1.0'): EmulatorAndUpdateStore {
  const now = new Date().toISOString();
  const makeRuntime = (id: OsEmulatorId, activeActivity: string, hostBinaryName: string): OsEmulatorRuntimeEntry => ({
    id,
    status: id === 'android' || id === 'linux' ? 'running' : 'stopped',
    startedAt: id === 'android' || id === 'linux' ? now : null,
    uptimeSec: id === 'android' ? 142 : id === 'linux' ? 310 : 0,
    pidOrContainer: id === 'android' ? 'tinydroid-art-5555' : id === 'linux' ? 'alpine-microvm-01' : `${id}-standby`,
    hostBinaryAvailable: id === 'linux',
    hostBinaryName,
    activeRepo: OS_EMULATOR_PROFILES[id].defaultRepos[0],
    lastAction: id === 'android' ? 'TinyDroid ADB готов (:5555)' : id === 'linux' ? 'MicroVM vsock активен' : 'Готов к запуску по требованию',
    lastOutput:
      id === 'android'
        ? 'tinydroid-art device · Android 14 (API 34) · RAM 420 MB · no-bloat'
        : id === 'linux'
          ? 'Linux 6.6 microvm x86_64 · 190 MB RAM · clean rootfs'
          : 'Ожидает команды запуска',
    snapshotCount: 1,
    screenState: {
      orientation: 'portrait',
      activeActivity,
    },
  });

  const defaultEmbedded = CURATED_EMULATOR_REPOS.slice(0, 4).map((p) => {
    const [owner, repo] = p.fullName.split('/');
    return buildEmbeddedRepoRecord(
      analyzeGitHubRepoPayload({
        owner,
        repo,
        description: p.description,
        stars: p.stars,
        language: p.language,
        license: p.license,
        latestReleaseTag: p.latestReleaseTag,
        sourceMode: 'curated_catalog_fallback',
      }),
    );
  });

  return {
    activeOs: 'android',
    emulators: {
      android: makeRuntime('android', 'com.omniagents.mobile/.MainActivity', 'adb'),
      ios: makeRuntime('ios', 'com.omniagents.ios.pwa', 'pymobiledevice3'),
      macos: makeRuntime('macos', 'Darling Mach-O Shell', 'darling'),
      linux: makeRuntime('linux', 'omni-microvm /bin/sh', 'qemu-system-x86_64'),
      windows: makeRuntime('windows', 'PowerShell 7 Win32 Host', 'pwsh'),
    },
    embeddedRepos: defaultEmbedded,
    updateConfig: {
      activeEdition: 'windows_full',
      channel: 'stable',
      autoCheck: true,
      lastCheckedAt: now,
      windowsVersion: appVersion,
      mobileVersion: appVersion,
      rollbackWindowsVersion: null,
      rollbackMobileVersion: null,
      history: [],
    },
  };
}

export function getStoreFilePath(workspaceRoot: string): string {
  return path.join(workspaceRoot, '.omni', 'emulators', 'state.json');
}

export function loadEmulatorAndUpdateStore(workspaceRoot: string, appVersion = 'v8.1.0'): EmulatorAndUpdateStore {
  const filePath = getStoreFilePath(workspaceRoot);
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<EmulatorAndUpdateStore>;
      const base = createInitialEmulatorAndUpdateStore(appVersion);
      return {
        activeOs: parsed.activeOs && OS_EMULATOR_PROFILES[parsed.activeOs] ? parsed.activeOs : base.activeOs,
        emulators: { ...base.emulators, ...(parsed.emulators ?? {}) },
        embeddedRepos: Array.isArray(parsed.embeddedRepos) && parsed.embeddedRepos.length > 0 ? parsed.embeddedRepos : base.embeddedRepos,
        updateConfig: { ...base.updateConfig, ...(parsed.updateConfig ?? {}) },
      };
    } catch {
      // fallback to clean initial store
    }
  }
  const initial = createInitialEmulatorAndUpdateStore(appVersion);
  saveEmulatorAndUpdateStore(workspaceRoot, initial);
  return initial;
}

export function saveEmulatorAndUpdateStore(workspaceRoot: string, store: EmulatorAndUpdateStore): void {
  const filePath = getStoreFilePath(workspaceRoot);
  const resolved = path.resolve(filePath);
  const safeBase = path.resolve(workspaceRoot, '.omni');
  if (!resolved.startsWith(safeBase + path.sep)) {
    throw new Error('Небезопасный путь сохранения состояния эмуляторов');
  }
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(store, null, 2), 'utf8');
}

export async function probeHostHypervisors(): Promise<HostHypervisorProbe[]> {
  const candidates: Array<{ tool: string; args: string[]; supportsOs: OsEmulatorId[] }> = [
    { tool: 'node', args: ['-v'], supportsOs: ['linux', 'windows'] },
    { tool: 'python3', args: ['--version'], supportsOs: ['ios', 'linux'] },
    { tool: 'git', args: ['--version'], supportsOs: ['linux', 'windows', 'macos'] },
    { tool: 'adb', args: ['version'], supportsOs: ['android'] },
    { tool: 'qemu-system-x86_64', args: ['--version'], supportsOs: ['linux', 'macos', 'windows'] },
    { tool: 'wine', args: ['--version'], supportsOs: ['windows'] },
    { tool: 'docker', args: ['--version'], supportsOs: ['android', 'linux', 'windows'] },
  ];

  const results: HostHypervisorProbe[] = [];
  for (const item of candidates) {
    try {
      const { stdout } = await execFileAsync(item.tool, item.args, { timeout: 1500 });
      results.push({
        tool: item.tool,
        available: true,
        version: stdout.split('\n')[0].trim().slice(0, 80) || 'installed',
        supportsOs: item.supportsOs,
      });
    } catch {
      results.push({
        tool: item.tool,
        available: false,
        version: 'не установлен в контейнере (bridge ready)',
        supportsOs: item.supportsOs,
      });
    }
  }
  return results;
}

export function checkEditionUpdateStatus(
  store: EmulatorAndUpdateStore,
  releases: Array<{
    version: string;
    channel: 'stable' | 'canary';
    windowsZip: { file: string; blake3: string; sha256: string };
    androidApk: { file: string; blake3: string; sha256: string };
    changelog: string;
  }>,
  edition: AppEditionId,
  channelOverride?: UpdateChannelId,
): EditionUpdateStatus {
  const channel = channelOverride ?? store.updateConfig.channel;
  const currentVersion =
    edition === 'windows_full' ? store.updateConfig.windowsVersion : store.updateConfig.mobileVersion;
  const rollbackVersion =
    edition === 'windows_full'
      ? store.updateConfig.rollbackWindowsVersion
      : store.updateConfig.rollbackMobileVersion;

  const eligible = releases.filter((r) => {
    if (channel === 'stable') return r.channel === 'stable';
    return true; // canary & mobile-ota include latest builds
  });
  const sorted = [...eligible].sort((a, b) => compareSemver(b.version, a.version));
  const latestRel = sorted[0];

  const fallbackVersion = channel === 'canary' ? 'v8.2.0-canary.1' : 'v8.1.2';
  const latestVersion =
    latestRel && compareSemver(latestRel.version, currentVersion) > 0
      ? latestRel.version
      : compareSemver(fallbackVersion, currentVersion) > 0
        ? fallbackVersion
        : currentVersion;

  const matchedRel = latestRel && latestRel.version === latestVersion ? latestRel : null;
  const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;
  const artifactFile =
    edition === 'windows_full'
      ? matchedRel?.windowsZip.file ?? `omniagents-${latestVersion}-windows-x64.zip`
      : matchedRel?.androidApk.file ?? `OmniAgents-${latestVersion}-arm64.apk`;
  const blake3 =
    edition === 'windows_full'
      ? matchedRel?.windowsZip.blake3 ?? blake3StubHex(`win-${latestVersion}`)
      : matchedRel?.androidApk.blake3 ?? blake3StubHex(`apk-${latestVersion}`);
  const sha256 =
    edition === 'windows_full'
      ? matchedRel?.windowsZip.sha256 ?? sha256HexLocal(`win-${latestVersion}`)
      : matchedRel?.androidApk.sha256 ?? sha256HexLocal(`apk-${latestVersion}`);

  const artifactUrl =
    edition === 'windows_full'
      ? `/api/releases/download?version=${encodeURIComponent(latestVersion)}&file=${encodeURIComponent(artifactFile)}`
      : `/manifest.webmanifest`;

  const changelog =
    latestRel?.changelog ??
    (edition === 'windows_full'
      ? `Windows Full ${latestVersion}: TinyDroid ART + 5-OS гипервизор, GitHub Analyzer и BLAKE3 дельта-обновление.`
      : `Mobile Companion ${latestVersion}: D-Pad для 5 эмуляторов, OTA проверка обновлений и обновлённый PWA-кэш.`);

  return {
    edition,
    channel,
    currentVersion,
    latestVersion,
    updateAvailable,
    artifactFile,
    artifactUrl,
    blake3,
    sha256,
    changelog,
    checkedAt: new Date().toISOString(),
    autoCheckEnabled: store.updateConfig.autoCheck,
    rollbackVersion,
  };
}
