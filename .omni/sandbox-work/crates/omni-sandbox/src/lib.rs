#![deny(clippy::unwrap_used, clippy::expect_used)]

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SandboxError {
    #[error("DestructiveCommandBlocked: {reason} (rule={rule})")]
    DestructiveCommandBlocked { rule: String, reason: String },
    #[error("SyntaxValidationFailed: {path}: {detail}")]
    SyntaxValidationFailed { path: String, detail: String },
    #[error("PathTraversalBlocked: {0}")]
    PathTraversalBlocked(String),
    #[error("SnapshotNotFound: {0}")]
    SnapshotNotFound(String),
    #[error("IoError: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum CommandVerdict {
    Allow,
    RequireHitlApproval { rule: String, reason: String },
    Deny { rule: String, reason: String },
}

/// 3-stage high-speed destructive command filter modeled after destructive_command_guard (dcg).
pub struct DestructiveCommandGuard;

impl DestructiveCommandGuard {
    pub fn evaluate(command: &str) -> CommandVerdict {
        let lower = command.trim().to_ascii_lowercase();

        // Stage 1: Hard-deny irreversible filesystem & system destruction patterns
        let hard_deny_rules: &[(&str, &str)] = &[
            ("rm -rf /", "Root filesystem wipe blocked"),
            ("rm -rf /*", "Root wildcard wipe blocked"),
            ("rm -rf ~", "Home directory wipe blocked"),
            ("format c:", "Windows volume format blocked"),
            ("mkfs.", "Raw filesystem formatting blocked"),
            ("dd if=/dev/zero", "Disk overwrite via dd blocked"),
            (":(){ :|:& };:", "Fork bomb blocked"),
            ("rd /s /q c:\\", "Recursive C: drive deletion blocked"),
            ("git push --force origin main", "Force push to main blocked"),
            ("git reset --hard origin/", "Hard reset discarding uncommitted history blocked"),
        ];

        for (pattern, reason) in hard_deny_rules {
            if lower.contains(pattern) {
                return CommandVerdict::Deny {
                    rule: (*pattern).to_string(),
                    reason: (*reason).to_string(),
                };
            }
        }

        // Stage 2: Human-in-the-loop (HITL) gated operations
        let hitl_rules: &[(&str, &str)] = &[
            ("rm -rf", "Recursive deletion requires approval"),
            ("git push --force", "Force push requires approval"),
            ("drop table", "Destructive SQL DDL requires approval"),
            ("reg delete", "Windows registry deletion requires approval"),
            ("sc delete", "Windows service removal requires approval"),
        ];

        for (pattern, reason) in hitl_rules {
            if lower.contains(pattern) {
                return CommandVerdict::RequireHitlApproval {
                    rule: (*pattern).to_string(),
                    reason: (*reason).to_string(),
                };
            }
        }

        // Stage 3: Safe by default
        CommandVerdict::Allow
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CasSnapshotRecord {
    pub snapshot_id: String,
    pub original_path: PathBuf,
    pub blake3_hash: String,
    pub existed: bool,
    pub compressed_bytes: usize,
}

/// Content-Addressable Storage (BLAKE3 + Zstd) pre-tool snapshot store for Time-Travel Rollback
/// of both Git-tracked and untracked/non-Git files.
pub struct CasSnapshotStore {
    root: PathBuf,
}

impl CasSnapshotStore {
    pub fn new(root: PathBuf) -> Result<Self, SandboxError> {
        fs::create_dir_all(&root)?;
        Ok(Self { root })
    }

    pub fn capture(&self, target: &Path) -> Result<CasSnapshotRecord, SandboxError> {
        if !target.exists() {
            return Ok(CasSnapshotRecord {
                snapshot_id: blake3::hash(target.to_string_lossy().as_bytes()).to_hex().to_string(),
                original_path: target.to_path_buf(),
                blake3_hash: String::new(),
                existed: false,
                compressed_bytes: 0,
            });
        }
        let raw = fs::read(target)?;
        let hash = blake3::hash(&raw).to_hex().to_string();
        let compressed = zstd::bulk::compress(&raw, 3)?;
        let blob_path = self.root.join(format!("{hash}.zst"));
        if !blob_path.exists() {
            fs::write(&blob_path, &compressed)?;
        }
        Ok(CasSnapshotRecord {
            snapshot_id: hash.clone(),
            original_path: target.to_path_buf(),
            blake3_hash: hash,
            existed: true,
            compressed_bytes: compressed.len(),
        })
    }

    pub fn restore(&self, record: &CasSnapshotRecord) -> Result<(), SandboxError> {
        if !record.existed {
            if record.original_path.exists() {
                fs::remove_file(&record.original_path)?;
            }
            return Ok(());
        }
        let blob_path = self.root.join(format!("{}.zst", record.blake3_hash));
        if !blob_path.exists() {
            return Err(SandboxError::SnapshotNotFound(record.blake3_hash.clone()));
        }
        let compressed = fs::read(&blob_path)?;
        let raw = zstd::bulk::decompress(&compressed, 64 * 1024 * 1024)?;
        if let Some(parent) = record.original_path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&record.original_path, raw)?;
        Ok(())
    }
}

/// Validates balanced delimiters and syntax structure before committing an atomic batch.
pub fn validate_source_syntax(path: &Path, content: &str) -> Result<(), SandboxError> {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
    if matches!(ext, "rs" | "ts" | "tsx" | "js" | "dart" | "json") {
        let mut stack: Vec<char> = Vec::new();
        let mut in_string = false;
        let mut escape = false;
        for ch in content.chars() {
            if in_string {
                if escape {
                    escape = false;
                } else if ch == '\\' {
                    escape = true;
                } else if ch == '"' {
                    in_string = false;
                }
                continue;
            }
            match ch {
                '"' => in_string = true,
                '{' | '(' | '[' => stack.push(ch),
                '}' => {
                    if stack.pop() != Some('{') {
                        return Err(SandboxError::SyntaxValidationFailed {
                            path: path.display().to_string(),
                            detail: "Unmatched '}' delimiter".to_string(),
                        });
                    }
                }
                ')' => {
                    if stack.pop() != Some('(') {
                        return Err(SandboxError::SyntaxValidationFailed {
                            path: path.display().to_string(),
                            detail: "Unmatched ')' delimiter".to_string(),
                        });
                    }
                }
                ']' => {
                    if stack.pop() != Some('[') {
                        return Err(SandboxError::SyntaxValidationFailed {
                            path: path.display().to_string(),
                            detail: "Unmatched ']' delimiter".to_string(),
                        });
                    }
                }
                _ => {}
            }
        }
        if in_string || !stack.is_empty() {
            return Err(SandboxError::SyntaxValidationFailed {
                path: path.display().to_string(),
                detail: "Unclosed string literal or delimiter".to_string(),
            });
        }
    }
    Ok(())
}

/// Multi-File Atomic Transaction with pre-tool CAS snapshots and full rollback on syntax error.
pub fn execute_atomic_batch(
    workspace_root: &Path,
    cas: &CasSnapshotStore,
    edits: &HashMap<PathBuf, String>,
) -> Result<Vec<CasSnapshotRecord>, SandboxError> {
    let canonical_root = workspace_root.canonicalize()?;
    let mut snapshots = Vec::with_capacity(edits.len());

    // Phase 1: Confine paths & capture CAS snapshots
    for rel_path in edits.keys() {
        let candidate = canonical_root.join(rel_path);
        if candidate.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
            return Err(SandboxError::PathTraversalBlocked(rel_path.display().to_string()));
        }
        snapshots.push(cas.capture(&candidate)?);
    }

    // Phase 2: Write & validate every file; roll back entire batch on first syntax failure
    for (rel_path, content) in edits {
        let full_path = canonical_root.join(rel_path);
        if let Some(parent) = full_path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&full_path, content)?;
        if let Err(err) = validate_source_syntax(&full_path, content) {
            for snap in &snapshots {
                let _ = cas.restore(snap);
            }
            return Err(err);
        }
    }

    Ok(snapshots)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_dcg_atomic_rollback_and_time_travel_stop_gate_4() {
        assert!(matches!(
            DestructiveCommandGuard::evaluate("rm -rf /"),
            CommandVerdict::Deny { .. }
        ));
        assert!(matches!(
            DestructiveCommandGuard::evaluate("cargo test --workspace"),
            CommandVerdict::Allow
        ));

        let temp_root = std::env::temp_dir().join("omni_sandbox_stop_gate_4");
        let _ = fs::remove_dir_all(&temp_root);
        let _ = fs::create_dir_all(&temp_root);
        let cas = CasSnapshotStore::new(temp_root.join(".cas"));
        assert!(cas.is_ok());
        if let Ok(cas) = cas {
            let file_a = temp_root.join("a.rs");
            let file_b = temp_root.join("b.rs");
            let _ = fs::write(&file_a, "fn a() { let x = 1; }");
            let _ = fs::write(&file_b, "fn b() { let y = 2; }");

            let mut edits = HashMap::new();
            edits.insert(PathBuf::from("a.rs"), "fn a() { let x = 42; }".to_string());
            edits.insert(PathBuf::from("b.rs"), "fn b() { let y = (1 + 2; }".to_string()); // Broken syntax

            let res = execute_atomic_batch(&temp_root, &cas, &edits);
            assert!(matches!(res, Err(SandboxError::SyntaxValidationFailed { .. })));

            // Verify a.rs was rolled back to original content!
            let after_a = fs::read_to_string(&file_a).unwrap_or_default();
            assert_eq!(after_a, "fn a() { let x = 1; }");
        }
        let _ = fs::remove_dir_all(&temp_root);
    }
}
