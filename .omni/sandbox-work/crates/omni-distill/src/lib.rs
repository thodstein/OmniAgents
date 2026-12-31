#![deny(clippy::unwrap_used, clippy::expect_used)]

use chrono::{DateTime, Utc};
use omni_agents_core::{CoreError, PrivacyGate, PrivacyScope};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum DistillError {
    #[error("PrivacyViolation: {0}")]
    PrivacyViolation(String),
    #[error("UnverifiedTraceRejected: stop_gates_passed and user_approved must both be true")]
    UnverifiedTraceRejected,
    #[error("IoError: {0}")]
    Io(#[from] std::io::Error),
    #[error("SerdeError: {0}")]
    Serde(#[from] serde_json::Error),
}

impl From<CoreError> for DistillError {
    fn from(value: CoreError) -> Self {
        DistillError::PrivacyViolation(value.to_string())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DistillKind {
    SftGolden,
    OrpoCorrection,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TargetModelTemplate {
    QwenChatMl,
    Gemma3,
    Llama3Instruct,
    DeepSeekCoder,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanonicalMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DistillTraceRecord {
    pub id: String,
    pub timestamp: DateTime<Utc>,
    pub domain_tag: String,
    pub privacy_scope: PrivacyScope,
    pub teacher_model: String,
    pub kind: DistillKind,
    pub canonical_system: String,
    pub messages: Vec<CanonicalMessage>,
    pub chosen: String,
    pub rejected: Option<String>,
    pub stop_gates_passed: bool,
    pub user_approved: bool,
    pub quality_score: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortableDistillManifest {
    pub format_version: String,
    pub record_count: usize,
    pub blake3_jsonl: String,
    pub privacy_scope: PrivacyScope,
    pub replay_buffer_pct: u8,
}

/// Scrubs secret tokens/keys prior to writing distillation datasets (gitleaks pattern).
pub fn sanitize_secrets(input: &str) -> String {
    let mut out = input.to_string();
    for prefix in ["sk-", "ghp_", "AIza", "xoxb-", "AKIA"] {
        while let Some(pos) = out.find(prefix) {
            let end = out[pos..]
                .find(|c: char| c.is_whitespace() || c == '"' || c == '\'' || c == ';')
                .map(|rel| pos + rel)
                .unwrap_or(out.len());
            out.replace_range(pos..end, "[REDACTED_SECRET]");
        }
    }
    out
}

/// Exports verified, sanitized canonical traces to a model-agnostic `.omnidistill.zst` archive.
pub fn export_omnidistill_zst(
    records: &[DistillTraceRecord],
    target_general_dataset: bool,
    output_path: &Path,
) -> Result<PortableDistillManifest, DistillError> {
    let mut jsonl_lines = Vec::new();
    for rec in records {
        if !rec.stop_gates_passed || !rec.user_approved {
            return Err(DistillError::UnverifiedTraceRejected);
        }
        if target_general_dataset {
            let gate = PrivacyGate::new(rec.privacy_scope);
            gate.assert_general_distill_export_allowed(&rec.domain_tag)?;
        }
        let mut clean = rec.clone();
        clean.canonical_system = sanitize_secrets(&clean.canonical_system);
        clean.chosen = sanitize_secrets(&clean.chosen);
        clean.rejected = clean.rejected.as_ref().map(|r| sanitize_secrets(r));
        for msg in &mut clean.messages {
            msg.content = sanitize_secrets(&msg.content);
        }
        jsonl_lines.push(serde_json::to_string(&clean)?);
    }

    let jsonl = jsonl_lines.join("\n");
    let hash = blake3::hash(jsonl.as_bytes()).to_hex().to_string();
    let compressed = zstd::bulk::compress(jsonl.as_bytes(), 3)?;
    fs::write(output_path, compressed)?;

    Ok(PortableDistillManifest {
        format_version: "omnidistill-v8.1".to_string(),
        record_count: records.len(),
        blake3_jsonl: hash,
        privacy_scope: if target_general_dataset {
            PrivacyScope::StandardCloudAllowed
        } else {
            PrivacyScope::AirgappedLocalOnly
        },
        replay_buffer_pct: 25,
    })
}

/// Loads a portable `.omnidistill.zst` file and re-compiles it into any target local model's
/// chat template (Model-Swap Re-Compile: Qwen, Gemma 3, Llama 3, DeepSeek).
pub fn recompile_for_model(
    zst_path: &Path,
    template: TargetModelTemplate,
) -> Result<Vec<String>, DistillError> {
    let compressed = fs::read(zst_path)?;
    let raw = zstd::bulk::decompress(&compressed, 128 * 1024 * 1024)?;
    let text = String::from_utf8_lossy(&raw);
    let mut rendered = Vec::new();

    for line in text.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let rec: DistillTraceRecord = serde_json::from_str(line)?;
        let user_prompt = rec
            .messages
            .iter()
            .map(|m| format!("{}: {}", m.role, m.content))
            .collect::<Vec<_>>()
            .join("\n");

        let formatted = match template {
            TargetModelTemplate::QwenChatMl => format!(
                "<|im_start|>system\n{}<|im_end|>\n<|im_start|>user\n{}<|im_end|>\n<|im_start|>assistant\n{}<|im_end|>",
                rec.canonical_system, user_prompt, rec.chosen
            ),
            TargetModelTemplate::Gemma3 => format!(
                "<start_of_turn>user\n{}\n\n{}<end_of_turn>\n<start_of_turn>model\n{}<end_of_turn>",
                rec.canonical_system, user_prompt, rec.chosen
            ),
            TargetModelTemplate::Llama3Instruct => format!(
                "<|begin_of_text|><|start_header_id|>system<|end_header_id|>\n\n{}<|eot_id|><|start_header_id|>user<|end_header_id|>\n\n{}<|eot_id|><|start_header_id|>assistant<|end_header_id|>\n\n{}<|eot_id|>",
                rec.canonical_system, user_prompt, rec.chosen
            ),
            TargetModelTemplate::DeepSeekCoder => format!(
                "### System:\n{}\n### Instruction:\n{}\n### Response:\n{}<|EOT|>",
                rec.canonical_system, user_prompt, rec.chosen
            ),
        };
        rendered.push(formatted);
    }

    Ok(rendered)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_omnidistill_portability_and_airgap_privacy_stop_gate_7() {
        let out_file = std::env::temp_dir().join("test_stop_gate_7.omnidistill.zst");
        let _ = fs::remove_file(&out_file);

        let airgap_rec = DistillTraceRecord {
            id: "tr-airgap".to_string(),
            timestamp: Utc::now(),
            domain_tag: "rust_core".to_string(),
            privacy_scope: PrivacyScope::AirgappedLocalOnly,
            teacher_model: "claude-opus".to_string(),
            kind: DistillKind::OrpoCorrection,
            canonical_system: "Strict Rust".to_string(),
            messages: vec![CanonicalMessage {
                role: "user".to_string(),
                content: "Fix lifetime".to_string(),
            }],
            chosen: "Use owned String".to_string(),
            rejected: Some("Return &str ref".to_string()),
            stop_gates_passed: true,
            user_approved: true,
            quality_score: 0.98,
        };

        // Must block airgapped trace from general dataset!
        assert!(matches!(
            export_omnidistill_zst(&[airgap_rec], true, &out_file),
            Err(DistillError::PrivacyViolation(_))
        ));

        let general_rec = DistillTraceRecord {
            id: "tr-gen".to_string(),
            timestamp: Utc::now(),
            domain_tag: "rust_core".to_string(),
            privacy_scope: PrivacyScope::StandardCloudAllowed,
            teacher_model: "claude-opus".to_string(),
            kind: DistillKind::OrpoCorrection,
            canonical_system: "Strict Rust key=sk-secret12345".to_string(),
            messages: vec![CanonicalMessage {
                role: "user".to_string(),
                content: "Avoid unwrap".to_string(),
            }],
            chosen: "Use thiserror Result".to_string(),
            rejected: Some("Use .unwrap()".to_string()),
            stop_gates_passed: true,
            user_approved: true,
            quality_score: 0.97,
        };

        let manifest = export_omnidistill_zst(&[general_rec], true, &out_file);
        assert!(manifest.is_ok());

        let qwen = recompile_for_model(&out_file, TargetModelTemplate::QwenChatMl).unwrap_or_default();
        let gemma = recompile_for_model(&out_file, TargetModelTemplate::Gemma3).unwrap_or_default();
        assert_eq!(qwen.len(), 1);
        assert_eq!(gemma.len(), 1);
        assert!(qwen[0].contains("<|im_start|>assistant"));
        assert!(qwen[0].contains("[REDACTED_SECRET]"));
        assert!(gemma[0].contains("<start_of_turn>model"));
        let _ = fs::remove_file(&out_file);
    }
}
