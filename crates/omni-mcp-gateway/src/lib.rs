#![deny(clippy::unwrap_used, clippy::expect_used)]

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use zeroize::Zeroizing;

#[derive(Debug, Error)]
pub enum GatewayError {
    #[error("UnauthorizedBearerToken")]
    Unauthorized,
    #[error("SpillFileNotFound: {0}")]
    SpillNotFound(String),
    #[error("IoError: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpToolSpec {
    pub name: String,
    pub domain: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpillResult {
    pub spilled: bool,
    pub spill_path: Option<PathBuf>,
    pub summary: String,
    pub total_lines: usize,
    pub blake3_hash: String,
}

pub struct OmniMcpGateway {
    ephemeral_bearer: Zeroizing<String>,
    tools: Vec<McpToolSpec>,
    read_file_hashes: HashMap<String, String>,
    spill_dir: PathBuf,
}

impl OmniMcpGateway {
    pub fn new(bearer_token: String, spill_dir: PathBuf, tools: Vec<McpToolSpec>) -> Result<Self, GatewayError> {
        fs::create_dir_all(&spill_dir)?;
        Ok(Self {
            ephemeral_bearer: Zeroizing::new(bearer_token),
            tools,
            read_file_hashes: HashMap::new(),
            spill_dir,
        })
    }

    pub fn verify_bearer(&self, candidate: &str) -> Result<(), GatewayError> {
        if candidate == self.ephemeral_bearer.as_str() {
            Ok(())
        } else {
            Err(GatewayError::Unauthorized)
        }
    }

    /// Level 2 Context Economy: Tool Schema Lazy Hydration (`omni_discover_tools`).
    pub fn omni_discover_tools(&self, query: &str, limit: usize) -> Vec<McpToolSpec> {
        let q = query.to_ascii_lowercase();
        let mut matches: Vec<McpToolSpec> = self
            .tools
            .iter()
            .filter(|t| {
                q.is_empty()
                    || t.name.to_ascii_lowercase().contains(&q)
                    || t.domain.to_ascii_lowercase().contains(&q)
                    || t.description.to_ascii_lowercase().contains(&q)
            })
            .cloned()
            .collect();
        matches.truncate(limit.min(10));
        matches
    }

    /// Level 4 Context Economy: Diff-Only Reread returning `[unchanged, blake3=...]` when unmodified.
    pub fn reread_with_diff_guard(&mut self, path: &str, content: &str) -> String {
        let hash = blake3::hash(content.as_bytes()).to_hex().to_string();
        if let Some(prev) = self.read_file_hashes.get(path) {
            if prev == &hash {
                return format!("[unchanged, blake3={}]", &hash[..16]);
            }
        }
        self.read_file_hashes.insert(path.to_string(), hash);
        content.to_string()
    }

    /// Level 5 Context Economy: RTK CLI compressor + Compiler Error Clustering.
    pub fn compress_cli_output(raw_output: &str) -> String {
        let mut error_clusters: HashMap<String, usize> = HashMap::new();
        let mut kept_lines = Vec::new();

        for line in raw_output.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("Compiling ")
                || trimmed.starts_with("Downloading ")
                || trimmed.starts_with("Fresh ")
            {
                continue;
            }
            if trimmed.starts_with("error[") {
                let code = trimmed
                    .split(']')
                    .next()
                    .unwrap_or("error")
                    .to_string()
                    + "]";
                *error_clusters.entry(code).or_insert(0) += 1;
            } else if !trimmed.is_empty() {
                kept_lines.push(trimmed.to_string());
            }
        }

        let mut result = Vec::new();
        for (code, count) in error_clusters {
            result.push(format!("[clustered] {code} x{count} occurrences"));
        }
        result.extend(kept_lines.into_iter().take(20));
        result.join("\n")
    }

    /// Level 6 Context Economy: Spill-to-File when payload > 4 KB, returning 20-line summary.
    pub fn spill_or_inline(&self, raw: &str) -> Result<SpillResult, GatewayError> {
        let hash = blake3::hash(raw.as_bytes()).to_hex().to_string();
        let lines: Vec<&str> = raw.lines().collect();
        if raw.len() <= 4096 {
            return Ok(SpillResult {
                spilled: false,
                spill_path: None,
                summary: raw.to_string(),
                total_lines: lines.len(),
                blake3_hash: hash,
            });
        }
        let file_path = self.spill_dir.join(format!("out_{}.log", &hash[..12]));
        fs::write(&file_path, raw)?;
        let summary = lines.iter().take(20).copied().collect::<Vec<_>>().join("\n");
        Ok(SpillResult {
            spilled: true,
            spill_path: Some(file_path),
            summary: format!("{summary}\n... [spilled {} bytes; call read_slice]", raw.len()),
            total_lines: lines.len(),
            blake3_hash: hash,
        })
    }

    pub fn read_slice(path: &Path, start_line: usize, count: usize) -> Result<String, GatewayError> {
        if !path.exists() {
            return Err(GatewayError::SpillNotFound(path.display().to_string()));
        }
        let content = fs::read_to_string(path)?;
        let slice: Vec<&str> = content
            .lines()
            .skip(start_line)
            .take(count)
            .collect();
        Ok(slice.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_mcp_economy_lazy_hydration_diff_reread_and_spill_stop_gate_1() {
        let tmp = std::env::temp_dir().join("omni_mcp_stop_gate_1");
        let _ = fs::remove_dir_all(&tmp);
        let tools = vec![
            McpToolSpec {
                name: "omni-ast-mcp".to_string(),
                domain: "code_ast".to_string(),
                description: "AST skeleton and symbol editing".to_string(),
            },
            McpToolSpec {
                name: "omni-distill-mcp".to_string(),
                domain: "distillation".to_string(),
                description: "Local model QLoRA training".to_string(),
            },
        ];
        let gw_res = OmniMcpGateway::new("ephemeral-123".to_string(), tmp.clone(), tools);
        assert!(gw_res.is_ok());
        if let Ok(mut gw) = gw_res {
            assert!(gw.verify_bearer("ephemeral-123").is_ok());
            assert!(matches!(gw.verify_bearer("bad"), Err(GatewayError::Unauthorized)));

            let found = gw.omni_discover_tools("ast", 5);
            assert_eq!(found.len(), 1);
            assert_eq!(found[0].name, "omni-ast-mcp");

            let first = gw.reread_with_diff_guard("a.rs", "fn main() {}");
            assert_eq!(first, "fn main() {}");
            let second = gw.reread_with_diff_guard("a.rs", "fn main() {}");
            assert!(second.starts_with("[unchanged, blake3="));

            let big_log = (0..300).map(|i| format!("line-{i}: compilation telemetry payload data")).collect::<Vec<_>>().join("\n");
            let spill = gw.spill_or_inline(&big_log);
            assert!(spill.is_ok());
            if let Ok(sp) = spill {
                assert!(sp.spilled);
                if let Some(p) = sp.spill_path {
                    let slice = OmniMcpGateway::read_slice(&p, 100, 3).unwrap_or_default();
                    assert!(slice.contains("line-100:"));
                }
            }
        }
        let _ = fs::remove_dir_all(&tmp);
    }
}
