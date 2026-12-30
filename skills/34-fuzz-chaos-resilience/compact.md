# COMPACT SKILL 34: fuzz-chaos-resilience (Tier 0/1 <=1200 tok)
Goal: Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit
MCP: omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp
Phases: Verify, Debug
Rules: Plan -> .skeleton -> Atomic Diff -> Stop-Gates. Zero unwrap/stubs. Enforce PrivacyGate.
