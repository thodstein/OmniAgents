#!/usr/bin/env node
// Standalone Antigravity Add-Model Proxy (inspired by vahapogut/antigravity-add-model)
// Usage: node scripts/antigravity-add-model-proxy.mjs
// Then run Antigravity with: CLOUD_CODE_URL=http://127.0.0.1:50999 antigravity .

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.OMNI_AGY_PROXY_PORT || 50999);
const CONFIG_PATH = path.resolve(process.cwd(), '.omni/antigravity-proxy-catalog.json');

function loadCatalog() {
  if (fs.existsSync(CONFIG_PATH)) {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  }
  return {
    models: {
      'omni-local-qwen2.5-coder-7b': {
        displayName: 'Qwen2.5-Coder 7B (Ollama/llama.cpp)',
        model: 'omni-local-qwen2.5-coder-7b',
        upstreamBaseUrl: 'http://127.0.0.1:11434',
        upstreamModelId: 'qwen2.5-coder:7b-instruct-q4_K_M',
        upstreamFormat: 'ollama_chat',
        maxTokens: 8192,
      },
    },
    defaultAgentModelId: 'omni-local-qwen2.5-coder-7b',
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const catalog = loadCatalog();
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (url.pathname.includes('fetchAvailableModels') || url.pathname === '/v1/models') {
    const payload = url.pathname === '/v1/models'
      ? { object: 'list', data: Object.keys(catalog.models).map((id) => ({ id, object: 'model', owned_by: 'omniagents' })) }
      : catalog;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload, null, 2));
    return;
  }

  if (url.pathname.includes('loadCodeAssist')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ cloudaicompanionProject: 'omniagents-local', currentTier: { id: 'standard-tier', name: 'OmniAgents Proxy Tier' } }));
    return;
  }

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const rawBody = Buffer.concat(chunks).toString('utf8');
  let body = {};
  try { body = rawBody ? JSON.parse(rawBody) : {}; } catch {}

  const requested = String(body.model || catalog.defaultAgentModelId || '');
  const entry = catalog.models[requested] || Object.values(catalog.models)[0];
  if (!entry || !entry.upstreamBaseUrl) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Model ${requested} not found in ${CONFIG_PATH}` }));
    return;
  }

  try {
    const upstreamBase = entry.upstreamBaseUrl.replace(/\/+$/, '');
    const targetUrl = entry.upstreamFormat === 'ollama_chat'
      ? `${upstreamBase}/api/chat`
      : entry.upstreamFormat === 'anthropic_messages'
        ? `${upstreamBase}/v1/messages`
        : `${upstreamBase}/chat/completions`;
    const upstreamResp = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: entry.upstreamModelId, messages: body.messages || [{ role: 'user', content: JSON.stringify(body) }], stream: false }),
    });
    const txt = await upstreamResp.text();
    res.writeHead(upstreamResp.status, { 'Content-Type': 'application/json' });
    res.end(txt);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[OmniAgents] antigravity-add-model proxy listening on http://127.0.0.1:${PORT}`);
});
