#![deny(clippy::unwrap_used, clippy::expect_used)]

use chrono::{DateTime, Utc};
use omni_agents_core::PrivacyScope;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum MemoryError {
    #[error("PrivacyBoundaryCrossed: {0}")]
    PrivacyBoundaryCrossed(String),
    #[error("NodeNotFound: {0}")]
    NodeNotFound(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BrainPartition {
    ProjectBrain,
    GlobalEngineeringBrain,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkingDagNode {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub status: String,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EpisodicEvent {
    pub id: String,
    pub partition: BrainPartition,
    pub summary: String,
    pub blake3_hash: String,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AstSymbol {
    pub file: String,
    pub name: String,
    pub kind: String,
    pub signature: String,
    pub merkle_blake3: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HandoffPackage {
    pub project_id: String,
    pub active_dag_nodes: Vec<WorkingDagNode>,
    pub recent_episodes: Vec<EpisodicEvent>,
    pub skeleton_files: HashMap<String, String>,
    pub generated_at: DateTime<Utc>,
}

pub struct OmniMemoryCode {
    pub project_id: String,
    pub privacy_scope: PrivacyScope,
    pub working_dag: Vec<WorkingDagNode>,
    pub episodic_events: Vec<EpisodicEvent>,
    pub ast_symbols: Vec<AstSymbol>,
    pub procedural_rules: Vec<String>,
}

impl OmniMemoryCode {
    pub fn new(project_id: impl Into<String>, privacy_scope: PrivacyScope) -> Self {
        Self {
            project_id: project_id.into(),
            privacy_scope,
            working_dag: Vec::new(),
            episodic_events: Vec::new(),
            ast_symbols: Vec::new(),
            procedural_rules: Vec::new(),
        }
    }

    pub fn add_dag_node(&mut self, id: &str, parent_id: Option<&str>, title: &str, status: &str) {
        self.working_dag.push(WorkingDagNode {
            id: id.to_string(),
            parent_id: parent_id.map(ToString::to_string),
            title: title.to_string(),
            status: status.to_string(),
            updated_at: Utc::now(),
        });
    }

    pub fn record_episode(
        &mut self,
        id: &str,
        partition: BrainPartition,
        summary: &str,
    ) -> Result<(), MemoryError> {
        if partition == BrainPartition::GlobalEngineeringBrain
            && self.privacy_scope != PrivacyScope::StandardCloudAllowed
        {
            return Err(MemoryError::PrivacyBoundaryCrossed(
                "Airgapped/StrictLocal project cannot write episodes to GlobalEngineeringBrain".to_string(),
            ));
        }
        let hash = blake3::hash(summary.as_bytes()).to_hex().to_string();
        self.episodic_events.push(EpisodicEvent {
            id: id.to_string(),
            partition,
            summary: summary.to_string(),
            blake3_hash: hash,
            timestamp: Utc::now(),
        });
        Ok(())
    }

    /// Generates a compact AST `.skeleton` representation (ruskel/tree-sitter pattern)
    /// preserving signatures and types while omitting implementation bodies.
    pub fn generate_skeleton(file: &str, source: &str) -> (String, Vec<AstSymbol>) {
        let mut skeleton_lines = Vec::new();
        let mut symbols = Vec::new();
        let file_hash = blake3::hash(source.as_bytes()).to_hex().to_string();

        for line in source.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("pub fn ")
                || trimmed.starts_with("fn ")
                || trimmed.starts_with("pub struct ")
                || trimmed.starts_with("pub enum ")
                || trimmed.starts_with("pub trait ")
                || trimmed.starts_with("impl ")
                || trimmed.starts_with("export function ")
                || trimmed.starts_with("export interface ")
                || trimmed.starts_with("export class ")
            {
                let sig = trimmed.trim_end_matches('{').trim();
                skeleton_lines.push(format!("{sig} {{ /* ... */ }}"));
                let kind = if trimmed.contains("fn ") || trimmed.contains("function ") {
                    "function"
                } else if trimmed.contains("struct ") || trimmed.contains("interface ") {
                    "struct"
                } else if trimmed.contains("enum ") {
                    "enum"
                } else {
                    "type"
                };
                let name = sig
                    .split_whitespace()
                    .nth(2)
                    .or_else(|| sig.split_whitespace().nth(1))
                    .unwrap_or("symbol")
                    .split('(')
                    .next()
                    .unwrap_or("symbol")
                    .to_string();
                symbols.push(AstSymbol {
                    file: file.to_string(),
                    name,
                    kind: kind.to_string(),
                    signature: sig.to_string(),
                    merkle_blake3: file_hash.clone(),
                });
            }
        }
        (skeleton_lines.join("\n"), symbols)
    }

    pub fn build_handoff(&self, files: &HashMap<String, String>) -> HandoffPackage {
        let mut skeleton_files = HashMap::new();
        for (path, src) in files {
            let (skel, _) = Self::generate_skeleton(path, src);
            skeleton_files.insert(path.clone(), skel);
        }
        HandoffPackage {
            project_id: self.project_id.clone(),
            active_dag_nodes: self.working_dag.clone(),
            recent_episodes: self.episodic_events.clone(),
            skeleton_files,
            generated_at: Utc::now(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_memory_brain_isolation_skeleton_and_handoff_stop_gate_3() {
        let mut mem = OmniMemoryCode::new("airgap-project", PrivacyScope::AirgappedLocalOnly);
        mem.add_dag_node("task-1", None, "Implement zeroize crypto", "in_progress");
        assert!(mem
            .record_episode("ep-1", BrainPartition::ProjectBrain, "Verified HKDF key")
            .is_ok());
        assert!(matches!(
            mem.record_episode("ep-2", BrainPartition::GlobalEngineeringBrain, "Leak attempt"),
            Err(MemoryError::PrivacyBoundaryCrossed(_))
        ));

        let mut files = HashMap::new();
        files.insert(
            "src/lib.rs".to_string(),
            "pub struct Engine { x: i32 }\npub fn run_check(v: i32) -> bool {\n    let a = v + 1;\n    a > 0\n}\n".to_string(),
        );
        let handoff = mem.build_handoff(&files);
        assert_eq!(handoff.active_dag_nodes.len(), 1);
        let skel = handoff.skeleton_files.get("src/lib.rs").map(String::as_str).unwrap_or("");
        assert!(skel.contains("pub fn run_check(v: i32) -> bool"));
        assert!(!skel.contains("let a = v + 1;"));
    }
}
