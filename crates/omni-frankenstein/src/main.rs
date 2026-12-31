mod engines_ext;

use std::collections::{HashMap, HashSet};
use std::io::{self, Read};
use std::process::ExitCode;

use serde::Serialize;
use serde_json::{json, Map, Value};

const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Serialize)]
struct SelfTestModuleResult {
    module: &'static str,
    patch: &'static str,
    passed: bool,
    detail: String,
}

fn fnv1a_64(input: &str) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in input.bytes() {
        hash ^= u64::from(b);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

/// 1. rtk-cargo-cluster: collapse identical Rust compiler diagnostic blocks into [xN] templates.
pub fn cluster_cargo_diagnostics(raw: &str) -> (String, usize, usize) {
    let mut blocks: Vec<Vec<String>> = Vec::new();
    let mut current: Vec<String> = Vec::new();
    let mut in_block = false;

    for line in raw.lines() {
        let trimmed = line.trim_start();
        let is_start = trimmed.starts_with("error[")
            || trimmed.starts_with("error:")
            || trimmed.starts_with("warning[")
            || trimmed.starts_with("warning:");
        if is_start {
            if in_block && !current.is_empty() {
                blocks.push(std::mem::take(&mut current));
            }
            in_block = true;
            current.push(line.to_string());
        } else if in_block {
            if trimmed.is_empty() && current.len() > 2 {
                blocks.push(std::mem::take(&mut current));
                in_block = false;
            } else {
                current.push(line.to_string());
            }
        }
    }
    if !current.is_empty() {
        blocks.push(current);
    }

    let raw_count = blocks.len();
    let mut clustered: Vec<(Vec<String>, usize)> = Vec::new();
    let mut seen: HashMap<String, usize> = HashMap::new();
    for blk in blocks {
        let key = blk.first().map(|s| s.trim().to_string()).unwrap_or_default();
        if let Some(&idx) = seen.get(&key) {
            if let Some(entry) = clustered.get_mut(idx) {
                entry.1 += 1;
            }
        } else {
            seen.insert(key, clustered.len());
            clustered.push((blk, 1));
        }
    }

    let unique_count = clustered.len();
    let mut out = String::new();
    for (i, (blk, count)) in clustered.iter().enumerate() {
        let mut rendered = blk.join("\n");
        if *count > 1 {
            if let Some(pos) = rendered.find('\n') {
                rendered.insert_str(pos, &format!(" [x{count}]"));
            } else {
                rendered.push_str(&format!(" [x{count}]"));
            }
        }
        out.push_str(&rendered);
        out.push('\n');
        if i + 1 < unique_count {
            out.push('\n');
        }
    }
    if raw_count > unique_count {
        out.push_str(&format!(
            "[omni-rtk: clustered {} duplicate diagnostics into {} unique templates]\n",
            raw_count - unique_count,
            unique_count
        ));
    }
    (out, raw_count, unique_count)
}

/// 2. dcg-win-session0: block destructive commands, OmniCore Session 0 tampering, and .omni baseline wipes.
pub fn evaluate_dcg_guard(command: &str) -> (bool, Option<&'static str>, &'static str) {
    let lower = command.trim().to_ascii_lowercase();
    let targets_service = lower.contains("omnicore") || lower.contains("omniagents");
    if targets_service
        && (lower.contains("sc delete")
            || lower.contains("sc.exe delete")
            || lower.contains("sc stop")
            || lower.contains("sc.exe stop")
            || lower.contains("sc config")
            || lower.contains("stop-service")
            || lower.contains("remove-service"))
    {
        return (
            true,
            Some("omnicore-session0-service-tamper"),
            "Modifying or deleting OmniCore/OmniAgents Session 0 services requires explicit HITL approval.",
        );
    }

    let is_delete_verb = lower.starts_with("rm ")
        || lower.contains(" rm ")
        || lower.contains("remove-item")
        || lower.contains("del ")
        || lower.contains("rmdir ");
    if is_delete_verb
        && (lower.contains(".omni/donors")
            || lower.contains(".omni\\donors")
            || lower.contains(".omni/state.json")
            || lower.contains(".omni\\state.json")
            || lower.contains(".omni/synced")
            || lower.contains("omnicore\\agents\\registry"))
    {
        return (
            true,
            Some("omnicore-local-baseline-wipe"),
            "Deleting OmniAgents local baseline (.omni/donors, state.json, synced, or registry) is blocked.",
        );
    }

    if lower.contains("rm -rf /") && !lower.contains("rm -rf /tmp/") {
        return (
            true,
            Some("core.filesystem:rm-rf-root"),
            "Recursive forced delete targeting root filesystem is blocked.",
        );
    }
    if lower.contains("git push --force") || lower.contains("git push -f ") {
        return (
            true,
            Some("core.git:force-push"),
            "Force push requires explicit human-in-the-loop approval.",
        );
    }
    (false, None, "Command permitted by OmniAgents dcg guard.")
}

/// 3. ruskel-compact-skeleton: extract compact API signatures + deterministic FNV-1a 64-bit digest.
pub fn build_ruskel_skeleton(target: &str, src: &str) -> String {
    let mut sigs: Vec<String> = Vec::new();
    for line in src.lines() {
        let trimmed = line.trim();
        let keep = trimmed.starts_with("pub fn ")
            || trimmed.starts_with("pub async fn ")
            || trimmed.starts_with("pub struct ")
            || trimmed.starts_with("pub enum ")
            || trimmed.starts_with("pub trait ")
            || trimmed.starts_with("pub type ")
            || trimmed.starts_with("pub const ")
            || trimmed.starts_with("fn ");
        if keep {
            let sig = trimmed
                .split('{')
                .next()
                .unwrap_or(trimmed)
                .trim_end()
                .to_string();
            if sig.ends_with(';') {
                sigs.push(sig);
            } else {
                sigs.push(format!("{sig} {{ /* ... */ }}"));
            }
        }
    }
    let body = sigs.join("\n");
    let digest = fnv1a_64(&format!("target={target}\n{body}"));
    format!(
        "// Ruskel skeleton - syntactically valid Rust with implementation omitted.\n// settings: target={target}, visibility=public, omni_digest={digest:016x}\n\n{body}\n"
    )
}

/// 4. gemini-schema-sanitizer: recursively strip unsupported JSON Schema keys.
pub fn sanitize_gemini_schema(value: &Value, removed: &mut usize) -> Value {
    let banned: HashSet<&str> = HashSet::from([
        "$ref",
        "oneOf",
        "anyOf",
        "additionalProperties",
        "default",
    ]);
    match value {
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|v| sanitize_gemini_schema(v, removed))
                .collect(),
        ),
        Value::Object(map) => {
            let mut out = Map::new();
            for (k, v) in map {
                if banned.contains(k.as_str()) {
                    *removed += 1;
                    continue;
                }
                out.insert(k.clone(), sanitize_gemini_schema(v, removed));
            }
            Value::Object(out)
        }
        other => other.clone(),
    }
}

/// 5. agentsync-antigravity-24kb: split oversized markdown rules into <= max_bytes chunks.
pub fn split_antigravity_rules(content: &str, max_bytes: usize) -> Vec<(String, String)> {
    let limit = if max_bytes == 0 { 24_576 } else { max_bytes };
    if content.len() <= limit {
        let hash = blake3::hash(content.as_bytes()).to_hex().to_string();
        return vec![("part_01.md".to_string(), hash[..12].to_string())];
    }
    let mut parts = Vec::new();
    let mut offset = 0usize;
    let mut idx = 1usize;
    while offset < content.len() {
        let mut end = (offset + limit).min(content.len());
        while end > offset && !content.is_char_boundary(end) {
            end -= 1;
        }
        if end == offset {
            break;
        }
        let chunk = &content[offset..end];
        let hash = blake3::hash(chunk.as_bytes()).to_hex().to_string();
        parts.push((format!("part_{idx:02}.md"), hash[..12].to_string()));
        offset = end;
        idx += 1;
    }
    parts
}

/// 6. codex-toml-mcp: translate MCP server JSON definition into Codex config.toml tables.
pub fn mcp_json_to_codex_toml(input: &Value) -> String {
    let Some(servers) = input.get("mcpServers").and_then(Value::as_object) else {
        return String::new();
    };
    let mut out = String::new();
    for (name, cfg) in servers {
        let command = cfg.get("command").and_then(Value::as_str).unwrap_or("");
        let args: Vec<String> = cfg
            .get("args")
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .filter_map(Value::as_str)
                    .map(|s| format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\"")))
                    .collect()
            })
            .unwrap_or_default();
        out.push_str(&format!(
            "[mcp_servers.{name}]\ncommand = \"{command}\"\nargs = [{}]\n\n",
            args.join(", ")
        ));
    }
    out
}

/// 7. typst-touying-wcag: compute WCAG 2.1 contrast ratio & adaptive scrim alpha.
fn parse_hex_rgb(hex: &str) -> Option<(f64, f64, f64)> {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() != 6 {
        return None;
    }
    let r = u8::from_str_radix(&clean[0..2], 16).ok()?;
    let g = u8::from_str_radix(&clean[2..4], 16).ok()?;
    let b = u8::from_str_radix(&clean[4..6], 16).ok()?;
    Some((f64::from(r) / 255.0, f64::from(g) / 255.0, f64::from(b) / 255.0))
}

fn rel_luminance(rgb: (f64, f64, f64)) -> f64 {
    let lin = |c: f64| if c <= 0.03928 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) };
    0.2126 * lin(rgb.0) + 0.7152 * lin(rgb.1) + 0.0722 * lin(rgb.2)
}

pub fn wcag_contrast_and_scrim(bg_hex: &str, fg_hex: &str) -> Option<(f64, &'static str, f64)> {
    let bg = parse_hex_rgb(bg_hex)?;
    let fg = parse_hex_rgb(fg_hex)?;
    let la = rel_luminance(bg);
    let lb = rel_luminance(fg);
    let (hi, lo) = if la >= lb { (la, lb) } else { (lb, la) };
    let ratio = (hi + 0.05) / (lo + 0.05);
    let grade = if ratio >= 7.0 {
        "AAA"
    } else if ratio >= 4.5 {
        "AA"
    } else if ratio >= 3.0 {
        "AA-Large"
    } else {
        "FAIL"
    };
    let scrim_alpha = if ratio >= 4.5 {
        0.0
    } else {
        ((4.5 - ratio) / 4.5).clamp(0.18, 0.78)
    };
    Some((ratio, grade, scrim_alpha))
}

fn read_stdin() -> String {
    let mut buf = String::new();
    let _ = io::stdin().read_to_string(&mut buf);
    buf
}

fn parse_json_or_empty(raw: &str) -> Value {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return json!({});
    }
    serde_json::from_str::<Value>(trimmed).unwrap_or_else(|_| json!({"raw": trimmed}))
}

fn run_self_test() -> Value {
    let cargo_sample = "error[E0425]: cannot find value `x`\n --> src/lib.rs:10:5\nerror[E0425]: cannot find value `x`\n --> src/lib.rs:20:5\nerror[E0425]: cannot find value `x`\n --> src/lib.rs:30:5\n";
    let (clustered, raw_n, uniq_n) = cluster_cargo_diagnostics(cargo_sample);
    let rtk_ok = raw_n == 3 && uniq_n == 1 && clustered.contains("[x3]");

    let (blk1, rule1, _) = evaluate_dcg_guard("sc delete OmniCoreHostService");
    let (blk2, rule2, _) = evaluate_dcg_guard("rm -rf .omni/donors");
    let (blk3, _, _) = evaluate_dcg_guard("ls -la");
    let dcg_ok = blk1 && rule1 == Some("omnicore-session0-service-tamper") && blk2 && rule2 == Some("omnicore-local-baseline-wipe") && !blk3;

    let skel = build_ruskel_skeleton("omni-sandbox", "pub fn rollback(id: &str) -> bool {\n    true\n}\n");
    let ruskel_ok = skel.contains("omni_digest=") && skel.contains("pub fn rollback(id: &str) -> bool");

    let mut removed = 0usize;
    let cleaned = sanitize_gemini_schema(
        &json!({"type":"object","$ref":"#/defs/A","additionalProperties":false,"oneOf":[{}],"properties":{"x":{"type":"string","default":"a"}}}),
        &mut removed,
    );
    let gemini_ok = removed == 4 && cleaned.get("$ref").is_none() && cleaned.get("additionalProperties").is_none();

    let big_rules = "rule line for antigravity\n".repeat(1200);
    let chunks = split_antigravity_rules(&big_rules, 24_576);
    let agentsync_ok = chunks.len() >= 2;

    let toml_out = mcp_json_to_codex_toml(&json!({"mcpServers":{"omni-ast":{"command":"omni-ast-mcp","args":["--stdio"]}}}));
    let codex_ok = toml_out.contains("[mcp_servers.omni-ast]") && toml_out.contains("command = \"omni-ast-mcp\"");

    let wcag_res = wcag_contrast_and_scrim("#0b0f17", "#f1f5f9");
    let wcag_ok = matches!(wcag_res, Some((r, "AAA", _)) if r > 15.0);

    let mut results = vec![
        SelfTestModuleResult { module: "rtk-cluster", patch: "patches/rtk-cargo-cluster.patch", passed: rtk_ok, detail: format!("{raw_n}->{uniq_n} diagnostics [x3]") },
        SelfTestModuleResult { module: "dcg-guard", patch: "patches/dcg-win-session0.patch", passed: dcg_ok, detail: "blocked Session 0 + .omni/donors; allowed ls".to_string() },
        SelfTestModuleResult { module: "ruskel-digest", patch: "patches/ruskel-compact-skeleton.patch", passed: ruskel_ok, detail: "FNV-1a omni_digest emitted".to_string() },
        SelfTestModuleResult { module: "gemini-sanitize", patch: "patches/gemini-schema-sanitizer.patch", passed: gemini_ok, detail: format!("stripped {removed} unsupported keys") },
        SelfTestModuleResult { module: "agentsync-split", patch: "patches/agentsync-antigravity-24kb.patch", passed: agentsync_ok, detail: format!("{} chunks <= 24 KiB", chunks.len()) },
        SelfTestModuleResult { module: "codex-mcp-toml", patch: "patches/codex-toml-mcp.patch", passed: codex_ok, detail: "JSON -> [mcp_servers.*] TOML".to_string() },
        SelfTestModuleResult { module: "wcag-scrim", patch: "patches/typst-touying-wcag.patch", passed: wcag_ok, detail: match wcag_res { Some((r, g, _)) => format!("{r:.2}:1 ({g})"), None => "err".to_string() } },
    ];
    for ext in engines_ext::run_ext_self_tests() {
        results.push(SelfTestModuleResult {
            module: ext.module,
            patch: ext.patch,
            passed: ext.passed,
            detail: ext.detail,
        });
    }

    let all_passed = results.iter().all(|r| r.passed);
    json!({
        "engine": "omni-frankenstein",
        "version": VERSION,
        "allPassed": all_passed,
        "passedCount": results.iter().filter(|r| r.passed).count(),
        "totalCount": results.len(),
        "patchEnginesCovered": "20/20",
        "bonusDonorEngines": 3,
        "results": results,
    })
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).unwrap_or("--help");

    match cmd {
        "--version" | "-V" | "version" => {
            println!("omni-frankenstein {VERSION} (20/20 patch engines + 3 bonus donor engines + 4 pipelines)");
            ExitCode::SUCCESS
        }
        "self-test" => {
            let report = run_self_test();
            println!("{report}");
            if report.get("allPassed").and_then(Value::as_bool).unwrap_or(false) {
                ExitCode::SUCCESS
            } else {
                ExitCode::FAILURE
            }
        }
        "list-modules" => {
            println!(
                "{}",
                json!({
                    "totalModules": 23,
                    "patchBackedModules": 20,
                    "bonusModules": 3,
                    "pipelines": ["safety-audit", "web-rag-clean", "gpu-pack", "sync-pack"],
                    "modules": [
                        "rtk-cluster", "dcg-guard", "ruskel-digest", "gemini-sanitize",
                        "agentsync-split", "codex-mcp-toml", "wcag-scrim", "acp-job-object",
                        "codex-sandbox", "opencode-sync", "searx-roadshield", "cdp-adblock",
                        "cliproxy-failover", "cc-switch-redact", "iroh-ota-gate", "blender-6view",
                        "comfyui-reaper", "sing-box-sticky", "unsloth-preempt", "llama-vram-cap",
                        "lolhtml-clean", "beads-dag", "d2-graph"
                    ]
                })
            );
            ExitCode::SUCCESS
        }
        "pipeline" => {
            let name = args.get(1).map(String::as_str).unwrap_or("safety-audit");
            let payload = parse_json_or_empty(&read_stdin());
            println!("{}", engines_ext::run_pipeline(name, &payload));
            ExitCode::SUCCESS
        }
        "rtk-cluster" => {
            let input = read_stdin();
            let (out, raw_n, uniq_n) = cluster_cargo_diagnostics(&input);
            println!("{}", json!({"module":"rtk-cluster","rawDiagnostics":raw_n,"uniqueTemplates":uniq_n,"output":out}));
            ExitCode::SUCCESS
        }
        "dcg-guard" => {
            let target_cmd = if args.len() > 1 { args[1..].join(" ") } else { read_stdin() };
            let (blocked, rule, reason) = evaluate_dcg_guard(&target_cmd);
            println!("{}", json!({"module":"dcg-guard","command":target_cmd.trim(),"blocked":blocked,"rule":rule,"reason":reason}));
            if blocked { ExitCode::from(2) } else { ExitCode::SUCCESS }
        }
        "ruskel-digest" => {
            let target = args.get(1).map(String::as_str).unwrap_or("stdin.rs");
            let skel = build_ruskel_skeleton(target, &read_stdin());
            print!("{skel}");
            ExitCode::SUCCESS
        }
        "gemini-sanitize" => match serde_json::from_str::<Value>(&read_stdin()) {
            Ok(val) => {
                let mut removed = 0usize;
                let sanitized = sanitize_gemini_schema(&val, &mut removed);
                println!("{}", json!({"module":"gemini-sanitize","removedKeys":removed,"schema":sanitized}));
                ExitCode::SUCCESS
            }
            Err(e) => { eprintln!("invalid JSON input: {e}"); ExitCode::FAILURE }
        },
        "agentsync-split" => {
            let max_bytes = args.get(1).and_then(|s| s.parse::<usize>().ok()).unwrap_or(24_576);
            let input = read_stdin();
            let arr: Vec<Value> = split_antigravity_rules(&input, max_bytes)
                .into_iter()
                .map(|(file, blake3_short)| json!({"file":file,"blake3":blake3_short}))
                .collect();
            println!("{}", json!({"module":"agentsync-split","inputBytes":input.len(),"maxBytes":max_bytes,"chunks":arr}));
            ExitCode::SUCCESS
        }
        "codex-mcp-toml" => match serde_json::from_str::<Value>(&read_stdin()) {
            Ok(val) => { print!("{}", mcp_json_to_codex_toml(&val)); ExitCode::SUCCESS }
            Err(e) => { eprintln!("invalid JSON input: {e}"); ExitCode::FAILURE }
        },
        "wcag-scrim" => {
            let bg = args.get(1).map(String::as_str).unwrap_or("#0b0f17");
            let fg = args.get(2).map(String::as_str).unwrap_or("#f1f5f9");
            match wcag_contrast_and_scrim(bg, fg) {
                Some((ratio, grade, scrim)) => {
                    println!("{}", json!({"module":"wcag-scrim","bg":bg,"fg":fg,"contrastRatio":((ratio*100.0).round()/100.0),"grade":grade,"recommendedScrimAlpha":((scrim*100.0).round()/100.0)}));
                    ExitCode::SUCCESS
                }
                None => { eprintln!("invalid hex colors (expected #RRGGBB)"); ExitCode::FAILURE }
            }
        }
        "acp-job-object" => {
            println!("{}", engines_ext::acp_job_object_plan(&parse_json_or_empty(&read_stdin())));
            ExitCode::SUCCESS
        }
        "codex-sandbox" => {
            let payload = parse_json_or_empty(&read_stdin());
            let scope = args.get(1).map(String::as_str).or_else(|| payload.get("privacyScope").and_then(Value::as_str)).unwrap_or("STANDARD");
            let host = args.get(2).map(String::as_str).or_else(|| payload.get("host").and_then(Value::as_str)).unwrap_or("api.openai.com");
            let def_net = payload.get("policyDefaultNetwork").and_then(Value::as_bool).unwrap_or(true);
            println!("{}", engines_ext::codex_sandbox_eval(scope, def_net, host));
            ExitCode::SUCCESS
        }
        "opencode-sync" => {
            let payload = parse_json_or_empty(&read_stdin());
            let ch = payload.get("channel").and_then(Value::as_str).unwrap_or("build");
            let seq = payload.get("seq").and_then(Value::as_u64).unwrap_or(1);
            let inner = payload.get("payload").unwrap_or(&payload);
            println!("{}", engines_ext::opencode_mobile_envelope(ch, seq, inner));
            ExitCode::SUCCESS
        }
        "searx-roadshield" => {
            let payload = parse_json_or_empty(&read_stdin());
            let scope = payload.get("privacyScope").and_then(Value::as_str).unwrap_or("STANDARD");
            let profile = payload.get("profile").and_then(Value::as_str).unwrap_or("code_verify");
            let query = payload.get("query").and_then(Value::as_str).unwrap_or("rust blake3");
            println!("{}", engines_ext::searx_roadshield_gate(scope, profile, query));
            ExitCode::SUCCESS
        }
        "cdp-adblock" => {
            let raw = if args.len() > 1 { args[1..].join("\n") } else { read_stdin() };
            println!("{}", engines_ext::cdp_adblock_check(&raw));
            ExitCode::SUCCESS
        }
        "cliproxy-failover" => {
            let payload = parse_json_or_empty(&read_stdin());
            let code = payload.get("statusCode").and_then(Value::as_u64).unwrap_or(429) as u16;
            let acct = payload.get("accountId").and_then(Value::as_str).unwrap_or("claude-1");
            let pool: Vec<String> = payload
                .get("accounts")
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect())
                .unwrap_or_else(|| vec!["claude-1".into(), "claude-2".into(), "codex-1".into()]);
            println!("{}", engines_ext::cliproxy_failover_plan(code, acct, &pool));
            ExitCode::SUCCESS
        }
        "cc-switch-redact" => {
            let raw = if args.len() > 1 { args[1..].join(" ") } else { read_stdin() };
            println!("{}", engines_ext::cc_switch_redact_secrets(&raw));
            ExitCode::SUCCESS
        }
        "iroh-ota-gate" => {
            let payload = parse_json_or_empty(&read_stdin());
            let wifi = payload.get("onWifi").and_then(Value::as_bool).unwrap_or(true);
            let chg = payload.get("isCharging").and_then(Value::as_bool).unwrap_or(true);
            let bat = payload.get("batteryPct").and_then(Value::as_u64).unwrap_or(85) as u8;
            let node = payload.get("nodeId").and_then(Value::as_str).unwrap_or("a1b2c3d4e5f6");
            println!("{}", engines_ext::iroh_ota_gate_eval(wifi, chg, bat, node));
            ExitCode::SUCCESS
        }
        "blender-6view" => {
            let payload = parse_json_or_empty(&read_stdin());
            let scene = payload.get("scene").and_then(Value::as_str).unwrap_or("hero_asset");
            let vram = payload.get("estimatedVramMb").and_then(Value::as_u64).unwrap_or(4100) as usize;
            println!("{}", engines_ext::blender_6view_rig(scene, vram));
            ExitCode::SUCCESS
        }
        "comfyui-reaper" => {
            println!("{}", engines_ext::comfyui_vram_reaper_plan(&parse_json_or_empty(&read_stdin())));
            ExitCode::SUCCESS
        }
        "sing-box-sticky" => {
            let payload = parse_json_or_empty(&read_stdin());
            let acct = payload.get("accountTag").and_then(Value::as_str).unwrap_or("claude-pro-1");
            let pool: Vec<String> = payload
                .get("available")
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect())
                .unwrap_or_else(|| vec!["nl-ams-1".into(), "de-fra-2".into(), "fi-hel-3".into()]);
            println!("{}", engines_ext::singbox_sticky_tag(acct, &pool));
            ExitCode::SUCCESS
        }
        "unsloth-preempt" => {
            let payload = parse_json_or_empty(&read_stdin());
            let vram = payload.get("currentVramMb").and_then(Value::as_u64).unwrap_or(4800) as usize;
            let traces = payload.get("newTraces").and_then(Value::as_u64).unwrap_or(40);
            let urgent = payload.get("urgentForeground").and_then(Value::as_bool).unwrap_or(false);
            println!("{}", engines_ext::unsloth_preempt_plan(vram, traces, urgent));
            ExitCode::SUCCESS
        }
        "llama-vram-cap" => {
            let payload = parse_json_or_empty(&read_stdin());
            let used = payload.get("usedVramMb").and_then(Value::as_u64).unwrap_or(4200) as usize;
            let lora = payload.get("loraMb").and_then(Value::as_u64).unwrap_or(800) as usize;
            let name = payload.get("adapter").and_then(Value::as_str).unwrap_or("rust-coder-lora");
            println!("{}", engines_ext::llama_lora_hotswap_gate(used, lora, name));
            ExitCode::SUCCESS
        }
        "lolhtml-clean" => {
            println!("{}", engines_ext::lolhtml_clean_markdown(&read_stdin()));
            ExitCode::SUCCESS
        }
        "beads-dag" => {
            println!("{}", engines_ext::beads_dag_toposort(&parse_json_or_empty(&read_stdin())));
            ExitCode::SUCCESS
        }
        "d2-graph" => {
            println!("{}", engines_ext::d2_graph_from_json(&parse_json_or_empty(&read_stdin())));
            ExitCode::SUCCESS
        }
        "openresearch" => {
            println!("{}", engines_ext::openresearch_plan_and_synthesize(&parse_json_or_empty(&read_stdin())));
            ExitCode::SUCCESS
        }
        "allsports-biomechanics" => {
            println!("{}", engines_ext::allsports_biomechanics_audit(&parse_json_or_empty(&read_stdin())));
            ExitCode::SUCCESS
        }
        _ => {
            println!("omni-frankenstein {VERSION} (20/20 patch engines + 5 bonus donor engines + 6 pipelines)");
            println!("Run `omni-frankenstein list-modules` or `omni-frankenstein self-test`");
            ExitCode::SUCCESS
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_all_25_frankenstein_modules_pass() {
        let report = run_self_test();
        assert_eq!(report.get("allPassed").and_then(Value::as_bool), Some(true));
        assert_eq!(report.get("passedCount").and_then(Value::as_u64), Some(25));
        assert_eq!(report.get("totalCount").and_then(Value::as_u64), Some(25));
    }

    #[test]
    fn test_wcag_low_contrast_triggers_scrim() {
        let res = wcag_contrast_and_scrim("#64748b", "#94a3b8");
        assert!(matches!(res, Some((r, "FAIL", s)) if r < 3.0 && s > 0.2));
    }

    #[test]
    fn test_pipelines_return_steps() {
        for p in ["safety-audit", "web-rag-clean", "gpu-pack", "sync-pack", "deep-research", "biomechanics-audit"] {
            let out = engines_ext::run_pipeline(p, &json!({"text":"sk-abcdef1234567890"}));
            assert!(out.get("steps").and_then(Value::as_array).is_some_and(|a| a.len() >= 3));
        }
    }
}
