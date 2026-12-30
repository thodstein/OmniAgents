---
id: media-3d-cad-mesh-qa
index: 27
category: "3D, Фото, Видео, Релизы"
title: "B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Verify]
activates_mcp: [omni-3d-cad-mcp, omni-3d-kit-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".glb", ".gltf", ".step"]
error_signatures: []
---

# SKILL 27: media-3d-cad-mesh-qa

## Назначение
B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** 3d, cad, glb, gltf, meshopt, truck
- **Фазы жизненного цикла:** Implement → Verify
- **Активные файловые маски:** .glb, .gltf, .step
- **Сигнатуры ошибок (Error Signature Trigger):** активация по семантике/фазе

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-3d-cad-mcp`
- `omni-3d-kit-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
