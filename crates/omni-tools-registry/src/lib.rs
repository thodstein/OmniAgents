#![deny(clippy::unwrap_used, clippy::expect_used)]

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum RegistryError {
    #[error("CanarySmokeTestFailed: tool={tool} detail={detail}")]
    CanarySmokeTestFailed { tool: String, detail: String },
    #[error("IntegrityMismatch: expected={expected} actual={actual}")]
    IntegrityMismatch { expected: String, actual: String },
    #[error("IoError: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArchiveEntry {
    pub tool_id: String,
    pub version: String,
    pub blake3_hash: String,
    pub archived_path: PathBuf,
    pub archived_at: DateTime<Utc>,
}

pub struct ToolsRegistry {
    active_dir: PathBuf,
    archive_dir: PathBuf,
    pub archive_index: Vec<ArchiveEntry>,
}

impl ToolsRegistry {
    pub fn new(active_dir: PathBuf, archive_dir: PathBuf) -> Result<Self, RegistryError> {
        fs::create_dir_all(&active_dir)?;
        fs::create_dir_all(&archive_dir)?;
        Ok(Self {
            active_dir,
            archive_dir,
            archive_index: Vec::new(),
        })
    }

    /// Updates a donor binary with pre-archive BLAKE3 backup, Patch-Overlay, Canary Smoke-Test,
    /// and Atomic Rollback on any failure.
    pub fn update_tool_atomic<F>(
        &mut self,
        tool_id: &str,
        old_version: &str,
        new_version: &str,
        new_payload: &[u8],
        expected_blake3: &str,
        canary_smoke_test: F,
    ) -> Result<ArchiveEntry, RegistryError>
    where
        F: Fn(&Path) -> Result<(), String>,
    {
        let actual_hash = blake3::hash(new_payload).to_hex().to_string();
        if actual_hash != expected_blake3 {
            return Err(RegistryError::IntegrityMismatch {
                expected: expected_blake3.to_string(),
                actual: actual_hash,
            });
        }

        let active_path = self.active_dir.join(format!("{tool_id}.bin"));
        let prev_bytes = if active_path.exists() {
            fs::read(&active_path)?
        } else {
            Vec::new()
        };
        let prev_hash = blake3::hash(&prev_bytes).to_hex().to_string();

        // Always archive previous version with BLAKE3 before applying update
        let archive_path = self.archive_dir.join(format!("{tool_id}-{old_version}-{}.bin", &prev_hash[..12]));
        fs::write(&archive_path, &prev_bytes)?;
        let archived = ArchiveEntry {
            tool_id: tool_id.to_string(),
            version: old_version.to_string(),
            blake3_hash: prev_hash,
            archived_path: archive_path,
            archived_at: Utc::now(),
        };
        self.archive_index.push(archived.clone());

        // Write candidate version & execute Canary Smoke-Test
        let staged_path = self.active_dir.join(format!("{tool_id}.staged.{new_version}"));
        fs::write(&staged_path, new_payload)?;

        if let Err(detail) = canary_smoke_test(&staged_path) {
            let _ = fs::remove_file(&staged_path);
            // Atomic Rollback: ensure previous version remains active intact
            fs::write(&active_path, &prev_bytes)?;
            return Err(RegistryError::CanarySmokeTestFailed {
                tool: tool_id.to_string(),
                detail,
            });
        }

        fs::rename(&staged_path, &active_path)?;
        Ok(archived)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_broken_update_atomic_rollback_and_archive_stop_gate_5() {
        let root = std::env::temp_dir().join("omni_registry_stop_gate_5");
        let _ = fs::remove_dir_all(&root);
        let reg_res = ToolsRegistry::new(root.join("active"), root.join("archive"));
        assert!(reg_res.is_ok());
        if let Ok(mut reg) = reg_res {
            let active_bin = root.join("active/rtk.bin");
            let _ = fs::write(&active_bin, b"stable-rtk-1.4.2");

            let broken_payload = b"broken-rtk-1.5.0";
            let hash = blake3::hash(broken_payload).to_hex().to_string();

            let res = reg.update_tool_atomic(
                "rtk",
                "1.4.2",
                "1.5.0",
                broken_payload,
                &hash,
                |_p| Err("non-zero exit from rtk --version".to_string()),
            );

            assert!(matches!(res, Err(RegistryError::CanarySmokeTestFailed { .. })));
            // Active binary must remain rolled back to 1.4.2
            let current = fs::read(&active_bin).unwrap_or_default();
            assert_eq!(current, b"stable-rtk-1.4.2");
            // Old version archived with BLAKE3
            assert_eq!(reg.archive_index.len(), 1);
            assert!(reg.archive_index[0].archived_path.exists());
        }
        let _ = fs::remove_dir_all(&root);
    }
}
