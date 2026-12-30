import test from 'node:test';
import assert from 'node:assert/strict';
import { CORE_SKILLS_50, INITIAL_DONOR_TOOLS, MCP_SERVERS_72, AUTONOMY_FEATURES_48 } from './catalog';
import {
  AtomicTransactionSandbox,
  BudgetExceededError,
  BudgetRunwayGuard,
  compileOmniSyncForCoder,
  ContextEconomyEngine,
  evaluateDestructiveCommand,
  OmniMemoryCode,
  OmniSkillRouterV2,
  PrivacyGate,
  PrivacyViolationError,
  sanitizeJsonSchemaForGemini,
} from './core_engine';
import {
  buildNativePptxBase64,
  exportPortableOmnidistill,
  generatePresentationFromArticle,
  performAtomicDonorUpdate,
  recompileOmnidistillForModel,
  runOmniGcSweep,
  runShadowExamGate,
  verifyCitationAndRetractionGate,
} from './distill_slides_science';

test('Catalog completeness: 50 skills, 70+ MCP servers across 10 domains, 48 autonomy features, 8 donor domains', () => {
  assert.equal(CORE_SKILLS_50.length, 50);
  assert.ok(MCP_SERVERS_72.length >= 70, `Expected >=70 MCP servers, got ${MCP_SERVERS_72.length}`);
  const domains = new Set(MCP_SERVERS_72.map((m) => m.domainId));
  assert.equal(domains.size, 10);
  assert.equal(AUTONOMY_FEATURES_48.length, 48);
  const donorDomains = new Set(INITIAL_DONOR_TOOLS.map((d) => d.domain));
  assert.equal(donorDomains.size, 8);
});

test('Stop-Gate 1 (MCP + Economy): Lazy Hydration, Diff-Only Reread, RTK Clustering, Spill-to-File & read_slice', () => {
  const econ = new ContextEconomyEngine();
  const discovered = econ.discoverTools(MCP_SERVERS_72, 'distill', 5);
  assert.ok(discovered.some((s) => s.id === 'omni-distill-mcp'));

  const firstRead = econ.rereadWithDiffGuard('crates/omni-coder/src/lib.rs', 'pub fn run() -> bool { true }');
  assert.equal(firstRead.mode, 'full');
  const secondRead = econ.rereadWithDiffGuard('crates/omni-coder/src/lib.rs', 'pub fn run() -> bool { true }');
  assert.equal(secondRead.mode, 'unchanged');
  assert.ok(secondRead.output.startsWith('[unchanged, blake3='));

  const rawCargo = [
    'Compiling serde v1.0.210',
    'Compiling blake3 v1.5.5',
    'error[E0597]: `a` does not live long enough',
    'error[E0597]: `b` does not live long enough',
    'error[E0597]: `c` does not live long enough',
  ].join('\n');
  const rtk = econ.compressCliOutput(rawCargo);
  assert.equal(rtk.clusters.length, 1);
  assert.equal(rtk.clusters[0].count, 3);
  assert.ok(!rtk.compressed.includes('Compiling serde'));

  const hugeOutput = Array.from({ length: 240 }, (_, i) => `line-${i}: diagnostic payload record 0123456789`).join('\n');
  const spilled = econ.spillOrInline(hugeOutput);
  assert.equal(spilled.spilled, true);
  assert.ok(spilled.filePath.startsWith('.omni/tmp/out_'));
  const slice = econ.readSlice(spilled.id, 120, 3);
  assert.ok(slice.includes('line-120:'));
});

test('Stop-Gate 2 (SkillRouter v2): <15ms routing, Error Signature Trigger, phase unload, static prefix immutability', () => {
  const router = new OmniSkillRouterV2('CANONICAL AGENTS.core.md STATIC PREFIX', CORE_SKILLS_50);
  const res1 = router.route({
    repoFiles: ['Cargo.toml', 'crates/omni-sandbox/src/lib.rs'],
    diffFiles: ['crates/omni-sandbox/src/lib.rs'],
    intent: 'fix borrow lifetime error',
    phase: 'Debug',
    errorOutput: 'error[E0597]: `buf` does not live long enough',
    tier: 'Tier0Local',
  });
  assert.ok(res1.latencyMs < 15, `Expected <15ms, got ${res1.latencyMs}ms`);
  assert.ok(res1.selectedSkills.some((s) => s.id === 'rust-systems-strict'));
  assert.ok(res1.triggeredErrorSignatures.includes('E0597'));
  assert.ok(res1.selectedMcpTools.includes('omni_discover_tools'));

  const res2 = router.route({
    repoFiles: ['.github/workflows/release.yml'],
    diffFiles: ['.github/workflows/release.yml'],
    intent: 'publish github release',
    phase: 'Release',
    errorOutput: '',
    tier: 'Tier2Frontier',
  });
  assert.equal(res1.staticPrefixBlake3, res2.staticPrefixBlake3);
});

test('Stop-Gate 3 (Memory & AST): Project vs Global Brain isolation, .skeleton & Handoff', () => {
  const mem = new OmniMemoryCode('airgap-defense', 'AIRGAPPED_LOCAL_ONLY');
  mem.addDagNode({ id: 'n1', parentId: null, title: 'Audit zeroize', status: 'in_progress' });
  const okEp = mem.recordEpisode('PROJECT_BRAIN', 'Verified HKDF key wipe');
  assert.equal(okEp.partition, 'PROJECT_BRAIN');
  assert.throws(() => mem.recordEpisode('GLOBAL_BRAIN', 'Attempted leak'), PrivacyViolationError);

  const econ = new ContextEconomyEngine();
  const handoff = mem.buildHandoff(
    { 'src/lib.rs': 'pub fn verify_key(k: &[u8]) -> bool {\n  let x = 1 + 2;\n  !k.is_empty()\n}' },
    econ,
  );
  assert.ok(handoff.skeletons['src/lib.rs'].includes('pub fn verify_key(k: &[u8]) -> bool'));
  assert.ok(!handoff.skeletons['src/lib.rs'].includes('let x = 1 + 2;'));
});

test('Stop-Gate 4 (Sandbox & Atomic Rollback): dcg filter, Multi-File Atomic Rollback, Time-Travel Rollback', () => {
  assert.equal(evaluateDestructiveCommand('rm -rf /').verdict, 'DENY');
  assert.equal(evaluateDestructiveCommand('git push --force origin feature').verdict, 'HITL_APPROVAL');
  assert.equal(evaluateDestructiveCommand('cargo nextest run').verdict, 'ALLOW');

  const sandbox = new AtomicTransactionSandbox({
    'src/a.rs': 'fn a() { let x = 1; }',
    'src/b.rs': 'fn b() { let y = 2; }',
  });
  const failed = sandbox.executeAtomicBatch({
    'src/a.rs': 'fn a() { let x = 99; }',
    'src/b.rs': 'fn b() { let y = (1 + 2; }', // Invalid syntax
  });
  assert.equal(failed.committed, false);
  assert.equal(failed.rolledBack, true);
  assert.equal(sandbox.files.get('src/a.rs'), 'fn a() { let x = 1; }');

  // Time-Travel Rollback for non-Git file
  const snap = sandbox.captureSnapshot('notes/untracked.txt');
  sandbox.files.set('notes/untracked.txt', 'corrupted');
  assert.equal(sandbox.rollbackSnapshot(snap.snapshotId), true);
  assert.equal(sandbox.files.has('notes/untracked.txt'), false);
});

test('Stop-Gate 5 (Registry, Updater & Archive): broken canary triggers Atomic Rollback & archives old version with BLAKE3', () => {
  const rtk = INITIAL_DONOR_TOOLS.find((t) => t.id === 'rtk')!;
  const { updatedTool, result } = performAtomicDonorUpdate(rtk, true);
  assert.equal(result.success, false);
  assert.equal(result.rolledBack, true);
  assert.equal(updatedTool.pinnedVersion, rtk.pinnedVersion);
  assert.ok(result.archiveRecord.archivePath.startsWith('archive/tools/rtk-'));
  assert.equal(result.archiveRecord.blake3.length, 64);
});

test('Stop-Gate 6 (OmniGC): cleans tmp, archives dirty worktree to recovery/, detects AI slop', () => {
  const gc = runOmniGcSweep(
    [{ name: 'out_1234.log', sizeKb: 512 }],
    [{ branch: 'feat/broken-experiment', patch: '+fn wip() {}' }],
    { 'src/tmp_debug.rs': 'fn x() { dbg!(42); }' },
    [{ name: 'comfyui-sidecar', vramMb: 2800 }],
  );
  assert.equal(gc.removedTmpFiles, 1);
  assert.equal(gc.archivedDirtyWorktrees.length, 1);
  assert.ok(gc.archivedDirtyWorktrees[0].archivePath.startsWith('recovery/'));
  assert.ok(gc.aiSlopFindings.some((f) => f.pattern === 'dbg!('));
  assert.equal(gc.vramFreedMb, 2800);
});

test('Stop-Gate 7 (OmniDistill Portability): export .omnidistill.zst, recompile for Qwen & Gemma, block AIRGAPPED leak, Shadow Exam', () => {
  assert.throws(
    () =>
      exportPortableOmnidistill(
        [
          {
            id: 'airgap-1',
            timestamp: new Date().toISOString(),
            domainTag: 'rust_core',
            privacyScope: 'AIRGAPPED_LOCAL_ONLY',
            teacherModel: 'claude-opus',
            kind: 'orpo_correction',
            canonicalSystem: 'Strict Rust',
            activeToolsSchema: ['omni-ast-mcp'],
            messages: [{ role: 'user', content: 'Fix lifetime' }],
            chosen: 'Use owned String',
            rejected: 'Return dangling ref',
            verification: { stopGatesPassed: true, userApproved: true, qualityScore: 0.99 },
          },
        ],
        true,
      ),
    PrivacyViolationError,
  );

  const pkg = exportPortableOmnidistill(
    [
      {
        id: 'gen-1',
        timestamp: new Date().toISOString(),
        domainTag: 'rust_core',
        privacyScope: 'STANDARD_CLOUD_ALLOWED',
        teacherModel: 'claude-opus',
        kind: 'orpo_correction',
        canonicalSystem: 'Strict Rust token=sk-supersecret12345',
        activeToolsSchema: ['omni-ast-mcp'],
        messages: [{ role: 'user', content: 'Avoid unwrap' }],
        chosen: 'Return Result with thiserror',
        rejected: 'Call .unwrap()',
        verification: { stopGatesPassed: true, userApproved: true, qualityScore: 0.97 },
      },
    ],
    true,
  );
  assert.ok(pkg.filename.endsWith('.omnidistill.zst'));
  assert.ok(pkg.jsonlPayload.includes('[REDACTED_SECRET]'));
  assert.ok(!pkg.jsonlPayload.includes('sk-supersecret12345'));

  const qwen = recompileOmnidistillForModel(pkg.jsonlPayload, 'qwen_chatml');
  const gemma = recompileOmnidistillForModel(pkg.jsonlPayload, 'gemma3');
  assert.ok(qwen[0].renderedPrompt.includes('<|im_start|>assistant'));
  assert.ok(gemma[0].renderedPrompt.includes('<start_of_turn>model'));

  const exam = runShadowExamGate(0.76, pkg.recordCount + 12, 4, 0.02);
  assert.equal(exam.passed, true);
});

test('Stop-Gate 8 (PrivacyGate & BudgetRunwayGuard): external call blocked & step limit pauses for HITL', () => {
  const gate = new PrivacyGate('AIRGAPPED_LOCAL_ONLY');
  assert.throws(() => gate.assertExternalNetworkAllowed('https://api.anthropic.com'), PrivacyViolationError);

  const guard = new BudgetRunwayGuard(2, 100_000, 1800);
  guard.recordStep(1000);
  guard.recordStep(1000);
  assert.throws(() => guard.recordStep(500), BudgetExceededError);
  assert.equal(guard.pausedForHitl, true);
});

test('OmniSync (Antigravity >24KB split, Gemini schema sanitize), OmniSlides Verbatim 100% + OOXML .pptx, Citation Gate', async () => {
  const hugeRules = 'A'.repeat(28_000);
  const agy = compileOmniSyncForCoder('google_antigravity', hugeRules, 140, {});
  assert.ok(agy.files.some((f) => f.path.startsWith('.agents/rules/part_')));
  assert.ok(agy.warnings.some((w) => w.includes('128')));

  const sanitized = sanitizeJsonSchemaForGemini({ type: 'object', additionalProperties: false, properties: { x: { type: 'string', default: 'a', oneOf: [] } } });
  assert.equal('additionalProperties' in sanitized, false);

  const article = 'Автономная инженерная ОС OmniAgents гарантирует стопроцентную сохранность текста статьи при экспорте в нативный формат презентации без обрезаний и переписываний.';
  const deck = generatePresentationFromArticle(article, 'verbatim_100', '#1E3A5F', ['10.1038/s41586-021-03819-2']);
  assert.equal(deck.zeroTruncationGatePassed, true);
  assert.equal(deck.fidelityPct, 100);
  assert.ok(deck.slides[0].wcagContrastRatio >= 7.0);

  const pptx = await buildNativePptxBase64(deck);
  assert.ok(pptx.bytes > 500);
  assert.equal(pptx.blake3.length, 64);

  const fakeDoi = verifyCitationAndRetractionGate('10.9999/fake-study-2026');
  assert.equal(fakeDoi.verified, false);
  const retractedDoi = verifyCitationAndRetractionGate('10.1016/S0140-6736(97)11096-0');
  assert.equal(retractedDoi.retracted, true);
  assert.equal(retractedDoi.verified, false);
  const realDoi = verifyCitationAndRetractionGate('10.1038/s41586-021-03819-2');
  assert.equal(realDoi.verified, true);
  assert.equal(realDoi.evidenceGrade, '1A');
});
