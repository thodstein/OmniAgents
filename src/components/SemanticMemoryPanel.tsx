import React, { useEffect, useState } from 'react';
import { Cpu, GitBranch, RefreshCw, Search, Sparkles } from 'lucide-react';
import { apiPost } from '../api/client';
import type { SemanticLinkResult } from '../engine/semantic_memory';
import { ExplainDisclosure } from './ExplainDisclosure';

interface Props {
  linkedDossierId?: string | null;
  linkedTopic?: string | null;
  onClearLink?: () => void;
}

export const SemanticMemoryPanel: React.FC<Props> = ({ linkedDossierId, linkedTopic, onClearLink }) => {
  const [query, setQuery] = useState('blake3 sandbox rollback openresearch');
  const [loading, setLoading] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<SemanticLinkResult | null>(null);

  const runSearch = async (overrideQuery?: string, dossierId?: string, forceRebuild = false) => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const q = (overrideQuery ?? query).trim() || 'blake3 sandbox';
      const res = await apiPost<SemanticLinkResult>('/api/memory/semantic/search', {
        query: q,
        dossierId,
        forceRebuild,
      });
      setResult(res);
      if (forceRebuild) {
        setNotice(`Индекс пересобран: ${res.indexStats.totalDocs} док. · ${res.indexStats.totalSymbols} AST-символов · ${res.indexStats.totalCallEdges} рёбер.`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
      setRebuilding(false);
    }
  };

  useEffect(() => {
    if (linkedDossierId) {
      const label = linkedTopic || linkedDossierId;
      setQuery(label);
      void runSearch(label, linkedDossierId, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedDossierId]);

  const handleRebuild = () => {
    setRebuilding(true);
    void runSearch(query, undefined, true);
  };

  const kindLabel = (k: string) => {
    if (k === 'research') return 'Досье';
    if (k === 'skill') return 'SKILL.md';
    if (k === 'code_rust') return 'Rust';
    return 'TS/TSX';
  };

  return (
    <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-500" />
            Локальная семантическая память и AST-граф вызовов (.omni/research + skills + crates + src)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Гибридный офлайн-поиск (n-gram TF-IDF косинусные эмбеддинги + лексика) с привязкой тезисов к реальным функциям Rust/TS
          </p>
        </div>
        <button
          type="button"
          onClick={handleRebuild}
          disabled={rebuilding || loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
          {rebuilding ? 'Пересборка...' : 'Пересобрать индекс'}
        </button>
      </div>

      <ExplainDisclosure
        compact
        title="Как работает семантическая память и AST-граф без внешних ключей?"
        what="Строит детерминированные векторные эмбеддинги (3-граммы символов + слова TF-IDF) поверх всех сохранённых досье OpenResearch, SKILL.md и исходников crates/ + src/, извлекает функции/структуры и граф вызовов."
        why="Работает даже в AIRGAPPED_LOCAL_ONLY за 0 ₽ и мгновенно связывает научные выводы с конкретными файлами, строками и вызываемыми функциями в проекте."
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onClearLink?.();
          void runSearch(query);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          aria-label="Семантический запрос по досье и коду"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Например: blake3 CAS rollback, openresearch, OAuth CSRF..."
          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Search className="w-3.5 h-3.5" />
          {loading ? 'Поиск...' : 'Найти и связать с AST'}
        </button>
      </form>

      {error && (
        <div role="alert" className="p-2.5 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono tabular-nums">
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Документов</div>
              <div className="font-bold text-slate-900 dark:text-slate-100">{result.indexStats.totalDocs}</div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Досье</div>
              <div className="font-bold text-indigo-600 dark:text-indigo-400">{result.indexStats.researchDocs}</div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">AST-символов</div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400">{result.indexStats.totalSymbols}</div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Рёбер вызовов</div>
              <div className="font-bold text-slate-900 dark:text-slate-100">{result.indexStats.totalCallEdges}</div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Время</div>
              <div className="font-bold text-slate-900 dark:text-slate-100">{result.elapsedMs} мс</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 space-y-2 max-h-96 overflow-y-auto pr-1">
              {result.hits.length === 0 ? (
                <div className="text-xs text-slate-500 p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                  Прямых совпадений не найдено — попробуйте другое ключевое слово или пересоберите индекс.
                </div>
              ) : (
                result.hits.map((h) => (
                  <div
                    key={h.docId}
                    className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="truncate">{h.title}</span>
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                        {kindLabel(h.kind)} · {Math.round(h.score * 100)}%
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400 truncate">{h.path}</div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">{h.snippet}</p>
                    {h.linkedSymbols.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px]">
                        {h.linkedSymbols.map((sym) => (
                          <button
                            key={`${h.docId}-${sym.name}-${sym.line}`}
                            type="button"
                            onClick={() => void runSearch(sym.name)}
                            className="px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                            title={sym.signature}
                          >
                            {sym.kind} {sym.name} (L{sym.line})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="lg:col-span-5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
                AST-граф вызовов (D2 SVG · {result.callEdges.length} связей)
              </div>
              <div className="p-2.5 rounded bg-white border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.d2GraphSvg)}`}
                  alt="AST граф вызовов функций"
                  className="max-w-full h-auto"
                />
              </div>
              <pre className="p-2.5 rounded bg-slate-950 text-emerald-300 font-mono text-[10px] border border-slate-800 whitespace-pre-wrap max-h-40 overflow-y-auto">
                {result.d2GraphSource}
              </pre>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
