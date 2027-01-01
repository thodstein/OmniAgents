export interface SurgicalEditResult {
  ok: boolean;
  content: string;
  matchCount: number;
  error?: string;
}

function reindentBlock(lines: string[], targetBaseIndent: string): string[] {
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  const minLeading =
    nonEmpty.length > 0
      ? Math.min(...nonEmpty.map((l) => (l.match(/^[ \t]*/) ?? [''])[0].length))
      : 0;
  return lines.map((l) => {
    if (l.trim().length === 0) return '';
    return targetBaseIndent + l.slice(minLeading);
  });
}

/**
 * Applies a surgical text replacement to an existing file content.
 * Strictly fails if searchText is empty, missing, or ambiguous (matches > 1 time)
 * to prevent accidental unintended edits.
 * If exact substring match returns 0, tries a strict unique line-trimmed block match
 * and preserves the target block's base indentation.
 */
export function applySurgicalEdit(
  original: string,
  searchText: string,
  replaceText: string,
): SurgicalEditResult {
  if (!searchText || searchText.length === 0) {
    return {
      ok: false,
      content: original,
      matchCount: 0,
      error: 'searchText не может быть пустым.',
    };
  }

  // Normalize CRLF -> LF internally for resilient matching while preserving original EOL style if CRLF
  const usesCrlf = original.includes('\r\n');
  const normOrig = usesCrlf ? original.replace(/\r\n/g, '\n') : original;
  const normSearch = searchText.replace(/\r\n/g, '\n');
  const normReplace = replaceText.replace(/\r\n/g, '\n');

  let count = 0;
  let idx = normOrig.indexOf(normSearch);
  while (idx !== -1) {
    count += 1;
    if (count > 1) break;
    idx = normOrig.indexOf(normSearch, idx + normSearch.length);
  }

  if (count === 1) {
    const pos = normOrig.indexOf(normSearch);
    const replaced = normOrig.slice(0, pos) + normReplace + normOrig.slice(pos + normSearch.length);

    if (replaced === normOrig) {
      return {
        ok: false,
        content: original,
        matchCount: 1,
        error: 'Предложенная замена совпадает с текущим содержимым файла (diff пуст).',
      };
    }

    return {
      ok: true,
      content: usesCrlf ? replaced.replace(/\n/g, '\r\n') : replaced,
      matchCount: 1,
    };
  }

  if (count > 1) {
    return {
      ok: false,
      content: original,
      matchCount: count,
      error: 'Фрагмент searchText встречается в файле несколько раз. Передайте больше окружающих строк для однозначного совпадения.',
    };
  }

  // Safe fallback: exact trimmed-line block match (ignoring leading/trailing spaces per line),
  // ONLY if every search line matches uniquely as a contiguous block.
  const searchLinesRaw = normSearch.replace(/\n$/, '').split('\n');
  const hasMeaningfulLine = searchLinesRaw.some((l) => l.trim().length > 0);
  if (hasMeaningfulLine) {
    const origLines = normOrig.split('\n');
    const searchTrimmed = searchLinesRaw.map((l) => l.trim());
    const matchedStarts: number[] = [];

    for (let i = 0; i <= origLines.length - searchTrimmed.length; i++) {
      let allMatch = true;
      for (let j = 0; j < searchTrimmed.length; j++) {
        if (origLines[i + j].trim() !== searchTrimmed[j]) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        matchedStarts.push(i);
        if (matchedStarts.length > 1) break;
      }
    }

    if (matchedStarts.length > 1) {
      return {
        ok: false,
        content: original,
        matchCount: matchedStarts.length,
        error: 'Фрагмент searchText (без учёта отступов) встречается несколько раз. Добавьте больше контекстных строк.',
      };
    }

    if (matchedStarts.length === 1) {
      const start = matchedStarts[0];
      const origFirstNonEmpty =
        origLines.slice(start, start + searchTrimmed.length).find((l) => l.trim().length > 0) ?? '';
      const baseIndent = (origFirstNonEmpty.match(/^[ \t]*/) ?? [''])[0];
      const rawReplaceLines = normReplace.replace(/\n$/, '').split('\n');
      const searchHasAnyIndent = searchLinesRaw.some((l) => /^[ \t]+\S/.test(l));
      const adjustedReplaceLines = searchHasAnyIndent
        ? rawReplaceLines
        : reindentBlock(rawReplaceLines, baseIndent);

      const nextLines = [
        ...origLines.slice(0, start),
        ...adjustedReplaceLines,
        ...origLines.slice(start + searchTrimmed.length),
      ];
      const replaced = nextLines.join('\n');
      if (replaced === normOrig) {
        return {
          ok: false,
          content: original,
          matchCount: 1,
          error: 'Предложенная замена совпадает с текущим содержимым файла (diff пуст).',
        };
      }
      return {
        ok: true,
        content: usesCrlf ? replaced.replace(/\n/g, '\r\n') : replaced,
        matchCount: 1,
      };
    }
  }

  const firstNonEmpty = searchLinesRaw.find((l) => l.trim().length > 0)?.trim().slice(0, 80) ?? '';
  return {
    ok: false,
    content: original,
    matchCount: 0,
    error: `Точный фрагмент searchText не найден в файле${firstNonEmpty ? ` (начало: "${firstNonEmpty}")` : ''}. Прочитайте файл через read_file и скопируйте точные строки.`,
  };
}

/**
 * Builds a clean unified diff for creating a brand-new workspace file.
 */
export function buildNewFileUnifiedDiff(
  filePath: string,
  content: string,
): { unifiedDiff: string; addedLines: number; removedLines: number } {
  const norm = content.replace(/\r\n/g, '\n');
  const lines = norm.length === 0 ? [] : norm.endsWith('\n') ? norm.slice(0, -1).split('\n') : norm.split('\n');
  const header = [
    `--- /dev/null`,
    `+++ b/${filePath}`,
    `@@ -0,0 +1,${lines.length} @@`,
  ];
  const body = lines.map((l) => `+${l}`);
  return {
    unifiedDiff: [...header, ...body].join('\n'),
    addedLines: lines.length,
    removedLines: 0,
  };
}

/**
 * Classifies a single line of a unified git/patch diff for consistent color rendering.
 */
export function classifyDiffLine(line: string): 'add' | 'remove' | 'hunk' | 'meta' | 'context' {
  if (line.startsWith('@@')) return 'hunk';
  if (
    line.startsWith('diff --git ') ||
    line.startsWith('index ') ||
    line.startsWith('--- ') ||
    line.startsWith('+++ ') ||
    line.startsWith('new file mode ') ||
    line.startsWith('deleted file mode ')
  ) {
    return 'meta';
  }
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'remove';
  return 'context';
}

/**
 * Parses `/diff <filePath> [optional task/review instruction]`.
 */
export function parseDiffCommandArgs(rawArgs: string): { filePath: string; instruction: string } {
  const trimmed = rawArgs.trim();
  if (!trimmed) {
    return { filePath: '', instruction: '' };
  }
  const match = trimmed.match(/^(\S+)(?:\s+([\s\S]+))?$/);
  if (!match) {
    return { filePath: trimmed, instruction: '' };
  }
  return {
    filePath: match[1].trim(),
    instruction: (match[2] ?? '').trim(),
  };
}

/**
 * Validates and normalizes a git commit message (rejects empty/control-only strings).
 */
export function sanitizeGitCommitMessage(raw: string): { ok: boolean; message: string; error?: string } {
  const cleaned = raw.replace(/\r/g, '').trim();
  if (!cleaned) {
    return { ok: false, message: '', error: 'Введите сообщение коммита.' };
  }
  if (cleaned.length > 500) {
    return { ok: false, message: cleaned.slice(0, 500), error: 'Сообщение коммита длиннее 500 символов.' };
  }
  return { ok: true, message: cleaned };
}
