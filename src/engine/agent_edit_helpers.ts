export interface SurgicalEditResult {
  ok: boolean;
  content: string;
  matchCount: number;
  error?: string;
}

/**
 * Applies a surgical text replacement to an existing file content.
 * Strictly fails if searchText is empty, missing, or ambiguous (matches > 1 time)
 * to prevent accidental unintended edits.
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

  if (count === 0) {
    return {
      ok: false,
      content: original,
      matchCount: 0,
      error: 'Точный фрагмент searchText не найден в файле. Прочитайте файл через read_file и скопируйте точные строки.',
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
