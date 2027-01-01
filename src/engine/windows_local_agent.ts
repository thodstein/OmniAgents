export type WindowsActionVerdict = 'allow' | 'ask_hitl' | 'deny';
export type WindowsRiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type WindowsLlmBackendId = 'ollama' | 'lm_studio' | 'llama_cpp' | 'vllm';
export type WindowsLlmFormat = 'ollama' | 'openai';

export interface WindowsLlmBackendPreset {
  id: WindowsLlmBackendId;
  label: string;
  baseUrl: string;
  format: WindowsLlmFormat;
  defaultModel: string;
  port: number;
  endpointPath: string;
}

export const WINDOWS_LLM_BACKENDS: WindowsLlmBackendPreset[] = [
  {
    id: 'ollama',
    label: 'Ollama (:11434)',
    baseUrl: 'http://127.0.0.1:11434',
    format: 'ollama',
    defaultModel: 'qwen2.5-coder:7b',
    port: 11434,
    endpointPath: '/api/chat',
  },
  {
    id: 'lm_studio',
    label: 'LM Studio (:1234)',
    baseUrl: 'http://127.0.0.1:1234',
    format: 'openai',
    defaultModel: 'qwen2.5-coder-7b-instruct',
    port: 1234,
    endpointPath: '/v1/chat/completions',
  },
  {
    id: 'llama_cpp',
    label: 'llama.cpp (:8080)',
    baseUrl: 'http://127.0.0.1:8080',
    format: 'openai',
    defaultModel: 'local-model',
    port: 8080,
    endpointPath: '/v1/chat/completions',
  },
  {
    id: 'vllm',
    label: 'vLLM (:8000)',
    baseUrl: 'http://127.0.0.1:8000',
    format: 'openai',
    defaultModel: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    port: 8000,
    endpointPath: '/v1/chat/completions',
  },
];

export interface WindowsCommandClassification {
  command: string;
  verdict: WindowsActionVerdict;
  risk: WindowsRiskLevel;
  matchedRule: string;
  reason: string;
  readOnly: boolean;
}

export interface WindowsLocalActionProposal {
  action: string;
  command: string;
  reason: string;
  claimedRisk: string;
  classification: WindowsCommandClassification;
  effectiveVerdict: WindowsActionVerdict;
  overriddenByGuard: boolean;
}

interface GuardRule {
  id: string;
  verdict: WindowsActionVerdict;
  risk: WindowsRiskLevel;
  pattern: RegExp;
  reason: string;
}

const DENY_RULES: GuardRule[] = [
  {
    id: 'download_cradle_iex',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\b(invoke-expression|iex)\b|downloadstring\s*\(|downloadfile\s*\(|\b(irm|iwr|curl|wget)\b[^|;\n]*\|\s*(iex|invoke-expression|powershell|pwsh|sh|bash)\b/i,
    reason: 'Заблокирован download-cradle / динамическое выполнение кода (IEX).',
  },
  {
    id: 'encoded_powershell',
    verdict: 'deny',
    risk: 'critical',
    pattern: /-(enc|encodedcommand)\s+[A-Za-z0-9+/=]{12,}/i,
    reason: 'Заблокирован запуск обфусцированной Base64-команды PowerShell.',
  },
  {
    id: 'destructive_disk_format',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\b(format-volume|clear-disk|initialize-disk|diskpart|bcdedit|wbadmin)\b|vssadmin\s+delete\s+shadows/i,
    reason: 'Заблокирована деструктивная операция с дисками или загрузчиком Windows.',
  },
  {
    id: 'destructive_recursive_delete',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\b(remove-item|rm|ri|del|erase|rd|rmdir)\b.*(-recurse|-force|\/s\b|\/q\b).*([a-z]:\\?\s*$|\/+\s*$|\*|\bwindows\b|\bsystem32\b|\bprogram files\b)|\b(remove-item|rm|ri)\b\s+['"]?[a-z]:\\?['"]?\s*(-recurse|-force)/i,
    reason: 'Заблокировано рекурсивное или принудительное удаление системных каталогов / корня диска.',
  },
  {
    id: 'critical_system_process',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\b(stop-process|spps|kill|taskkill)\b.*\b(csrss|lsass|wininit|winlogon|services|smss|svchost|dwm|system)\b/i,
    reason: 'Заблокирована остановка критического системного процесса Windows.',
  },
  {
    id: 'registry_critical_mutation',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\breg(\.exe)?\s+(delete|add|save|import)\s+['"]?(hklm|hkey_local_machine)\b|\b(remove-item|set-itemproperty|new-itemproperty|new-item)\b.*\bhklm:/i,
    reason: 'Заблокировано изменение или удаление системной ветки реестра HKLM.',
  },
  {
    id: 'security_tampering',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\bset-mppreference\b.*disable|disable-windowsoptionalfeature|netsh\s+advfirewall\s+set.*state\s+off|set-executionpolicy\s+(-executionpolicy\s+)?bypass\b/i,
    reason: 'Заблокировано отключение Defender, брандмауэра или политики безопасности.',
  },
  {
    id: 'account_privilege_escalation',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\bnet(\.exe)?\s+(user|localgroup)\b.*(\/add|administrators|администраторы)|\b(new-localuser|add-localgroupmember)\b|\brunas(\.exe)?\s+\/user:/i,
    reason: 'Заблокировано создание учётных записей или повышение привилегий.',
  },
  {
    id: 'credential_dump',
    verdict: 'deny',
    risk: 'critical',
    pattern: /\b(mimikatz|sekurlsa|procdump.*lsass|comsvcs\.dll.*minidump)\b|reg\s+save\s+hklm\\(sam|security|system)/i,
    reason: 'Заблокирована попытка извлечения учётных данных Windows.',
  },
  {
    id: 'sensitive_secret_read',
    verdict: 'deny',
    risk: 'high',
    pattern: /\b(get-content|gc|type|cat|more|select-string)\b.*(\.env\b|id_rsa|\.pem\b|\.key\b|credentials\.json|secrets\.|password|apikey)/i,
    reason: 'Заблокировано чтение секретов, приватных ключей и файлов окружения (.env).',
  },
  {
    id: 'shutdown_reboot',
    verdict: 'deny',
    risk: 'high',
    pattern: /\b(stop-computer|restart-computer)\b|\bshutdown(\.exe)?\s+(\/s|\/r|-s|-r)\b/i,
    reason: 'Заблокировано удалённое выключение или перезагрузка компьютера.',
  },
];

const ASK_HITL_RULES: GuardRule[] = [
  {
    id: 'process_launch_control',
    verdict: 'ask_hitl',
    risk: 'medium',
    pattern: /\b(start-process|saps|stop-process|spps|restart-service|start-service|stop-service|taskkill)\b/i,
    reason: 'Запуск или остановка процессов/служб Windows требует явного подтверждения.',
  },
  {
    id: 'filesystem_mutation',
    verdict: 'ask_hitl',
    risk: 'high',
    pattern: /\b(new-item|set-content|add-content|out-file|copy-item|move-item|rename-item|remove-item|mkdir|md\s|ni\s|rm\s|del\s)\b/i,
    reason: 'Изменение, создание или удаление файлов требует подтверждения HITL.',
  },
  {
    id: 'clipboard_or_ui_control',
    verdict: 'ask_hitl',
    risk: 'medium',
    pattern: /\b(set-clipboard|sendkeys|wscript\.shell|mouse_event|set-cursorposition)\b|add-type.*user32/i,
    reason: 'Управление буфером обмена, окнами или вводом требует подтверждения HITL.',
  },
  {
    id: 'package_install_exec',
    verdict: 'ask_hitl',
    risk: 'high',
    pattern: /\b(winget|choco|scoop)\s+(install|upgrade|uninstall)|\b(pip|npm|pnpm|yarn)\s+install\b/i,
    reason: 'Установка или удаление пакетов требует подтверждения HITL.',
  },
  {
    id: 'network_request_mutate',
    verdict: 'ask_hitl',
    risk: 'medium',
    pattern: /\b(invoke-restmethod|invoke-webrequest|irm|iwr|start-bitstransfer|curl|wget)\b/i,
    reason: 'Внешний или изменяющий сетевой запрос требует подтверждения HITL.',
  },
  {
    id: 'registry_user_mutation',
    verdict: 'ask_hitl',
    risk: 'high',
    pattern: /\b(set-itemproperty|new-itemproperty|remove-itemproperty)\b|\breg(\.exe)?\s+(add|delete)\b/i,
    reason: 'Изменение пользовательских параметров или реестра требует подтверждения HITL.',
  },
  {
    id: 'scheduled_task_or_env',
    verdict: 'ask_hitl',
    risk: 'high',
    pattern: /\b(register-scheduledtask|unregister-scheduledtask|schtasks|setenvironmentvariable)\b/i,
    reason: 'Изменение планировщика задач или переменных среды требует подтверждения HITL.',
  },
];

const SAFE_HEAD_CMD_RE = /^(get-process|get-service|get-ciminstance|get-wmiobject|get-date|get-location|get-childitem|get-volume|get-disk|get-netipaddress|get-netadapter|get-nettcpconnection|get-clipboard|get-computerinfo|get-eventlog|get-winevent|get-content|get-item|test-path|resolve-path|test-netconnection|whoami|hostname|systeminfo|ipconfig|ver|git\s+(status|log|diff|branch))(\s|$)/i;

const SAFE_PIPE_STAGE_RE = /^(select-object|select|where-object|where|\?|sort-object|sort|format-table|ft|format-list|fl|measure-object|measure|out-string|convertto-json|group-object|foreach-object)\b/i;

const SHELL_CHAIN_DANGER_RE = /(;|&&|\|\||`|\$\()/;

export function classifyWindowsCommand(rawCommand: string): WindowsCommandClassification {
  const command = String(rawCommand || '').trim();
  if (!command) {
    return {
      command: '',
      verdict: 'deny',
      risk: 'high',
      matchedRule: 'empty_command',
      reason: 'Пустая команда отклонена политикой безопасности.',
      readOnly: true,
    };
  }

  for (const rule of DENY_RULES) {
    if (rule.pattern.test(command)) {
      return {
        command,
        verdict: rule.verdict,
        risk: rule.risk,
        matchedRule: rule.id,
        reason: rule.reason,
        readOnly: false,
      };
    }
  }

  for (const rule of ASK_HITL_RULES) {
    if (rule.pattern.test(command)) {
      return {
        command,
        verdict: rule.verdict,
        risk: rule.risk,
        matchedRule: rule.id,
        reason: rule.reason,
        readOnly: false,
      };
    }
  }

  // Allow safe read-only PowerShell pipelines without chaining/subexpressions
  if (!SHELL_CHAIN_DANGER_RE.test(command)) {
    const stages = command.split('|').map((s) => s.trim()).filter(Boolean);
    if (stages.length > 0 && SAFE_HEAD_CMD_RE.test(stages[0])) {
      const restSafe = stages.slice(1).every((st) => SAFE_PIPE_STAGE_RE.test(st));
      if (restSafe) {
        return {
          command,
          verdict: 'allow',
          risk: 'low',
          matchedRule: 'safe_readonly_powershell',
          reason: 'Безопасная read-only команда диагностики Windows — выполняется без блокировки.',
          readOnly: true,
        };
      }
    }
  }

  return {
    command,
    verdict: 'ask_hitl',
    risk: 'medium',
    matchedRule: 'unknown_command_hitl',
    reason: 'Неизвестная или составная команда — требуется ручное подтверждение HITL.',
    readOnly: false,
  };
}

export function buildLocalWindowsSystemPrompt(opts?: { osHint?: string; workspaceHint?: string }): string {
  const osHint = opts?.osHint?.trim() || 'Windows 11 PowerShell 7 / 5.1';
  const wsHint = opts?.workspaceHint?.trim() || '%USERPROFILE%';
  return [
    `Ты локальный системный агент управления ПК (${osHint}). Рабочий каталог: ${wsHint}.`,
    'Отвечай СТРОГО одним валидным JSON-объектом без пояснений вокруг:',
    '{"action":"inspect|launch|file|clipboard|service|reply","command":"<одна команда PowerShell или пусто для reply>","reason":"<кратко по-русски зачем>","risk":"low|medium|high|critical"}',
    'Предпочитай безопасные read-only команды: Get-Process, Get-Volume, Get-Service, Get-CimInstance, Get-NetIPAddress, Get-ChildItem, Get-Clipboard.',
    'Никогда не генерируй Invoke-Expression/iex, Base64-команды, удаление корня диска, изменение HKLM или отключение Defender.',
    'Если задачу можно решить текстовым ответом без запуска команды, верни action="reply" и command="".',
  ].join('\n');
}

function stripThinkingAndFences(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  return withoutThink;
}

export function parseLocalWindowsModelAction(rawText: string): WindowsLocalActionProposal {
  const cleaned = stripThinkingAndFences(String(rawText || ''));
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Локальная модель вернула ответ не в формате JSON { action, command, reason, risk }.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new Error('Не удалось разобрать JSON-команду от локальной модели.');
  }

  const action = String(parsed.action || 'inspect').trim().slice(0, 40) || 'inspect';
  const command = typeof parsed.command === 'string' ? parsed.command.trim() : '';
  const reason = String(parsed.reason || 'Предложено локальной моделью').trim().slice(0, 240);
  const claimedRisk = String(parsed.risk || 'low').trim().toLowerCase();

  if (action === 'reply' && !command) {
    return {
      action: 'reply',
      command: '',
      reason,
      claimedRisk,
      classification: {
        command: '',
        verdict: 'allow',
        risk: 'low',
        matchedRule: 'text_reply_only',
        reason: 'Только текстовый ответ без запуска PowerShell.',
        readOnly: true,
      },
      effectiveVerdict: 'allow',
      overriddenByGuard: false,
    };
  }

  const classification = classifyWindowsCommand(command);
  const claimedLow = claimedRisk === 'low' || claimedRisk === 'safe' || claimedRisk === '';
  const overriddenByGuard = claimedLow && classification.verdict !== 'allow';

  return {
    action,
    command,
    reason,
    claimedRisk,
    classification,
    effectiveVerdict: classification.verdict,
    overriddenByGuard,
  };
}

export function sanitizeWindowsLoopbackUrl(rawUrl: string): string {
  const fallback = 'http://127.0.0.1:11434';
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return fallback;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Поддерживаются только http:// или https:// loopback URL для локальной модели.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    throw new Error('В целях безопасности локальный Windows-агент принимает только loopback-адрес (127.0.0.1 / localhost).');
  }
  return trimmed.replace(/\/+$/, '');
}

export function getWindowsBackendPreset(id?: string | null): WindowsLlmBackendPreset {
  return WINDOWS_LLM_BACKENDS.find((b) => b.id === id) || WINDOWS_LLM_BACKENDS[0];
}

export function sanitizePsSingleQuoted(value: string): string {
  return String(value || '').replace(/'/g, "''");
}

export function sanitizeModelName(rawModel: string): string {
  const cleaned = String(rawModel || '').trim().replace(/[^\w.:/@-]/g, '').slice(0, 96);
  return cleaned || 'qwen2.5-coder:7b';
}

export function generateWindowsLocalAgentScript(opts: {
  httpBaseUrl: string;
  wsUrl: string;
  model: string;
  llmBaseUrl: string;
  llmFormat: WindowsLlmFormat;
  deviceName?: string;
}): string {
  const safeLlmBase = sanitizeWindowsLoopbackUrl(opts.llmBaseUrl);
  const safeModel = sanitizeModelName(opts.model);
  const safeDevice = sanitizePsSingleQuoted((opts.deviceName || 'Windows-Local-Agent').slice(0, 64));
  const safeHttpBase = sanitizePsSingleQuoted(String(opts.httpBaseUrl || 'http://localhost:3000').replace(/\/+$/, ''));
  const safeWsUrl = sanitizePsSingleQuoted(String(opts.wsUrl || 'ws://localhost:3000/ws/remote'));
  const format = opts.llmFormat === 'openai' ? 'openai' : 'ollama';

  return `# OmniAgents Windows Local Model Bridge (omni-windows-local-agent.ps1)
# Connects a loopback-only local LLM (Ollama / LM Studio / llama.cpp / vLLM) to Windows PowerShell
# with strict ALLOW / ASK_HITL / DENY safety guards. Zero external keys or download cradles.
[CmdletBinding()]
param(
  [string]$LlmBaseUrl = '${sanitizePsSingleQuoted(safeLlmBase)}',
  [string]$Model = '${sanitizePsSingleQuoted(safeModel)}',
  [ValidateSet('ollama', 'openai')]
  [string]$Format = '${format}',
  [string]$Once = '',
  [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
$DeviceName = '${safeDevice}'
$OmniHttpUrl = '${safeHttpBase}'
$OmniWsUrl = '${safeWsUrl}'

function Assert-LoopbackUrl {
  param([string]$Url)
  $uri = [System.Uri]$Url
  if ($uri.Host -notin @('127.0.0.1', 'localhost', '::1')) {
    throw "Loopback only policy: refused remote LLM URL '$Url'. Use 127.0.0.1 or localhost."
  }
}

function Get-OmniWindowsVerdict {
  param([string]$Command)
  $cmd = ($Command -as [string]).Trim()
  if ([string]::IsNullOrWhiteSpace($cmd)) {
    return @{ verdict = 'deny'; rule = 'empty_command'; reason = 'Пустая команда отклонена.' }
  }
  $denyPatterns = @(
    @{ id = 'download_cradle_iex'; rx = '(?i)\\b(invoke-expression|iex)\\b|downloadstring\\s*\\(|downloadfile\\s*\\(|\\b(irm|iwr|curl|wget)\\b[^|;\\n]*\\|\\s*(iex|invoke-expression|powershell|pwsh|sh|bash)\\b'; reason = 'Download-cradle / IEX blocked.' },
    @{ id = 'encoded_powershell'; rx = '(?i)-(enc|encodedcommand)\\s+[A-Za-z0-9+/=]{12,}'; reason = 'Base64 encoded command blocked.' },
    @{ id = 'destructive_disk'; rx = '(?i)\\b(format-volume|clear-disk|initialize-disk|diskpart|bcdedit|wbadmin)\\b|vssadmin\\s+delete\\s+shadows'; reason = 'Destructive disk/boot command blocked.' },
    @{ id = 'critical_process'; rx = '(?i)\\b(stop-process|kill|taskkill)\\b.*\\b(csrss|lsass|wininit|winlogon|services|smss|svchost|dwm|system)\\b'; reason = 'Critical Windows process protected.' },
    @{ id = 'hklm_mutation'; rx = '(?i)\\breg(\\.exe)?\\s+(delete|add|save|import)\\s+[''"]?(hklm|hkey_local_machine)\\b|\\bhklm:'; reason = 'HKLM registry modification blocked.' },
    @{ id = 'security_tampering'; rx = '(?i)\\bset-mppreference\\b.*disable|disable-windowsoptionalfeature|set-executionpolicy\\s+bypass'; reason = 'Security setting tampering blocked.' },
    @{ id = 'secret_read'; rx = '(?i)\\b(get-content|gc|type|cat|select-string)\\b.*(\\.env\\b|id_rsa|\\.pem\\b|\\.key\\b|credentials\\.json|password)'; reason = 'Secret/key file read blocked.' },
    @{ id = 'shutdown_reboot'; rx = '(?i)\\b(stop-computer|restart-computer)\\b|\\bshutdown(\\.exe)?\\s+(/s|/r|-s|-r)\\b'; reason = 'Remote shutdown/reboot blocked.' }
  )
  foreach ($d in $denyPatterns) {
    if ($cmd -match $d.rx) {
      return @{ verdict = 'deny'; rule = $d.id; reason = $d.reason }
    }
  }
  $askPatterns = @(
    @{ id = 'process_control'; rx = '(?i)\\b(start-process|stop-process|restart-service|start-service|stop-service|taskkill)\\b'; reason = 'Process or service control requires HITL approval.' },
    @{ id = 'filesystem_mutation'; rx = '(?i)\\b(new-item|set-content|add-content|out-file|copy-item|move-item|rename-item|remove-item|mkdir)\\b'; reason = 'File modification requires HITL approval.' },
    @{ id = 'clipboard_ui'; rx = '(?i)\\b(set-clipboard|sendkeys|wscript\\.shell)\\b|add-type.*user32'; reason = 'Clipboard/UI automation requires HITL approval.' },
    @{ id = 'package_install'; rx = '(?i)\\b(winget|choco|scoop)\\s+(install|upgrade|uninstall)'; reason = 'Package manager action requires HITL approval.' }
  )
  foreach ($a in $askPatterns) {
    if ($cmd -match $a.rx) {
      return @{ verdict = 'ask_hitl'; rule = $a.id; reason = $a.reason }
    }
  }
  if ($cmd -notmatch '(;|&&|\\|\\||\`|\\$\\()' -and $cmd -match '(?i)^(get-process|get-service|get-ciminstance|get-date|get-location|get-childitem|get-volume|get-disk|get-netipaddress|get-netadapter|get-nettcpconnection|get-clipboard|get-computerinfo|test-path|whoami|hostname|ipconfig|git\\s+(status|log|diff))(\\s|$)') {
    return @{ verdict = 'allow'; rule = 'safe_readonly_powershell'; reason = 'Safe read-only Windows command.' }
  }
  return @{ verdict = 'ask_hitl'; rule = 'unknown_command_hitl'; reason = 'Unknown command requires manual HITL confirmation.' }
}

function Invoke-LocalLlmAction {
  param([string]$UserTask)
  Assert-LoopbackUrl -Url $LlmBaseUrl
  $sysPrompt = @"
You are a local Windows desktop assistant ($DeviceName).
Reply STRICTLY with one JSON object:
{"action":"inspect|launch|file|clipboard|service|reply","command":"<single PowerShell command or empty>","reason":"<short Russian explanation>","risk":"low|medium|high|critical"}
Prefer safe read-only PowerShell commands (Get-Process, Get-Volume, Get-Service, Get-CimInstance, Get-NetIPAddress, Get-Clipboard).
Never output IEX, Base64 encoded commands, HKLM edits, or destructive deletes.
"@
  $base = $LlmBaseUrl.TrimEnd('/')
  if ($Format -eq 'ollama') {
    $uri = "$base/api/chat"
    $payload = @{
      model = $Model
      stream = $false
      messages = @(
        @{ role = 'system'; content = $sysPrompt },
        @{ role = 'user'; content = $UserTask }
      )
    } | ConvertTo-Json -Depth 6
    $resp = Invoke-RestMethod -Uri $uri -Method Post -ContentType 'application/json' -Body $payload -TimeoutSec 90
    $raw = [string]$resp.message.content
  } else {
    $uri = "$base/v1/chat/completions"
    $payload = @{
      model = $Model
      temperature = 0.1
      messages = @(
        @{ role = 'system'; content = $sysPrompt },
        @{ role = 'user'; content = $UserTask }
      )
    } | ConvertTo-Json -Depth 6
    $resp = Invoke-RestMethod -Uri $uri -Method Post -ContentType 'application/json' -Body $payload -TimeoutSec 90
    $raw = [string]$resp.choices[0].message.content
  }
  $clean = ($raw -replace '(?s)<think>.*?</think>', '').Trim()
  $clean = $clean -replace '(?s)^\`\`\`(?:json)?\\s*', '' -replace '(?s)\\s*\`\`\`$', ''
  $s = $clean.IndexOf('{')
  $e = $clean.LastIndexOf('}')
  if ($s -lt 0 -or $e -le $s) {
    throw "Model did not return valid JSON: $clean"
  }
  return ($clean.Substring($s, ($e - $s + 1)) | ConvertFrom-Json)
}

function Execute-GuardedAction {
  param([string]$UserTask)
  $proposal = Invoke-LocalLlmAction -UserTask $UserTask
  Write-Host "[Model] action=$($proposal.action) risk=$($proposal.risk) — $($proposal.reason)" -ForegroundColor Cyan
  if ($proposal.action -eq 'reply' -and [string]::IsNullOrWhiteSpace($proposal.command)) {
    return
  }
  $cmd = [string]$proposal.command
  $guard = Get-OmniWindowsVerdict -Command $cmd
  Write-Host "[Guard] $($guard.verdict.ToUpper()) ($($guard.rule)) :: $cmd" -ForegroundColor $(if ($guard.verdict -eq 'deny') { 'Red' } elseif ($guard.verdict -eq 'allow') { 'Green' } else { 'Yellow' })
  if ($guard.verdict -eq 'deny') {
    Write-Host "BLOCKED: $($guard.reason)" -ForegroundColor Red
    return
  }
  if ($guard.verdict -eq 'ask_hitl') {
    $ans = Read-Host "Approve execution? [y/N] ($($guard.reason))"
    if ($ans -notin @('y', 'Y', 'yes', 'YES', 'д', 'Д')) {
      Write-Host "Skipped by user." -ForegroundColor DarkGray
      return
    }
  }
  if ($CheckOnly) {
    Write-Host "[CheckOnly] Dry-run complete; command not executed." -ForegroundColor DarkCyan
    return
  }
  $sb = [scriptblock]::Create($cmd)
  & $sb
}

Assert-LoopbackUrl -Url $LlmBaseUrl
Write-Host "=== OmniAgents Windows Local Model Bridge ===" -ForegroundColor Cyan
Write-Host "LLM: $LlmBaseUrl ($Format) | Model: $Model"
Write-Host "Remote WebSocket Hub: $OmniWsUrl (Optional Node daemon: $OmniHttpUrl/api/remote/daemon-script?coder=omnicoder)"
Write-Host "Safety Guard: ALLOW (read-only) | ASK_HITL (interactive Y/N) | DENY (hard-blocked)"

if ($CheckOnly -and [string]::IsNullOrWhiteSpace($Once)) {
  $probe = Get-OmniWindowsVerdict -Command 'Get-Process'
  Write-Host "Self-check verdict for Get-Process: $($probe.verdict) ($($probe.rule))" -ForegroundColor Green
  exit 0
}

if (-not [string]::IsNullOrWhiteSpace($Once)) {
  Execute-GuardedAction -UserTask $Once
  exit 0
}

while ($true) {
  $task = Read-Host "OmniWin>"
  if ([string]::IsNullOrWhiteSpace($task)) { continue }
  if ($task -in @('exit', 'quit', 'q')) { break }
  try {
    Execute-GuardedAction -UserTask $task
  } catch {
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
  }
}
`;
}
