#!/usr/bin/env node
/**
 * Self-contained offline bundle verifier for OmniAgents OS.
 * Runs cleanly on GitHub Actions or locally with ZERO external network access.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

const requiredDirs = ['src', 'server', 'skills', 'patches', 'canonical', 'crates/omni-frankenstein'];
for (const d of requiredDirs) {
  if (!fs.existsSync(path.join(root, d))) {
    errors.push(`Missing required directory: ${d}`);
  }
}

const skillDirs = fs
  .readdirSync(path.join(root, 'skills'), { withFileTypes: true })
  .filter((e) => e.isDirectory());
const missingSkillMd = skillDirs
  .filter((e) => !fs.existsSync(path.join(root, 'skills', e.name, 'SKILL.md')))
  .map((e) => e.name);
if (missingSkillMd.length > 0) {
  errors.push(`Skill folders missing SKILL.md: ${missingSkillMd.join(', ')}`);
}

const patchFiles = fs
  .readdirSync(path.join(root, 'patches'))
  .filter((f) => f.endsWith('.patch'));

const requiredEngineFiles = [
  'src/engine/catalog.ts',
  'src/engine/donor_integrations.ts',
  'src/engine/frankenstein_ts.ts',
  'src/engine/frankenstein_swarm.ts',
  'src/engine/local_mcp_engines.ts',
  'src/engine/youtube_research_engine.ts',
  'src/engine/offline_prompt_packs.ts',
  'src/engine/agent_power_features.ts',
  'src/engine/mobile_offline_queue.ts',
  'server/omniStore.ts',
  'server/securityMiddleware.ts',
  'src/components/YouTubeResearchWorkbench.tsx',
  'src/components/mobile/MobilePowerToolsSheet.tsx',
];
for (const f of requiredEngineFiles) {
  if (!fs.existsSync(path.join(root, f))) {
    errors.push(`Missing required embedded file: ${f}`);
  }
}

if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  errors.push('Missing built bundle dist/index.html (run npm run build first).');
}

const summary = {
  ok: errors.length === 0,
  skillFolders: skillDirs.length,
  patchFiles: patchFiles.length,
  embeddedEnginesChecked: requiredEngineFiles.length,
  errors,
};

console.log(JSON.stringify(summary, null, 2));
if (errors.length > 0) {
  process.exit(1);
}
