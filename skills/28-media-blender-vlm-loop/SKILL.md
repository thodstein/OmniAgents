---
id: media-blender-vlm-loop
index: 28
category: "3D, Фото, Видео, Релизы"
title: "Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Verify]
activates_mcp: [omni-blender-mcp, omni-visual-qa-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".blend", ".glb"]
error_signatures: []
---

# SKILL 28: media-blender-vlm-loop

## Назначение
Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** blender, turntable, wireframe, vlm, 3d
- **Фазы жизненного цикла:** Implement → Verify
- **Активные файловые маски:** .blend, .glb
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-blender-mcp`
- `omni-visual-qa-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
