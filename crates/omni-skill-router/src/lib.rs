#![deny(clippy::unwrap_used, clippy::expect_used)]

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LifecyclePhase {
    Explore,
    Plan,
    Implement,
    Debug,
    Verify,
    Review,
    Release,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CoderTier {
    Tier0Local,
    Tier1Fast,
    Tier2Frontier,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SkillDescriptor {
    pub id: String,
    pub category: String,
    pub keywords: Vec<String>,
    pub file_globs: Vec<String>,
    pub error_signatures: Vec<String>,
    pub phases: Vec<LifecyclePhase>,
    pub activates_mcp: Vec<String>,
    pub requires: Vec<String>,
    pub conflicts_with: Vec<String>,
    pub compact_body: String,
    pub full_body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutingQuery {
    pub repo_files: Vec<String>,
    pub diff_files: Vec<String>,
    pub intent_text: String,
    pub phase: LifecyclePhase,
    pub error_output: String,
    pub tier: CoderTier,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutingResult {
    pub selected_skills: Vec<String>,
    pub selected_mcp_tools: Vec<String>,
    pub static_prefix_blake3: String,
    pub dynamic_suffix: String,
    pub elapsed_micros: u128,
    pub triggered_error_signatures: Vec<String>,
}

pub struct OmniSkillRouter {
    static_prefix: String,
    static_prefix_hash: String,
    skills: Vec<SkillDescriptor>,
}

impl OmniSkillRouter {
    pub fn new(static_prefix: String, skills: Vec<SkillDescriptor>) -> Self {
        let static_prefix_hash = blake3::hash(static_prefix.as_bytes()).to_hex().to_string();
        Self {
            static_prefix,
            static_prefix_hash,
            skills,
        }
    }

    pub fn static_prefix(&self) -> &str {
        &self.static_prefix
    }

    pub fn static_prefix_blake3(&self) -> &str {
        &self.static_prefix_hash
    }

    /// 6-signal deterministic local skill router (<15ms budget) with Prompt Cache Stability Guard.
    pub fn route(&self, query: &RoutingQuery) -> RoutingResult {
        let started = Instant::now();
        let intent_lower = query.intent_text.to_ascii_lowercase();
        let err_lower = query.error_output.to_ascii_lowercase();
        let mut triggered_sigs = Vec::new();

        let mut scored: Vec<(&SkillDescriptor, f64)> = self
            .skills
            .iter()
            .map(|skill| {
                let mut score = 0.0_f64;

                // Signal 1: Repo Fingerprint
                for rf in &query.repo_files {
                    for glob in &skill.file_globs {
                        if rf.contains(glob.trim_start_matches('*')) {
                            score += 2.2;
                        }
                    }
                }

                // Signal 2: Active Diff & File Globs
                for df in &query.diff_files {
                    for glob in &skill.file_globs {
                        if df.contains(glob.trim_start_matches('*')) {
                            score += 3.0;
                        }
                    }
                }

                // Signal 3: Semantic Intent BM25-style keyword match
                for kw in &skill.keywords {
                    if intent_lower.contains(&kw.to_ascii_lowercase()) {
                        score += 2.5;
                    }
                }

                // Signal 4: Lifecycle Phase Injection & Auto-Unload
                if skill.phases.contains(&query.phase) {
                    score += 3.5;
                } else {
                    score -= 1.0; // Auto-unload irrelevant lifecycle skills
                }

                // Signal 5: Error Signature Trigger
                for sig in &skill.error_signatures {
                    if !sig.is_empty() && err_lower.contains(&sig.to_ascii_lowercase()) {
                        score += 8.0;
                        if !triggered_sigs.contains(sig) {
                            triggered_sigs.push(sig.clone());
                        }
                    }
                }

                (skill, score)
            })
            .filter(|(_, s)| *s > 0.0)
            .collect();

        scored.sort_by(|a, b| b.1.total_cmp(&a.1));

        let mut selected_ids = Vec::new();
        let mut blocked_ids = HashSet::new();
        let mut selected_mcp = Vec::new();
        let mut suffix_parts = Vec::new();

        for (skill, _) in scored {
            if selected_ids.len() >= 5 {
                break;
            }
            if blocked_ids.contains(&skill.id) {
                continue;
            }
            selected_ids.push(skill.id.clone());
            for conflict in &skill.conflicts_with {
                blocked_ids.insert(conflict.clone());
            }
            for mcp in &skill.activates_mcp {
                if selected_mcp.len() < 10 && !selected_mcp.contains(mcp) {
                    selected_mcp.push(mcp.clone());
                }
            }
            // Signal 6: Target Coder Capability Adaptation
            let body = match query.tier {
                CoderTier::Tier2Frontier => &skill.full_body,
                CoderTier::Tier0Local | CoderTier::Tier1Fast => &skill.compact_body,
            };
            suffix_parts.push(format!("### SKILL: {}\n{}", skill.id, body));
        }

        // Always keep meta-tool available for Lazy Hydration
        if !selected_mcp.contains(&"omni_discover_tools".to_string()) {
            selected_mcp.push("omni_discover_tools".to_string());
        }

        RoutingResult {
            selected_skills: selected_ids,
            selected_mcp_tools: selected_mcp,
            static_prefix_blake3: self.static_prefix_hash.clone(),
            dynamic_suffix: suffix_parts.join("\n\n"),
            elapsed_micros: started.elapsed().as_micros(),
            triggered_error_signatures: triggered_sigs,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_skill_router_latency_error_trigger_and_cache_guard_stop_gate_2() {
        let skills = vec![
            SkillDescriptor {
                id: "rust-systems-strict".to_string(),
                category: "rust".to_string(),
                keywords: vec!["rust".to_string(), "lifetime".to_string(), "borrow".to_string()],
                file_globs: vec![".rs".to_string(), "Cargo.toml".to_string()],
                error_signatures: vec!["E0597".to_string()],
                phases: vec![LifecyclePhase::Implement, LifecyclePhase::Debug],
                activates_mcp: vec!["omni-ast-mcp".to_string(), "omni-build-mcp".to_string()],
                requires: vec![],
                conflicts_with: vec![],
                compact_body: "Use owned values or explicit lifetimes.".to_string(),
                full_body: "Full strict Rust systems guide with zero unwrap.".to_string(),
            },
            SkillDescriptor {
                id: "release-factory-ci".to_string(),
                category: "release".to_string(),
                keywords: vec!["release".to_string(), "github".to_string()],
                file_globs: vec!["release.yml".to_string()],
                error_signatures: vec![],
                phases: vec![LifecyclePhase::Release],
                activates_mcp: vec!["omni-release-factory-mcp".to_string()],
                requires: vec![],
                conflicts_with: vec![],
                compact_body: "Run workflow_dispatch release.".to_string(),
                full_body: "Full GitHub Release Factory workflow.".to_string(),
            },
        ];

        let router = OmniSkillRouter::new("STATIC AGENTS.core.md PREFIX".to_string(), skills);
        let q1 = RoutingQuery {
            repo_files: vec!["Cargo.toml".to_string()],
            diff_files: vec!["src/lib.rs".to_string()],
            intent_text: "fix lifetime issue".to_string(),
            phase: LifecyclePhase::Debug,
            error_output: "error[E0597]: `buf` does not live long enough".to_string(),
            tier: CoderTier::Tier0Local,
        };
        let r1 = router.route(&q1);
        assert!(r1.elapsed_micros < 15_000);
        assert!(r1.selected_skills.contains(&"rust-systems-strict".to_string()));
        assert!(r1.triggered_error_signatures.contains(&"E0597".to_string()));
        assert!(!r1.selected_skills.contains(&"release-factory-ci".to_string()));

        let q2 = RoutingQuery {
            phase: LifecyclePhase::Release,
            error_output: String::new(),
            ..q1
        };
        let r2 = router.route(&q2);
        // Prompt Cache Stability Guard: static prefix hash is immutable across phases
        assert_eq!(r1.static_prefix_blake3, r2.static_prefix_blake3);
    }
}
