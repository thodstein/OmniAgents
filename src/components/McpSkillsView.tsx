import React, { useState } from 'react';
import { Play, Plus, Search } from 'lucide-react';
import { apiPost, type OmniAppState } from '../api/client';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
}

export const McpSkillsView: React.FC<Props> = ({ state, onRefresh }) => {
  const [subTab, setSubTab] = useState<'mcp' | 'skills'>('mcp');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<number>(0);
  const [invokeOutput, setInvokeOutput] = useState<string | null>(null);
  const [invokeError, setInvokeError] = useState<string | null>(null);

  // Agent Knowledge Write (omni-knowledge-write-mcp)
  const [newSkillId, setNewSkillId] = useState('');
  const [newSkillTitle, setNewSkillTitle] = useState('');
  const [newSkillKeywords, setNewSkillKeywords] = useState('');
  const [newSkillBody, setNewSkillBody] = useState('');
  const [skillNotice, setSkillNotice] = useState<string | null>(null);

  const domains = Array.from(
    new Map(state.mcpServers.map((s) => [s.domainId, s.domainName])).entries(),
  ).sort((a, b) => a[0] - b[0]);

  const filteredMcp = state.mcpServers.filter((s) => {
    if (selectedDomain > 0 && s.domainId !== selectedDomain) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.id.toLowerCase().includes(q) ||
      s.capabilities.toLowerCase().includes(q) ||
      s.domainName.toLowerCase().includes(q) ||
      s.tools.some((t) => t.toLowerCase().includes(q))
    );
  });

  const filteredSkills = state.skills.filter((sk) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      sk.id.toLowerCase().includes(q) ||
      sk.title.toLowerCase().includes(q) ||
      sk.category.toLowerCase().includes(q) ||
      sk.keywords.some((k) => k.toLowerCase().includes(q))
    );
  });

  const handleInvokeMcp = async (serverId: string, toolName: string) => {
    setInvokeError(null);
    setInvokeOutput(null);
    try {
      const res = await apiPost<{ result: { server: string; tool: string; output: string; blake3: string } }>('/api/mcp/invoke', {
        serverId,
        toolName,
        args: { dryRun: true, caller: 'OmniAgents-OS-Console' },
      });
      setInvokeOutput(`[JSON-RPC 2.0 OK] ${res.result.server}::${res.result.tool}\nBLAKE3: ${res.result.blake3.slice(0, 24)}…\n${res.result.output}`);
    } catch (err) {
      setInvokeError((err as Error).message);
    }
  };

  const handleRpcTest = async (method: 'initialize' | 'tools/list' | 'tools/call', toolName?: string, args?: Record<string, unknown>) => {
    setInvokeError(null);
    setInvokeOutput(null);
    try {
      const payload =
        method === 'tools/call'
          ? { jsonrpc: '2.0', id: Date.now(), method, params: { name: toolName, arguments: args ?? {} } }
          : { jsonrpc: '2.0', id: Date.now(), method };
      const res = await apiPost<Record<string, unknown>>('/api/mcp/rpc', payload);
      setInvokeOutput(`[POST /api/mcp/rpc · ${method}${toolName ? ` (${toolName})` : ''}]\n${JSON.stringify(res, null, 2).slice(0, 2600)}`);
    } catch (err) {
      setInvokeError((err as Error).message);
    }
  };

  const handleAddAgentSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSkillNotice(null);
    setInvokeError(null);
    try {
      const res = await apiPost<{ skill: { id: string }; writtenPath?: string; totalSkills: number }>('/api/knowledge/add-skill', {
        id: newSkillId,
        title: newSkillTitle,
        keywords: newSkillKeywords,
        compactBody: newSkillBody,
      });
      setNewSkillId('');
      setNewSkillTitle('');
      setNewSkillKeywords('');
      setNewSkillBody('');
      setSkillNotice(
        `Навык "${res.skill.id}" прошёл Shadow Eval и записан на диск${res.writtenPath ? ` (${res.writtenPath})` : ''} (всего ${res.totalSkills}).`,
      );
      await onRefresh();
    } catch (err) {
      setInvokeError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('mcp')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'mcp'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Каталог MCP ({state.mcpServers.length} серверов · 10 доменов)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('skills')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'skills'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Боевые навыки SKILL.md ({state.skills.length})
          </button>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Поиск через omni_discover_tools или фильтр навыков"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={subTab === 'mcp' ? 'omni_discover_tools(query)...' : 'Поиск по 50+ навыкам...'}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-md bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Live MCP JSON-RPC 2.0 Quick Tester */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-mono text-slate-500">JSON-RPC 2.0 (/api/mcp/rpc):</span>
        <button
          type="button"
          onClick={() => handleRpcTest('initialize')}
          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          initialize
        </button>
        <button
          type="button"
          onClick={() => handleRpcTest('tools/list')}
          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          tools/list
        </button>
        <button
          type="button"
          onClick={() => handleRpcTest('tools/call', 'omni_distill_status')}
          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          tools/call: omni_distill_status
        </button>
        <button
          type="button"
          onClick={() => handleRpcTest('tools/call', 'omni_ffmpeg_probe')}
          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          tools/call: omni_ffmpeg_probe
        </button>
      </div>

      {invokeOutput && (
        <pre className="p-4 text-xs font-mono rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap overflow-x-auto max-h-72">
          {invokeOutput}
        </pre>
      )}
      {invokeError && (
        <div role="alert" className="p-4 text-sm rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200">
          {invokeError}
        </div>
      )}

      {subTab === 'mcp' ? (
        <div className="space-y-4">
          {/* 10 Domains Filter Bar */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDomain(0)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                selectedDomain === 0
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Все 10 доменов ({state.mcpServers.length})
            </button>
            {domains.map(([id, name]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedDomain(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  selectedDomain === id
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {id}. {name}
              </button>
            ))}
          </div>

          {/* High-Density MCP Table */}
          <div className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">MCP-сервер</th>
                  <th className="py-2.5 px-4 font-medium">Домен · Стек</th>
                  <th className="py-2.5 px-4 font-medium">Возможности</th>
                  <th className="py-2.5 px-4 font-medium text-right">Вызов JSON-RPC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredMcp.map((srv) => (
                  <tr key={srv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {srv.id}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {srv.domainId}. {srv.domainName} · {srv.stack}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {srv.capabilities}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleInvokeMcp(srv.id, srv.tools[0])}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-blue-600 hover:text-white hover:border-blue-600 transition-colors"
                      >
                        <Play className="w-3 h-3" />
                        {srv.tools[0]}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Live Agent Knowledge Write (omni-knowledge-write-mcp) */}
          <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Дозапись новых знаний и навыков агентами (omni-knowledge-write-mcp + Shadow Eval)
            </h3>
            {skillNotice && (
              <div className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{skillNotice}</div>
            )}
            <form onSubmit={handleAddAgentSkill} className="mt-3 grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                aria-label="ID нового навыка"
                type="text"
                value={newSkillId}
                onChange={(e) => setNewSkillId(e.target.value)}
                placeholder="id-навыка (например rust-simd-audit)"
                className="md:col-span-3 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <input
                aria-label="Название навыка"
                type="text"
                value={newSkillTitle}
                onChange={(e) => setNewSkillTitle(e.target.value)}
                placeholder="Название и назначение навыка"
                className="md:col-span-4 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <input
                aria-label="Ключевые слова навыка"
                type="text"
                value={newSkillKeywords}
                onChange={(e) => setNewSkillKeywords(e.target.value)}
                placeholder="ключевые слова через запятую"
                className="md:col-span-3 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить SKILL
              </button>
              <input
                aria-label="Правило compact.md для нового навыка"
                type="text"
                value={newSkillBody}
                onChange={(e) => setNewSkillBody(e.target.value)}
                placeholder="Компактная инструкция (compact.md <= 1200 токенов) для Tier 0/1..."
                className="md:col-span-12 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </form>
          </section>

          {/* 50+ SKILL.md Core Pack Table */}
          <div className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium"># · SKILL.md</th>
                  <th className="py-2.5 px-4 font-medium">Категория</th>
                  <th className="py-2.5 px-4 font-medium">Описание</th>
                  <th className="py-2.5 px-4 font-medium">Активирует MCP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredSkills.map((sk) => (
                  <tr key={sk.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-xs whitespace-nowrap">
                      <span className="text-slate-400 mr-1.5 tabular-nums">{String(sk.index).padStart(2, '0')}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{sk.id}</span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {sk.category}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {sk.title}
                      {sk.source === 'agent_authored' && (
                        <span className="ml-2 text-blue-600 dark:text-blue-400 font-medium">· Дозаписано агентом</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-mono text-slate-500 dark:text-slate-400">
                      {sk.activatesMcp.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
