#!/usr/bin/env node
// Standalone OmniRoute-compatible OpenAI Gateway Proxy (port 20128)
// Bridges local CLI coders (Claude Code, Codex CLI, Cursor, OpenCode) -> OmniAgents OS OmniRoute Gateway
// Usage: node scripts/omniroute-local-gateway.mjs
// Then set: OPENAI_BASE_URL=http://127.0.0.1:20128/v1

import http from 'node:http';

const PORT = Number(process.env.OMNIROUTE_PORT || 20128);
const UPSTREAM = process.env.OMNIAGENTS_OMNIROUTE_URL || 'http://127.0.0.1:3000/api/omniroute/v1';

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = req.url || '/';
  const cleanSuffix = reqUrl.startsWith('/v1/') ? reqUrl.slice(3) : reqUrl === '/v1' ? '/models' : reqUrl;
  const target = UPSTREAM + (cleanSuffix.startsWith('/') ? cleanSuffix : '/' + cleanSuffix);

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);

  try {
    const upstreamResp = await fetch(target, {
      method: req.method || 'GET',
      headers: {
        'Content-Type': req.headers['content-type'] || 'application/json',
        ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
      },
      ...(req.method !== 'GET' && req.method !== 'HEAD' ? { body } : {}),
    });
    const text = await upstreamResp.text();
    res.writeHead(upstreamResp.status, { 'Content-Type': upstreamResp.headers.get('content-type') || 'application/json' });
    res.end(text);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[OmniRoute] OpenAI-compatible gateway listening on http://127.0.0.1:' + PORT + '/v1 -> ' + UPSTREAM);
});
