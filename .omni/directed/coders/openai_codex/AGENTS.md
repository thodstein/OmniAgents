# AGENTS.core.md — OmniAgents v8.1 Canonical Engineering Contract

## 1. Strict Contour Boundaries
- **Contour 1 (Core, CLI, MCP Gateways, Memory, Sandbox, Android)**: Pure Rust (2021 Edition, Cargo Workspace) + Flutter 3.x / Dart (`flutter_rust_bridge` v2, Impeller, `omnicore_theme`). Strictly 0% Python, 0% Node.js, 0% Electron, 0% Docker.
- **Contour 2 (Optional PC Sidecar, Windows x64 Only)**: Isolated `OmniPyLab` environments managed exclusively by native Rust `astral-sh/uv` in `%AppData%\OmniCore\pylab\envs\<tool_id>\` for Unsloth, LLaMA-Factory, TRL/PEFT/bitsandbytes, Liger-Kernel, ComfyUI, Blender bridge, and 3D generators. Bound strictly to `127.0.0.1` with ephemeral Bearer tokens, Zero-Idle unload after 120–300s, hard VRAM Orchestrator ceiling `<= 5200 MB` (RTX 3060 6 GB).

## 2. Hard Production Invariants
- Zero stubs, zero `TODO`, zero `FIXME`, zero `unimplemented!()`, zero `todo!()`, zero debug `dbg!()` or `println!()` in production crates.
- Zero `.unwrap()` or `.expect()` in production Rust crates (`#![deny(clippy::unwrap_used, clippy::expect_used)]`); use typed `thiserror` errors exclusively.
- All secrets, API tokens, cookies, and encryption keys MUST be wrapped in `zeroize::Zeroizing` and scrubbed by gitleaks-class patterns prior to persistence or distillation.
- **PrivacyGate (`AIRGAPPED_LOCAL_ONLY` | `STRICT_LOCAL`)**: Any outbound cloud network call or attempt to export airgapped traces into the general `OmniDistill` dataset MUST immediately abort with `PrivacyViolation`.

## 3. Standard Engineering Execution Protocol
1. **Pre-Flight**: Prompt Cache Stability Guard locks static prefix (`AGENTS.core.md` + contracts).
2. **Plan**: Load top-3..5 skills (`OmniSkillRouter v2 <15ms`) and top-6..10 domain MCP tools via `omni_discover_tools`.
3. **Inspect**: Read AST `.skeleton` (`ruskel`/`tree-sitter`) before full file reads; reuse Diff-Only reread `[unchanged, blake3=...]`.
4. **Modify**: Apply `Multi-File Atomic Transactions` with `Pre-Tool BLAKE3` CAS snapshot and syntax rollback on error.
5. **Verify (Stop-Gates)**: Run `cargo fmt`, `cargo clippy -D warnings`, Test-Impact (`cargo-nextest`), Citation Gate (for scientific claims), and Zero-Truncation Gate (for verbatim decks).
6. **Distill & Archive**: Record verified golden traces / ORPO corrections into `.omnidistill.zst` (respecting `PrivacyGate`) and auto-archive superseded artifacts with BLAKE3 manifests in `archive/`.

# OmniAgents Capability Router Index

Направлено: **50** навыков, **72** MCP-серверов, **7** плагинов/движков.
Используйте MCP-инструмент `omni_discover_tools` / `omni_skill_read(skill_id)` для ленивой загрузки полного контекста без раздувания окна.

## Подключённые плагины и инструменты
- **omni-frankenstein**: Единый Pure-Rust бинарь: rtk-cluster, dcg-guard, ruskel-digest, gemini-sanitize, codex-mcp-toml, cc-switch-redact и др. (`.omni/donors/bin/omni-frankenstein`)
- **agentsync**: Синхронизация правил по кодерам с защитой >24 КБ и лимитом <=128 навыков (`.omni/donors/bin/agentsync`)
- **ast-grep**: Структурный AST-поиск и рефакторинг Rust / TypeScript / Dart (`.omni/donors/bin/ast-grep`)
- **d2**: Компиляция архитектурных диаграмм из текста DSL в чистый SVG (`.omni/donors/bin/d2`)
- **typst**: Миллисекундная сборка технических отчётов и слайдов в PDF 1.7 (`.omni/donors/bin/typst`)
- **dcg-pretool-hook**: Блокирует опасные команды (rm -rf /, sc delete, force push main) до выполнения агентом (`node scripts/omni-mcp-stdio.mjs (tool: omni_dcg_guard)`)
- **secret-redact-hook**: Автоматически маскирует API-ключи sk-*, ghp_*, AIza* до записи в память и логи (`node scripts/omni-mcp-stdio.mjs (tool: omni_secret_redact)`)

## Индекс MCP-серверов
- `omni-ast-mcp` (Код, AST, LSP, ТЗ): generate_skeleton, replace_symbol_body, list_ast_symbols
- `omni-lsp-mcp` (Код, AST, LSP, ТЗ): lsp_diagnostics, lsp_definition, lsp_references
- `omni-refactor-mcp` (Код, AST, LSP, ТЗ): ast_grep_search, ast_grep_rewrite
- `omni-spec-mcp` (Код, AST, LSP, ТЗ): tracey_verify, extract_requirements
- `omni-dep-graph-mcp` (Код, AST, LSP, ТЗ): dep_audit, bloat_report, unused_deps
- `omni-fs-mcp` (ФС, Git, GitHub, CI/Releases): read_file_diff, atomic_batch_write, read_slice
- `omni-git-mcp` (ФС, Git, GitHub, CI/Releases): git_worktree_create, git_bisect_run, git_diff_names
- `omni-github-mcp` (ФС, Git, GitHub, CI/Releases): gh_list_releases, gh_create_pr, gh_trigger_workflow
- `omni-ci-local-mcp` (ФС, Git, GitHub, CI/Releases): ci_run_gates, ci_validate_yaml
- `omni-release-factory-mcp` (ФС, Git, GitHub, CI/Releases): build_release_manifest, dispatch_release, verify_checksums
- `omni-search-mcp` (Поиск, Браузер, Доки, Наука): meta_search, fetch_clean_md
- `omni-browser-mcp` (Поиск, Браузер, Доки, Наука): cdp_navigate, cdp_axtree_som, cdp_capture_har
- `omni-docs-mcp` (Поиск, Браузер, Доки, Наука): docs_search_offline, pack_lockfile_docs
- `omni-doc-parse-mcp` (Поиск, Браузер, Доки, Наука): parse_document, extract_tables
- `omni-science-mcp` (Поиск, Браузер, Доки, Наука): science_search, grade_evidence
- `omni-med-verify-mcp` (Поиск, Браузер, Доки, Наука): med_trial_lookup, drug_safety_check
- `omni-citation-gate-mcp` (Поиск, Браузер, Доки, Наука): verify_doi_pmid, check_retraction_status
- `omni-build-mcp` (Сборка, Отладка, Тесты, Перф): build_rtk, cluster_compiler_errors
- `omni-debug-mcp` (Сборка, Отладка, Тесты, Перф): analyze_crashdump, dap_step
- `omni-perf-mcp` (Сборка, Отладка, Тесты, Перф): profile_flamegraph, vram_budget_check
- `omni-test-gen-mcp` (Сборка, Отладка, Тесты, Перф): run_test_impact, run_mutation_suite
- `omni-repl-mcp` (Сборка, Отладка, Тесты, Перф): repl_eval, repl_reset
- `omni-fuzz-mcp` (Сборка, Отладка, Тесты, Перф): fuzz_target, insta_review
- `omni-chaos-mcp` (Сборка, Отладка, Тесты, Перф): inject_fault, verify_recovery
- `omni-async-trace-mcp` (Сборка, Отладка, Тесты, Перф): inspect_tokio_tasks, detect_deadlocks
- `omni-db-mcp` (БД, API, Сеть, Крипто): db_explain, db_migrate_dryrun
- `omni-api-mcp` (БД, API, Сеть, Крипто): api_probe, mock_server_start
- `omni-net-diag-mcp` (БД, API, Сеть, Крипто): roadshield_route_test, check_dns_webrtc_leak
- `omni-crypto-audit-mcp` (БД, API, Сеть, Крипто): audit_zeroize, verify_blake3_tree
- `omni-win-sys-mcp` (Windows и Окружение): win_service_status, job_object_kill
- `omni-env-doctor-mcp` (Windows и Окружение): doctor_check, doctor_heal
- `omni-uia-win-mcp` (Windows и Окружение): uia_tree, uia_click, xcap_window
- `omni-adb-mcp` (Android, ADB и UI QA): adb_devices, adb_gfxinfo, adb_hot_reload
- `omni-android-qa-mcp` (Android, ADB и UI QA): maestro_run, flutter_tree
- `omni-visual-qa-mcp` (Android, ADB и UI QA): dssim_compare, golden_update
- `omni-adb-chaos-mcp` (Android, ADB и UI QA): scrcpy_record_crash, adb_toggle_airplane
- `omni-memory-mcp` (Память, Безопасность, Архив, Гигиена): memory_query, memory_handoff, dag_update
- `omni-guard-mcp` (Память, Безопасность, Архив, Гигиена): dcg_evaluate, cas_snapshot, cas_rollback
- `omni-sec-mcp` (Память, Безопасность, Архив, Гигиена): gitleaks_scan, privacy_gate_check
- `omni-gc-mcp` (Память, Безопасность, Архив, Гигиена): gc_run_sweep, gc_reap_vram
- `omni-archive-mcp` (Память, Безопасность, Архив, Гигиена): archive_version, archive_list, archive_restore
- `omni-knowledge-write-mcp` (Память, Безопасность, Архив, Гигиена): knowledge_propose_skill, knowledge_commit
- `omni-3d-cad-mcp` (3D, Фото, Видео, Аудио, Презентации): cad_build_solid, cad_export_mesh
- `omni-3d-kit-mcp` (3D, Фото, Видео, Аудио, Презентации): glb_validate, glb_meshopt
- `omni-image-mcp` (3D, Фото, Видео, Аудио, Презентации): svg_to_webp, strip_exif_blur_pii
- `omni-design-mcp` (3D, Фото, Видео, Аудио, Презентации): wcag_contrast_audit, compute_scrim
- `omni-ffmpeg-mcp` (3D, Фото, Видео, Аудио, Презентации): ffmpeg_dry_run, generate_contact_sheet, detect_scenes
- `omni-audio-mcp` (3D, Фото, Видео, Аудио, Презентации): whisper_transcribe, sherpa_tts, normalize_r128
- `omni-slides-mcp` (3D, Фото, Видео, Аудио, Презентации): build_pptx_verbatim, build_pptx_executive, verify_zero_truncation
- `omni-typst-mcp` (3D, Фото, Видео, Аудио, Презентации): typst_compile_pdf, typst_render_png
- `omni-diagram-mcp` (3D, Фото, Видео, Аудио, Презентации): d2_render_svg, chart_to_svg
- `omni-article-ingest-mcp` (3D, Фото, Видео, Аудио, Презентации): ingest_article, extract_sections
- `omni-briefing-mcp` (3D, Фото, Видео, Аудио, Презентации): publish_multi_format, generate_audio_briefing
- `omni-blender-mcp` (3D, Фото, Видео, Аудио, Презентации): blender_render_6views, blender_turntable_diff
- `omni-comfyui-mcp` (3D, Фото, Видео, Аудио, Презентации): comfy_run_graph, comfy_free_vram
- `omni-3d-gen-mcp` (3D, Фото, Видео, Аудио, Презентации): gen_3d_mesh, retopo_preview
- `omni-workspace-bridge-mcp` (Экосистема, Апдейтер и Дистилляция): bridge_sync_hub, live_notch_notify
- `omni-promptlab-mcp` (Экосистема, Апдейтер и Дистилляция): prompt_bench, token_budget_check
- `omni-switch-mcp` (Экосистема, Апдейтер и Дистилляция): switch_select_account, switch_failover_429
- `omni-triggers-mcp` (Экосистема, Апдейтер и Дистилляция): trigger_register, clipboard_parse_stacktrace
- `omni-voice-pair-mcp` (Экосистема, Апдейтер и Дистилляция): voice_session_start, voice_command_dispatch
- `omni-updater-mcp` (Экосистема, Апдейтер и Дистилляция): check_app_update, sync_donor_tool, rollback_donor_tool
- `omni-distill-mcp` (Экосистема, Апдейтер и Дистилляция): distill_collect, distill_export_zst, distill_recompile_model, distill_train_qlora
- `omni-eval-mcp` (Экосистема, Апдейтер и Дистилляция): eval_shadow_exam, eval_promote_lora
- `omni-swarm-mcp` (Экосистема, Апдейтер и Дистилляция): swarm_dispatch, swarm_arbitrate
- `omni-sync-mcp` (Экосистема, Апдейтер и Дистилляция): omnisync_compile, omnisync_validate_antigravity
- `omni-replay-mcp` (Экосистема, Апдейтер и Дистилляция): session_replay, session_fork_step
- `omni-mobile-sync-mcp` (Экосистема, Апдейтер и Дистилляция): mobile_pair_qr, mobile_ota_push
- `omni-budget-mcp` (Экосистема, Апдейтер и Дистилляция): budget_status, budget_resume_hitl
- `omni-context-xray-mcp` (Экосистема, Апдейтер и Дистилляция): xray_breakdown, xray_prune_node
- `omni-watcher-mcp` (Экосистема, Апдейтер и Дистилляция): watcher_list, watcher_trigger
- `omni-discover-meta-mcp` (Экосистема, Апдейтер и Дистилляция): omni_discover_tools

## Индекс боевых навыков SKILL.md
- `arch-spec-to-contract` [Explore/Plan] — [arch-spec-to-contract] Трансляция ТЗ в строгий Contract Freeze, трейты и схемы. Активирует MCP: omni-spec-mcp, omni-ast-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `spec-traceability-guard` [Plan/Verify/Review] — [spec-traceability-guard] Трассировка требований [REQ-ID] через tracey без потерь. Активирует MCP: omni-spec-mcp, omni-fs-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `token-context-hygiene` [Explore/Plan/Implement] — [token-context-hygiene] 8-уровневая экономия токенов (Prompt Cache, .skeleton, rtk, Spill). Активирует MCP: omni-ast-mcp, omni-memory-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `rust-systems-strict` [Implement/Debug/Review] — [rust-systems-strict] Pure Rust 2021, 0 unwrap/expect, thiserror, lifetimes и borrow checker. Активирует MCP: omni-ast-mcp, omni-lsp-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `win32-session0-services` [Implement/Debug] — [win32-session0-services] Службы Windows Session 0, Job Objects, Event Viewer и IPC. Активирует MCP: omni-win-sys-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `win-crashdump-forensics` [Debug] — [win-crashdump-forensics] Анализ Windows crash dumps, PDB-символов и stack trace. Активирует MCP: omni-debug-mcp, omni-win-sys-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `flutter-rust-bridge-ui` [Implement/Debug] — [flutter-rust-bridge-ui] Flutter 3.x + Impeller + flutter_rust_bridge v2 FFI генерация. Активирует MCP: omni-lsp-mcp, omni-adb-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `ui-design-system-wcag` [Plan/Implement/Review] — [ui-design-system-wcag] Дизайн-система omnicore_theme, контраст WCAG AA/AAA и типографика. Активирует MCP: omni-design-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `android-ndk-adb-loop` [Implement/Debug/Verify] — [android-ndk-adb-loop] Сборка ARM64 NDK, Wi-Fi/USB ADB hot-reload и logcat диагностика. Активирует MCP: omni-adb-mcp, omni-android-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `adb-perf-battery-audit` [Verify/Review] — [adb-perf-battery-audit] Профилирование dumpsys gfxinfo, jank frames и батареи на Android. Активирует MCP: omni-adb-mcp, omni-perf-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `protocol-quic-p2p-mcp` [Plan/Implement] — [protocol-quic-p2p-mcp] iroh QUIC P2P, Noise_IK спаривание, JSON-RPC 2.0 ACP и MCP. Активирует MCP: omni-net-diag-mcp, omni-api-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `api-contract-mocking` [Plan/Verify] — [api-contract-mocking] Контрактное тестирование HTTP/gRPC/WS и детерминированные моки. Активирует MCP: omni-api-mcp, omni-test-gen-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `crypto-sqlcipher-zeroize` [Implement/Review] — [crypto-sqlcipher-zeroize] Master DEK, HKDF-SHA256, SQLCipher, zeroize::Zeroizing и BLAKE3. Активирует MCP: omni-crypto-audit-mcp, omni-sec-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `db-sqlite-migrations-perf` [Implement/Debug] — [db-sqlite-migrations-perf] SQLite WAL, FTS5, sqlite-vec индексы, EXPLAIN QUERY PLAN и миграции. Активирует MCP: omni-db-mcp, omni-perf-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `free-web-research-verify` [Explore/Plan] — [free-web-research-verify] Бесплатный мета-поиск (0 ₽) с HTML->Markdown и защитой от injection. Активирует MCP: omni-search-mcp, omni-docs-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `browser-cdp-automation` [Explore/Verify] — [browser-cdp-automation] Чистый Rust chromiumoxide CDP, AdBlock, AXTree + Set-of-Mark и HAR. Активирует MCP: omni-browser-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `offline-knowledge-packing` [Explore/Release] — [offline-knowledge-packing] Упаковка документации из lock-файлов в Tantivy + Zstd Offline Packs. Активирует MCP: omni-docs-mcp, omni-archive-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `security-redteam-audit` [Review/Verify] — [security-redteam-audit] Red-Team аудит уязвимостей, SSRF, path traversal, gitleaks и PrivacyGate. Активирует MCP: omni-sec-mcp, omni-guard-mcp, omni-crypto-audit-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `dependency-supply-chain-audit` [Review/Release] — [dependency-supply-chain-audit] Проверка CVE, лицензий и неиспользуемых крейтов (cargo-deny/udeps/bloat). Активирует MCP: omni-dep-graph-mcp, omni-sec-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `root-cause-debugger` [Debug] — [root-cause-debugger] Repro-First отладка: минимальный тест воспроизведения -> фикс первопричины. Активирует MCP: omni-debug-mcp, omni-repl-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `git-bisect-archaeology` [Debug] — [git-bisect-archaeology] Автоматический git bisect Hunter через gitoxide для поиска регрессий. Активирует MCP: omni-git-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `mutation-property-testing` [Verify] — [mutation-property-testing] Property-based тесты (proptest), мутационное тестирование и Test-Impact. Активирует MCP: omni-test-gen-mcp, omni-build-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `cross-model-reviewer` [Review] — [cross-model-reviewer] Кросс-модельное ревью патчей и Best-of-N арбитраж без предвзятости. Активирует MCP: omni-git-mcp, omni-switch-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `ai-slop-cleanup-refactor` [Review/Release] — [ai-slop-cleanup-refactor] Вычищение AI slop (tmp_*, dbg!, todo!, мёртвый код) и ast-grep рефакторинг. Активирует MCP: omni-refactor-mcp, omni-gc-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `vram-ram-perf-guard` [Implement/Verify] — [vram-ram-perf-guard] Контроль потолка <= 5.2 ГБ VRAM RTX 3060, RAM 32 ГБ и Zero-Idle выгрузка. Активирует MCP: omni-perf-mcp, omni-gc-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `local-llm-prompt-tuning` [Plan/Implement] — [local-llm-prompt-tuning] Сжатие промптов под compact.md <= 1200 токенов для локальных 3B–8B моделей. Активирует MCP: omni-promptlab-mcp, omni-distill-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `media-3d-cad-mesh-qa` [Implement/Verify] — [media-3d-cad-mesh-qa] B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android. Активирует MCP: omni-3d-cad-mcp, omni-3d-kit-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `media-blender-vlm-loop` [Implement/Verify] — [media-blender-vlm-loop] Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM. Активирует MCP: omni-blender-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `media-photo-video-nvenc` [Implement/Verify] — [media-photo-video-nvenc] FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper. Активирует MCP: omni-ffmpeg-mcp, omni-image-mcp, omni-audio-mcp, omni-comfyui-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `release-omnimod-factory` [Release] — [release-omnimod-factory] Упаковка подключаемого модуля .omnimod для omnicore_hub с BLAKE3. Активирует MCP: omni-release-factory-mcp, omni-archive-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `windows-uia-desktop-qa` [Verify] — [windows-uia-desktop-qa] Автономное UI-тестирование Windows через uiautomation-rs и xcap. Активирует MCP: omni-uia-win-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `android-chaos-offline-qa` [Verify] — [android-chaos-offline-qa] ADB Chaos, обрывы сети, scrcpy-запись падений и Maestro сценарии. Активирует MCP: omni-adb-chaos-mcp, omni-android-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `visual-golden-regression` [Verify/Review] — [visual-golden-regression] Сравнение скриншотов Golden Master по dssim-core и Before/After слайдер. Активирует MCP: omni-visual-qa-mcp, omni-image-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `fuzz-chaos-resilience` [Verify/Debug] — [fuzz-chaos-resilience] Фаззинг cargo-fuzz/bolero, insta snapshot-тесты и tokio-console deadlock audit. Активирует MCP: omni-fuzz-mcp, omni-chaos-mcp, omni-async-trace-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `cross-repo-polyglot-sync` [Implement/Verify] — [cross-repo-polyglot-sync] Кросс-репозиторные полиглот-транзакции Rust + Dart + TS с откатом. Активирует MCP: omni-git-mcp, omni-fs-mcp, omni-workspace-bridge-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `science-evidence-factcheck` [Explore/Verify] — [science-evidence-factcheck] Фактчекинг по PubMed, OpenAlex, Semantic Scholar, arXiv с грейдингом 1A–4. Активирует MCP: omni-science-mcp, omni-citation-gate-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `medical-literature-audit` [Explore/Verify] — [medical-literature-audit] Аудит клинических исследований Cochrane, ClinicalTrials.gov, OpenFDA, EMA, ГРЛС. Активирует MCP: omni-med-verify-mcp, omni-citation-gate-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `citation-doi-integrity` [Verify/Review] — [citation-doi-integrity] Анти-галлюцинаторный HTTP-гейт DOI/PMID и проверка статуса ретракции. Активирует MCP: omni-citation-gate-mcp, omni-science-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `slides-verbatim-lossless` [Implement/Verify] — [slides-verbatim-lossless] 100% дословная вёрстка статей в .pptx/.pdf с Zero-Truncation Integrity Gate. Активирует MCP: omni-article-ingest-mcp, omni-slides-mcp, omni-typst-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `slides-executive-storytelling` [Plan/Implement] — [slides-executive-storytelling] Сокращённый Executive-режим презентаций с тезисами и Speaker Notes. Активирует MCP: omni-slides-mcp, omni-briefing-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `slides-visual-bg-wcag` [Implement/Verify] — [slides-visual-bg-wcag] Адаптивные фоны слайдов, карта яркости на Rust, авто-scrim и WCAG AA/AAA. Активирует MCP: omni-slides-mcp, omni-design-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `diagram-chart-visualizer` [Plan/Implement] — [diagram-chart-visualizer] Векторные схемы, диаграммы архитектуры и инфографика через D2 и SVG. Активирует MCP: omni-diagram-mcp, omni-image-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
- `release-factory-ci` [Release] — [release-factory-ci] Настройка вкладки GitHub Releases, workflow_dispatch, BLAKE3 и latest.json. Активирует MCP: omni-release-factory-mcp, omni-github-mcp, omni-ci-local-mcp. Соблюдать PrivacyGate и Zero-Unwrap.
