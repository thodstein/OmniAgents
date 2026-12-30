#![deny(clippy::unwrap_used, clippy::expect_used)]

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use thiserror::Error;
use zeroize::Zeroizing;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("PrivacyViolation: {0}")]
    PrivacyViolation(String),
    #[error("BudgetExceeded: {0}")]
    BudgetExceeded(String),
    #[error("ConfigError: {0}")]
    ConfigError(String),
    #[error("IoError: {0}")]
    Io(#[from] std::io::Error),
    #[error("SerdeError: {0}")]
    Serde(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PrivacyScope {
    StandardCloudAllowed,
    StrictLocal,
    AirgappedLocalOnly,
}

#[derive(Debug, Clone)]
pub struct PrivacyGate {
    scope: PrivacyScope,
}

impl PrivacyGate {
    pub fn new(scope: PrivacyScope) -> Self {
        Self { scope }
    }

    pub fn scope(&self) -> PrivacyScope {
        self.scope
    }

    pub fn assert_external_network_allowed(&self, target: &str) -> Result<(), CoreError> {
        match self.scope {
            PrivacyScope::StandardCloudAllowed => Ok(()),
            PrivacyScope::StrictLocal | PrivacyScope::AirgappedLocalOnly => {
                Err(CoreError::PrivacyViolation(format!(
                    "Blocked outbound network call to '{target}' under {:?} policy",
                    self.scope
                )))
            }
        }
    }

    pub fn assert_general_distill_export_allowed(&self, project_id: &str) -> Result<(), CoreError> {
        match self.scope {
            PrivacyScope::StandardCloudAllowed => Ok(()),
            PrivacyScope::StrictLocal | PrivacyScope::AirgappedLocalOnly => {
                Err(CoreError::PrivacyViolation(format!(
                    "Blocked trace export from restricted project '{project_id}' into general OmniDistill dataset"
                )))
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BudgetRunwayGuard {
    pub max_steps: u32,
    pub max_tokens: u64,
    pub max_duration_secs: u64,
    pub used_steps: u32,
    pub used_tokens: u64,
    pub started_at: DateTime<Utc>,
    pub paused_for_hitl: bool,
}

impl BudgetRunwayGuard {
    pub fn new(max_steps: u32, max_tokens: u64, max_duration_secs: u64) -> Self {
        Self {
            max_steps,
            max_tokens,
            max_duration_secs,
            used_steps: 0,
            used_tokens: 0,
            started_at: Utc::now(),
            paused_for_hitl: false,
        }
    }

    pub fn record_step(&mut self, tokens: u64, now: DateTime<Utc>) -> Result<(), CoreError> {
        self.used_steps = self.used_steps.saturating_add(1);
        self.used_tokens = self.used_tokens.saturating_add(tokens);
        let elapsed = (now - self.started_at).num_seconds().max(0) as u64;

        if self.used_steps > self.max_steps {
            self.paused_for_hitl = true;
            return Err(CoreError::BudgetExceeded(format!(
                "Step budget exceeded: {}/{} steps",
                self.used_steps, self.max_steps
            )));
        }
        if self.used_tokens > self.max_tokens {
            self.paused_for_hitl = true;
            return Err(CoreError::BudgetExceeded(format!(
                "Token budget exceeded: {}/{} tokens",
                self.used_tokens, self.max_tokens
            )));
        }
        if elapsed > self.max_duration_secs {
            self.paused_for_hitl = true;
            return Err(CoreError::BudgetExceeded(format!(
                "Duration budget exceeded: {}s/{}s",
                elapsed, self.max_duration_secs
            )));
        }
        Ok(())
    }
}

#[derive(Debug, Clone)]
pub struct SecretMaterial {
    inner: Zeroizing<String>,
}

impl SecretMaterial {
    pub fn new(raw: String) -> Self {
        Self {
            inner: Zeroizing::new(raw),
        }
    }

    pub fn expose(&self) -> &str {
        self.inner.as_str()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionEvent {
    pub step: u32,
    pub timestamp: DateTime<Utc>,
    pub coder: String,
    pub action: String,
    pub payload_blake3: String,
    pub stop_gates_passed: bool,
    pub user_approved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OmniSessionLog {
    pub session_id: String,
    pub project_id: String,
    pub privacy_scope: PrivacyScope,
    pub events: Vec<SessionEvent>,
}

impl OmniSessionLog {
    pub fn new(project_id: impl Into<String>, privacy_scope: PrivacyScope) -> Self {
        Self {
            session_id: uuid::Uuid::new_v4().to_string(),
            project_id: project_id.into(),
            privacy_scope,
            events: Vec::new(),
        }
    }

    pub fn append(&mut self, coder: &str, action: &str, payload: &str, stop_gates_passed: bool, user_approved: bool) -> &SessionEvent {
        let step = (self.events.len() as u32).saturating_add(1);
        let hash = blake3::hash(payload.as_bytes()).to_hex().to_string();
        self.events.push(SessionEvent {
            step,
            timestamp: Utc::now(),
            coder: coder.to_string(),
            action: action.to_string(),
            payload_blake3: hash,
            stop_gates_passed,
            user_approved,
        });
        &self.events[self.events.len().saturating_sub(1)]
    }

    pub fn fork_from_step(&self, step: u32, target_coder: &str) -> Self {
        let mut events: Vec<SessionEvent> = self
            .events
            .iter()
            .filter(|e| e.step <= step)
            .cloned()
            .collect();
        if let Some(last) = events.last_mut() {
            last.coder = target_coder.to_string();
        }
        Self {
            session_id: uuid::Uuid::new_v4().to_string(),
            project_id: self.project_id.clone(),
            privacy_scope: self.privacy_scope,
            events,
        }
    }

    pub fn save_omnisess(&self, path: &Path) -> Result<(), CoreError> {
        let json = serde_json::to_string_pretty(self)?;
        fs::write(path, json)?;
        Ok(())
    }
}

pub fn load_canonical_file(canonical_dir: &Path, filename: &str) -> Result<String, CoreError> {
    let target = canonical_dir.join(filename);
    if !target.exists() {
        return Err(CoreError::ConfigError(format!(
            "Missing canonical configuration: {}",
            target.display()
        )));
    }
    Ok(fs::read_to_string(target)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_privacy_gate_and_budget_guard_stop_gate_8() {
        let gate = PrivacyGate::new(PrivacyScope::AirgappedLocalOnly);
        assert!(matches!(
            gate.assert_external_network_allowed("https://api.openai.com"),
            Err(CoreError::PrivacyViolation(_))
        ));
        assert!(matches!(
            gate.assert_general_distill_export_allowed("classified-core"),
            Err(CoreError::PrivacyViolation(_))
        ));

        let mut guard = BudgetRunwayGuard::new(2, 10_000, 1800);
        let now = Utc::now();
        assert!(guard.record_step(1000, now).is_ok());
        assert!(guard.record_step(1000, now).is_ok());
        assert!(matches!(
            guard.record_step(500, now),
            Err(CoreError::BudgetExceeded(_))
        ));
        assert!(guard.paused_for_hitl);
    }
}
