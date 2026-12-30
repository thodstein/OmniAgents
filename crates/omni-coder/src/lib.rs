#![deny(clippy::unwrap_used, clippy::expect_used)]

use chrono::Utc;
use omni_agents_core::{BudgetRunwayGuard, CoreError, OmniSessionLog, PrivacyGate, PrivacyScope};
use omni_memory::OmniMemoryCode;
use omni_sandbox::{CommandVerdict, DestructiveCommandGuard};
use omni_skill_router::{CoderTier, LifecyclePhase, OmniSkillRouter, RoutingQuery, RoutingResult};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoderError {
    #[error("CoreError: {0}")]
    Core(#[from] CoreError),
    #[error("CommandBlocked: {0}")]
    CommandBlocked(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LlamaLoraConfig {
    pub model_path: String,
    pub active_lora_path: Option<String>,
    pub vram_ceiling_mb: u32,
    pub ctx_size: u32,
}

pub struct OmniCoderEngine {
    pub privacy_gate: PrivacyGate,
    pub budget_guard: BudgetRunwayGuard,
    pub session: OmniSessionLog,
    pub memory: OmniMemoryCode,
    pub router: OmniSkillRouter,
    pub local_llm: LlamaLoraConfig,
}

impl OmniCoderEngine {
    pub fn new(
        project_id: &str,
        scope: PrivacyScope,
        router: OmniSkillRouter,
        local_llm: LlamaLoraConfig,
    ) -> Self {
        Self {
            privacy_gate: PrivacyGate::new(scope),
            budget_guard: BudgetRunwayGuard::new(40, 250_000, 1800),
            session: OmniSessionLog::new(project_id, scope),
            memory: OmniMemoryCode::new(project_id, scope),
            router,
            local_llm,
        }
    }

    /// Executes the canonical OmniCoder Pre-Flight -> Plan -> .skeleton -> Guarded Command step.
    pub fn run_preflight_and_plan(
        &mut self,
        intent: &str,
        repo_files: Vec<String>,
        diff_files: Vec<String>,
        error_output: &str,
        shell_command: Option<&str>,
    ) -> Result<RoutingResult, CoderError> {
        self.budget_guard.record_step(850, Utc::now())?;

        if let Some(cmd) = shell_command {
            match DestructiveCommandGuard::evaluate(cmd) {
                CommandVerdict::Deny { rule, reason } => {
                    return Err(CoderError::CommandBlocked(format!("{reason} ({rule})")));
                }
                CommandVerdict::RequireHitlApproval { rule, reason } => {
                    return Err(CoderError::CommandBlocked(format!(
                        "HITL approval required: {reason} ({rule})"
                    )));
                }
                CommandVerdict::Allow => {}
            }
        }

        let routing = self.router.route(&RoutingQuery {
            repo_files,
            diff_files,
            intent_text: intent.to_string(),
            phase: if error_output.is_empty() {
                LifecyclePhase::Plan
            } else {
                LifecyclePhase::Debug
            },
            error_output: error_output.to_string(),
            tier: CoderTier::Tier0Local,
        });

        self.session
            .append("OmniCoder", "preflight_plan", intent, true, true);
        Ok(routing)
    }

    pub fn hot_swap_lora(&mut self, lora_gguf_path: String) {
        self.local_llm.active_lora_path = Some(lora_gguf_path);
    }
}
