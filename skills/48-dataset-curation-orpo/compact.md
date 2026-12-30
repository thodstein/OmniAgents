# COMPACT SKILL 48: dataset-curation-orpo (Tier 0/1 <=1200 tok)
Goal: Дедупликация >0.92, Replay Buffer 25%, gitleaks и изоляция airgapped
MCP: omni-distill-mcp, omni-sec-mcp
Phases: Verify, Release
Rules: Plan -> .skeleton -> Atomic Diff -> Stop-Gates. Zero unwrap/stubs. Enforce PrivacyGate.
