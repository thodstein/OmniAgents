# COMPACT SKILL 25: vram-ram-perf-guard (Tier 0/1 <=1200 tok)
Goal: Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка
MCP: omni-perf-mcp, omni-gc-mcp
Phases: Implement, Verify
Rules: Plan -> .skeleton -> Atomic Diff -> Stop-Gates. Zero unwrap/stubs. Enforce PrivacyGate.
