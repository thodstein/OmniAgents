---
id: lora-gguf-mobile-deploy
index: 49
category: "Обновления, Архив и Дистилляция"
title: "Конвертация adapter.gguf, Shadow Exam Gate, --lora и Wi-Fi/iroh OTA на Android"
source: core_pack
shadow_eval_passed: true
phases: [Verify, Release]
activates_mcp: [omni-distill-mcp, omni-eval-mcp, omni-adb-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".gguf"]
error_signatures: ["SHADOW_EXAM_FAILED"]
---

# SKILL 49: lora-gguf-mobile-deploy

## Назначение
Конвертация adapter.gguf, Shadow Exam Gate, --lora и Wi-Fi/iroh OTA на Android

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** gguf, lora, ota, shadow exam, q4_k_m, android
- **Фазы жизненного цикла:** Verify → Release
- **Активные файловые маски:** .gguf
- **Сигнатуры ошибок (Error Signature Trigger):** SHADOW_EXAM_FAILED

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-distill-mcp`
- `omni-eval-mcp`
- `omni-adb-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
