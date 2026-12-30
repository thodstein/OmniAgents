#![deny(clippy::unwrap_used, clippy::expect_used)]

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum GcError {
    #[error("IoError: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GcReport {
    pub removed_tmp_files: usize,
    pub reclaimed_bytes: u64,
    pub archived_dirty_worktrees: usize,
    pub ai_slop_findings: Vec<String>,
}

pub struct OmniGcDaemon;

impl OmniGcDaemon {
    /// Cleans `.omni/tmp/out_*.log`, archives dirty orphan worktree patches to `recovery/`,
    /// and scans source files for AI slop (`tmp_*`, `dbg!(`, `todo!(`).
    pub fn run_sweep(
        tmp_dir: &Path,
        worktree_dir: &Path,
        recovery_dir: &Path,
        src_dir: &Path,
    ) -> Result<GcReport, GcError> {
        let mut report = GcReport::default();

        // 1. Purge .omni/tmp/out_*.log
        if tmp_dir.exists() {
            for entry in fs::read_dir(tmp_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_file() {
                    if let Ok(meta) = entry.metadata() {
                        report.reclaimed_bytes = report.reclaimed_bytes.saturating_add(meta.len());
                    }
                    fs::remove_file(path)?;
                    report.removed_tmp_files = report.removed_tmp_files.saturating_add(1);
                }
            }
        }

        // 2. Archive dirty orphan worktree patches into recovery/
        if worktree_dir.exists() {
            fs::create_dir_all(recovery_dir)?;
            for entry in fs::read_dir(worktree_dir)? {
                let entry = entry?;
                let path = entry.path();
                if path.is_file() {
                    let data = fs::read(&path)?;
                    let hash = blake3::hash(&data).to_hex().to_string();
                    let target = recovery_dir.join(format!("worktree-{}.patch", &hash[..12]));
                    fs::write(target, &data)?;
                    fs::remove_file(&path)?;
                    report.archived_dirty_worktrees = report.archived_dirty_worktrees.saturating_add(1);
                }
            }
        }

        // 3. Pre-commit AI Slop Sweeper
        if src_dir.exists() {
            for entry in fs::read_dir(src_dir)? {
                let entry = entry?;
                let path = entry.path();
                if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    if name.starts_with("tmp_") {
                        report.ai_slop_findings.push(format!("tmp_file:{name}"));
                    }
                }
                if path.is_file() {
                    if let Ok(text) = fs::read_to_string(&path) {
                        for marker in ["dbg!(", "todo!(", "unimplemented!("] {
                            if text.contains(marker) {
                                report
                                    .ai_slop_findings
                                    .push(format!("{}:{}", path.display(), marker));
                            }
                        }
                    }
                }
            }
        }

        Ok(report)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_omni_gc_sweep_recovery_and_slop_stop_gate_6() {
        let root = std::env::temp_dir().join("omni_gc_stop_gate_6");
        let _ = fs::remove_dir_all(&root);
        let tmp = root.join("tmp");
        let wt = root.join("worktrees");
        let rec = root.join("recovery");
        let src = root.join("src");
        let _ = fs::create_dir_all(&tmp);
        let _ = fs::create_dir_all(&wt);
        let _ = fs::create_dir_all(&src);

        let _ = fs::write(tmp.join("out_123.log"), "spilled log data");
        let _ = fs::write(wt.join("dirty.diff"), "+fn unfinished() {}");
        let _ = fs::write(src.join("tmp_scratch.rs"), "fn f() { dbg!(42); }");

        let report_res = OmniGcDaemon::run_sweep(&tmp, &wt, &rec, &src);
        assert!(report_res.is_ok());
        if let Ok(report) = report_res {
            assert_eq!(report.removed_tmp_files, 1);
            assert_eq!(report.archived_dirty_worktrees, 1);
            assert!(!report.ai_slop_findings.is_empty());
        }
        let _ = fs::remove_dir_all(&root);
    }
}
