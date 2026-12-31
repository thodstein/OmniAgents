/**
 * OmniAgents OS v8.1 — Local Hybrid Semantic Memory & AST Call-Graph Linker
 * 100% offline/airgapped capable: builds deterministic character n-gram + word
 * TF-IDF vector embeddings over saved OpenResearch dossiers, skills, and source
 * files (Rust/TS), extracts AST-lite symbols and caller->callee call graphs, and
 * generates D2 SVG dependency slices linking research claims to concrete code.
 */
import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex } from './core_engine';
import { renderD2SvgFallback } from './frankenstein_ts';

export type MemoryDocKind = 'research' | 'skill' | 'code_rust' | 'code_ts';

export interface AstSymbolRecord {
  id: string;
  name: string;
  kind: 'fn' | 'struct' | 'enum' | 'class' | 'interface';
  language: 'rust' | 'ts';
  file: string;
  line: number;
  signature: string;
  calls: string[];
}

export interface SemanticDocRecord {
  id: string;
  kind: MemoryDocKind;
  title: string;
  path: string;
  snippet: string;
  terms: string[];
  tfVector: Array<[string, number]>;
  norm: number;
  linkedSymbols: string[];
}

export interface SemanticMemoryIndex {
  version: string;
  builtAt: string;
  fingerprintBlake3: string;
  stats: {
    totalDocs: number;
    researchDocs: number;
    skillDocs: number;
    codeFiles: number;
    totalSymbols: number;
    totalCallEdges: number;
  };
  docs: SemanticDocRecord[];
  symbols: AstSymbolRecord[];
}

export interface SemanticSearchHit {
  docId: string;
  kind: MemoryDocKind;
  title: string;
  path: string;
  snippet: string;
  score: number;
  semanticScore: number;
  lexicalScore: number;
  linkedSymbols: Array<{
    name: string;
    kind: AstSymbolRecord['kind'];
    language: AstSymbolRecord['language'];
    file: string;
    line: number;
    signature: string;
    calls: string[];
    calledBy: string[];
  }>;
}

export interface SemanticLinkResult {
  query: string;
  dossierId?: string;
  elapsedMs: number;
  indexStats: SemanticMemoryIndex['stats'];
  hits: SemanticSearchHit[];
  astNodes: AstSymbolRecord[];
  callEdges: Array<{ from: string; to: string }>;
  d2GraphSource: string;
  d2GraphSvg: string;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'target', '.aistudio', '.omni', '.playwright-cli']);
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was', 'have', 'has', 'not',
  'but', 'all', 'can', 'will', 'use', 'used', 'using', 'true', 'false', 'null', 'const', 'let', 'var',
  'pub', 'return', 'import', 'export', 'type', 'interface', 'async', 'await', 'function', 'struct',
  'impl', 'self', 'mut', 'string', 'number', 'boolean', 'void', 'unknown', 'any', 'record', 'array',
  'как', 'что', 'это', 'для', 'или', 'при', 'без', 'под', 'над', 'все', 'его', 'она', 'они', 'быть',
]);

const RESERVED_CALLS = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'match', 'loop', 'return', 'new', 'typeof', 'instanceof',
  'String', 'Number', 'Boolean', 'Array', 'Object', 'Math', 'Date', 'JSON', 'Set', 'Map', 'RegExp',
  'Error', 'Promise', 'URL', 'Buffer', 'Ok', 'Err', 'Some', 'None', 'Vec', 'Box', 'Arc', 'format',
  'println', 'eprintln', 'vec', 'assert', 'assert_eq', 'require', 'parseInt', 'parseFloat', 'encodeURIComponent',
]);

function tokenizeForEmbedding(text: string): { words: string[]; ngrams: string[] } {
  const lowered = text.toLowerCase();
  const rawWords = lowered.split(/[^a-zа-яё0-9_]+/i).filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const words = rawWords.slice(0, 400);
  const ngrams: string[] = [];
  for (const w of words.slice(0, 120)) {
    if (w.length >= 3) {
      for (let i = 0; i <= w.length - 3 && i < 6; i++) {
        ngrams.push(`#${w.slice(i, i + 3)}`);
      }
    }
  }
  return { words, ngrams };
}

function buildCompactTfVector(text: string, maxDims = 64): { vector: Array<[string, number]>; norm: number; topTerms: string[] } {
  const { words, ngrams } = tokenizeForEmbedding(text);
  const counts = new Map<string, number>();
  for (const w of words) {
    counts.set(w, (counts.get(w) ?? 0) + 1.0);
  }
  for (const g of ngrams) {
    counts.set(g, (counts.get(g) ?? 0) + 0.35);
  }
  const sorted = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxDims)
    .map(([k, v]): [string, number] => [k, Number((1 + Math.log1p(v)).toFixed(4))]);
  let sqSum = 0;
  for (const [, v] of sorted) sqSum += v * v;
  const norm = Number(Math.sqrt(sqSum || 1).toFixed(4));
  const topTerms = sorted.filter(([k]) => !k.startsWith('#')).slice(0, 16).map(([k]) => k);
  return { vector: sorted, norm, topTerms };
}

function cosineSim(aVec: Array<[string, number]>, aNorm: number, bVec: Map<string, number>, bNorm: number): number {
  if (!aNorm || !bNorm) return 0;
  let dot = 0;
  for (const [k, v] of aVec) {
    const bv = bVec.get(k);
    if (bv !== undefined) dot += v * bv;
  }
  return Math.min(1, dot / (aNorm * bNorm));
}

function extractCallsFromSnippet(body: string, selfName: string): string[] {
  const calls = new Set<string>();
  const re = /\b([A-Za-z_][A-Za-z0-9_]{2,40})\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null && calls.size < 12) {
    const name = m[1];
    if (name !== selfName && !RESERVED_CALLS.has(name)) {
      calls.add(name);
    }
  }
  return Array.from(calls);
}

export function extractAstSymbolsFromFile(relPath: string, content: string): AstSymbolRecord[] {
  const isRust = relPath.endsWith('.rs');
  const isTs = /\.(ts|tsx)$/i.test(relPath) && !relPath.endsWith('.test.ts');
  if (!isRust && !isTs) return [];
  const language: 'rust' | 'ts' = isRust ? 'rust' : 'ts';
  const lines = content.split('\n');
  const symbols: AstSymbolRecord[] = [];

  for (let i = 0; i < lines.length && symbols.length < 40; i++) {
    const line = lines[i];
    let match: RegExpMatchArray | null = null;
    let kind: AstSymbolRecord['kind'] = 'fn';
    let name = '';

    if (isRust) {
      if ((match = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/))) {
        kind = 'fn';
        name = match[1];
      } else if ((match = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?struct\s+([A-Za-z_][A-Za-z0-9_]*)\b/))) {
        kind = 'struct';
        name = match[1];
      } else if ((match = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?enum\s+([A-Za-z_][A-Za-z0-9_]*)\b/))) {
        kind = 'enum';
        name = match[1];
      }
    } else {
      if ((match = line.match(/^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*[<(]/))) {
        kind = 'fn';
        name = match[1];
      } else if ((match = line.match(/^\s*(?:export\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)\b/))) {
        kind = 'class';
        name = match[1];
      } else if ((match = line.match(/^\s*(?:export\s+)?interface\s+([A-Za-z_][A-Za-z0-9_]*)\b/))) {
        kind = 'interface';
        name = match[1];
      }
    }

    if (!name || name.length < 2) continue;
    const bodyWindow = lines.slice(i, Math.min(lines.length, i + 28)).join('\n');
    const calls = kind === 'fn' ? extractCallsFromSnippet(bodyWindow, name) : [];
    symbols.push({
      id: `${relPath}:${i + 1}:${name}`,
      name,
      kind,
      language,
      file: relPath,
      line: i + 1,
      signature: line.trim().slice(0, 120),
      calls,
    });
  }
  return symbols;
}

function collectFiles(rootDir: string, startRel: string, exts: RegExp, maxFiles: number): string[] {
  const results: string[] = [];
  const startAbs = path.join(rootDir, startRel);
  if (!fs.existsSync(startAbs)) return results;

  const walk = (dirAbs: string, relDir: string) => {
    if (results.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (results.length >= maxFiles) return;
      if (ent.name.startsWith('.') && ent.name !== '.omni') continue;
      if (SKIP_DIRS.has(ent.name)) continue;
      const nextRel = path.posix.join(relDir, ent.name);
      const nextAbs = path.join(dirAbs, ent.name);
      if (ent.isDirectory()) {
        walk(nextAbs, nextRel);
      } else if (exts.test(ent.name)) {
        results.push(nextRel);
      }
    }
  };
  walk(startAbs, startRel);
  return results;
}

export function buildSemanticMemoryIndex(workspaceRoot: string, persistRoot?: string): SemanticMemoryIndex {
  const outRoot = persistRoot ?? workspaceRoot;
  const docs: SemanticDocRecord[] = [];
  const symbols: AstSymbolRecord[] = [];
  const fingerprintParts: string[] = [];

  // 1. Saved OpenResearch dossiers (.omni/research/*.json)
  const researchDirs = Array.from(
    new Set([path.join(workspaceRoot, '.omni', 'research'), path.join(outRoot, '.omni', 'research')]),
  );
  const seenResearchIds = new Set<string>();
  let researchDocs = 0;
  for (const rDir of researchDirs) {
    if (!fs.existsSync(rDir)) continue;
    for (const name of fs.readdirSync(rDir)) {
      if (!name.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(rDir, name), 'utf-8')) as {
          id?: string;
          topic?: string;
          markdownReport?: string;
          claims?: Array<{ statement: string }>;
          diskPath?: string;
        };
        if (!parsed.id || seenResearchIds.has(parsed.id)) continue;
        seenResearchIds.add(parsed.id);
        const body = `${parsed.topic ?? ''}\n${(parsed.claims ?? []).map((c) => c.statement).join('\n')}\n${(parsed.markdownReport ?? '').slice(0, 3000)}`;
        const emb = buildCompactTfVector(body);
        docs.push({
          id: `research:${parsed.id}`,
          kind: 'research',
          title: parsed.topic ?? parsed.id,
          path: parsed.diskPath ?? `.omni/research/${parsed.id}.md`,
          snippet: (parsed.claims?.[0]?.statement || parsed.topic || '').slice(0, 260),
          terms: emb.topTerms,
          tfVector: emb.vector,
          norm: emb.norm,
          linkedSymbols: [],
        });
        fingerprintParts.push(`res:${parsed.id}:${body.length}`);
        researchDocs += 1;
      } catch {
        // ignore invalid dossier file
      }
    }
  }

  // 2. Skills (skills/*/SKILL.md)
  const skillFiles = collectFiles(workspaceRoot, 'skills', /^SKILL\.md$/i, 80);
  let skillDocs = 0;
  for (const rel of skillFiles) {
    try {
      const content = fs.readFileSync(path.join(workspaceRoot, rel), 'utf-8').slice(0, 6000);
      const titleLine = content.split('\n').find((l) => l.startsWith('# '))?.replace(/^#\s+/, '') || path.dirname(rel);
      const emb = buildCompactTfVector(`${rel}\n${content}`);
      docs.push({
        id: `skill:${rel}`,
        kind: 'skill',
        title: titleLine.slice(0, 90),
        path: rel,
        snippet: content.replace(/\s+/g, ' ').slice(0, 240),
        terms: emb.topTerms,
        tfVector: emb.vector,
        norm: emb.norm,
        linkedSymbols: [],
      });
      fingerprintParts.push(`sk:${rel}:${content.length}`);
      skillDocs += 1;
    } catch {
      // skip unreadable
    }
  }

  // 3. Code files (crates/*.rs + src/*.ts,tsx)
  const rustFiles = collectFiles(workspaceRoot, 'crates', /\.rs$/i, 60);
  const tsFiles = collectFiles(workspaceRoot, 'src', /\.(ts|tsx)$/i, 60).filter((f) => !f.endsWith('.test.ts'));
  const codeFiles = [...rustFiles, ...tsFiles];

  for (const rel of codeFiles) {
    try {
      const content = fs.readFileSync(path.join(workspaceRoot, rel), 'utf-8').slice(0, 28_000);
      const extracted = extractAstSymbolsFromFile(rel, content);
      symbols.push(...extracted);
      const symNames = extracted.map((s) => s.name);
      const emb = buildCompactTfVector(`${rel}\n${symNames.join(' ')}\n${content.slice(0, 6000)}`);
      docs.push({
        id: `code:${rel}`,
        kind: rel.endsWith('.rs') ? 'code_rust' : 'code_ts',
        title: path.posix.basename(rel),
        path: rel,
        snippet: extracted.length > 0
          ? extracted.slice(0, 4).map((s) => `${s.kind} ${s.name} (L${s.line})`).join(' · ')
          : content.replace(/\s+/g, ' ').slice(0, 180),
        terms: emb.topTerms,
        tfVector: emb.vector,
        norm: emb.norm,
        linkedSymbols: symNames.slice(0, 16),
      });
      fingerprintParts.push(`code:${rel}:${content.length}:${extracted.length}`);
    } catch {
      // skip unreadable
    }
  }

  // Keep only call edges that point to known indexed symbols (real internal call graph)
  const knownNames = new Set(symbols.map((s) => s.name));
  let totalCallEdges = 0;
  for (const sym of symbols) {
    sym.calls = sym.calls.filter((c) => knownNames.has(c));
    totalCallEdges += sym.calls.length;
  }

  const index: SemanticMemoryIndex = {
    version: '8.1.0',
    builtAt: new Date().toISOString(),
    fingerprintBlake3: blake3Hex(fingerprintParts.join('|')),
    stats: {
      totalDocs: docs.length,
      researchDocs,
      skillDocs,
      codeFiles: codeFiles.length,
      totalSymbols: symbols.length,
      totalCallEdges,
    },
    docs,
    symbols,
  };

  const memDir = path.join(outRoot, '.omni', 'memory');
  fs.mkdirSync(memDir, { recursive: true });
  fs.writeFileSync(path.join(memDir, 'semantic-index.json'), JSON.stringify(index), 'utf-8');
  return index;
}

export function loadOrBuildSemanticIndex(workspaceRoot: string, persistRoot?: string): SemanticMemoryIndex {
  const outRoot = persistRoot ?? workspaceRoot;
  const idxPath = path.join(outRoot, '.omni', 'memory', 'semantic-index.json');
  if (fs.existsSync(idxPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(idxPath, 'utf-8')) as SemanticMemoryIndex;
      if (parsed && Array.isArray(parsed.docs) && Array.isArray(parsed.symbols) && parsed.docs.length > 0) {
        return parsed;
      }
    } catch {
      // rebuild below
    }
  }
  return buildSemanticMemoryIndex(workspaceRoot, persistRoot);
}

export function buildAstCallGraphD2(
  focusLabel: string,
  nodes: AstSymbolRecord[],
  edges: Array<{ from: string; to: string }>,
): { d2Source: string; d2Svg: string } {
  const safeFocus = focusLabel.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 20) || 'Query';
  const lines = ['direction: right'];
  if (edges.length > 0) {
    for (const e of edges.slice(0, 12)) {
      const a = e.from.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 24);
      const b = e.to.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 24);
      lines.push(`${a} -> ${b}: "calls"`);
    }
  } else {
    for (const n of nodes.slice(0, 6)) {
      const nm = n.name.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 24);
      lines.push(`${safeFocus} -> ${nm}: "${n.language}:${n.line}"`);
    }
  }
  if (lines.length === 1) {
    lines.push(`${safeFocus} -> NoDirectMatches: "0 symbols"`);
  }
  const d2Source = lines.join('\n');
  return { d2Source, d2Svg: renderD2SvgFallback(d2Source) };
}

export function querySemanticMemoryAndAst(
  workspaceRoot: string,
  query: string,
  options?: { persistRoot?: string; dossierId?: string; topK?: number; forceRebuild?: boolean },
): SemanticLinkResult {
  const started = performance.now();
  const idx = options?.forceRebuild
    ? buildSemanticMemoryIndex(workspaceRoot, options?.persistRoot)
    : loadOrBuildSemanticIndex(workspaceRoot, options?.persistRoot);

  let effectiveQuery = query.trim();
  if (options?.dossierId) {
    const doc = idx.docs.find((d) => d.id === `research:${options.dossierId}`);
    if (doc) {
      effectiveQuery = `${doc.title} ${doc.snippet} ${doc.terms.join(' ')}`.trim();
    }
  }
  if (!effectiveQuery) effectiveQuery = 'blake3 sandbox rollback openresearch';

  const qEmb = buildCompactTfVector(effectiveQuery);
  const qMap = new Map<string, number>(qEmb.vector);
  const qWords = tokenizeForEmbedding(effectiveQuery).words;
  const symbolByName = new Map<string, AstSymbolRecord>();
  const calledByMap = new Map<string, Set<string>>();

  for (const sym of idx.symbols) {
    if (!symbolByName.has(sym.name)) symbolByName.set(sym.name, sym);
    for (const target of sym.calls) {
      if (!calledByMap.has(target)) calledByMap.set(target, new Set());
      calledByMap.get(target)?.add(sym.name);
    }
  }

  const scoredDocs = idx.docs
    .map((doc) => {
      const semantic = cosineSim(doc.tfVector, doc.norm, qMap, qEmb.norm);
      const hay = `${doc.title} ${doc.path} ${doc.snippet} ${doc.terms.join(' ')}`.toLowerCase();
      let lexicalHits = 0;
      for (const w of qWords) {
        if (hay.includes(w)) lexicalHits += 1;
      }
      const lexical = qWords.length > 0 ? Math.min(1, lexicalHits / Math.min(6, qWords.length)) : 0;
      const score = Number((semantic * 0.58 + lexical * 0.42).toFixed(4));
      return { doc, score, semantic: Number(semantic.toFixed(4)), lexical: Number(lexical.toFixed(4)) };
    })
    .filter((entry) => entry.score > 0.04)
    .sort((a, b) => b.score - a.score);

  const topK = options?.topK ?? 10;
  const collectedSymbols = new Map<string, AstSymbolRecord>();

  const hits: SemanticSearchHit[] = scoredDocs.slice(0, topK).map(({ doc, score, semantic, lexical }) => {
    const linked = doc.linkedSymbols
      .map((name) => symbolByName.get(name))
      .filter((s): s is AstSymbolRecord => Boolean(s))
      .slice(0, 4)
      .map((s) => {
        collectedSymbols.set(s.name, s);
        return {
          name: s.name,
          kind: s.kind,
          language: s.language,
          file: s.file,
          line: s.line,
          signature: s.signature,
          calls: s.calls.slice(0, 5),
          calledBy: Array.from(calledByMap.get(s.name) ?? []).slice(0, 5),
        };
      });

    return {
      docId: doc.id,
      kind: doc.kind,
      title: doc.title,
      path: doc.path,
      snippet: doc.snippet,
      score,
      semanticScore: semantic,
      lexicalScore: lexical,
      linkedSymbols: linked,
    };
  });

  // Also rank AST symbols directly against query terms
  for (const sym of idx.symbols) {
    const symLow = `${sym.name} ${sym.file} ${sym.signature}`.toLowerCase();
    if (qWords.some((w) => w.length >= 4 && symLow.includes(w))) {
      collectedSymbols.set(sym.name, sym);
    }
    if (collectedSymbols.size >= 16) break;
  }

  const astNodes = Array.from(collectedSymbols.values()).slice(0, 14);
  const callEdges: Array<{ from: string; to: string }> = [];
  const edgeSeen = new Set<string>();
  for (const node of astNodes) {
    for (const callee of node.calls.slice(0, 4)) {
      const k = `${node.name}->${callee}`;
      if (!edgeSeen.has(k)) {
        edgeSeen.add(k);
        callEdges.push({ from: node.name, to: callee });
      }
    }
  }

  const { d2Source, d2Svg } = buildAstCallGraphD2(effectiveQuery.slice(0, 18), astNodes, callEdges);
  return {
    query: query.trim() || effectiveQuery.slice(0, 64),
    dossierId: options?.dossierId,
    elapsedMs: Number(Math.max(0.5, performance.now() - started).toFixed(2)),
    indexStats: idx.stats,
    hits,
    astNodes,
    callEdges,
    d2GraphSource: d2Source,
    d2GraphSvg: d2Svg,
  };
}
