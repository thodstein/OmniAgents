---
id: allsports-refine-motion
index: 52
category: "biomechanics_3d"
title: "AllSports 3D Biomechanics & Motion Refinement (Booca All Sports)"
source: agent_authored
shadow_eval_passed: true
activates_mcp: [omni-allsports-mcp, omni-ast]
---

# AllSports 3D Biomechanics & Motion Refinement (Booca All Sports)

## Purpose & Scope
This skill equips autonomous AI agents (Claude Code, Gemini, OmniAgents OS) with deep biomechanical intelligence across 1,678 sports disciplines and 1,928 human body movements. Agents can query motions, inspect 25 bilateral muscle load activations (0–100%), compute joint angle kinematics (knee flexion, hip hinge, lumbar shear, shoulder rotation), detect technique errors, and generate non-destructive `edits.json` diff files for the browser 3D viewer.

## Core Capabilities
1. **Kinematic Angle & Depth Analysis**:
   - Computes joint angles across key movement phases (descent, deep hole transition, concentric drive, lockout).
   - Flags dangerous deviations: dynamic knee valgus (adduction > 6°), lumbar rounding (butt wink > 12°), barbell drift (> 4 cm).
2. **25 Bilateral Muscle Heatmap Auditing**:
   - Evaluates left vs right activation balance across 50 bilateral muscles.
   - Calculates peak mechanical tension regions and detects compensatory over-activation (e.g. adductor strain replacing weak gluteus medius).
3. **Peer-Reviewed Research Correlation (90 Study-Backed Motions)**:
   - Validates algorithmically simulated loads against empirical surface electromyography (sEMG) and 3D optoelectronic motion capture datasets (Escamilla 2001, Cholewicki 1991, Schot 1995, Gourgoulis 2000).
4. **Booca Studio `edits.json` Generation**:
   - Produces reproducible, non-destructive JSON diffs with Blake3 integrity hashes.
   - Enables 1-click apply, A/B technique comparison, and clean revert in the 3D viewer.

## Standard Workflow for Claude Code / Omni Agents
1. User requests: *"The athlete's left knee snaps inwards when squatting. Repair it and go 5 cm deeper."*
2. Call `omni_allsports_motion_query(sportOrMotion: "squat")`.
3. Call `omni_allsports_biomechanics_audit(motionId: "powerlifting_back_squat")`.
4. Call `omni_allsports_motion_refine(motionId: "powerlifting_back_squat", kneeValgusCorrectionDeg: 4, kneeDepthCm: 5, torsoAngleDeg: -4)`.
5. Verify `resultingAuditScore >= 85` and confirm elimination of critical knee shear risk.
6. Export `edits.json` to `.omni/studio/my/powerlifting_back_squat/edits.json`.
