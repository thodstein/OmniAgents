---
id: media-photo-video-nvenc
index: 29
category: "3D, Фото, Видео, Релизы"
title: "FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper"
source: core_pack
shadow_eval_passed: true
phases: [Implement, Verify]
activates_mcp: [omni-ffmpeg-mcp, omni-image-mcp, omni-audio-mcp, omni-comfyui-mcp]
requires: [token-context-hygiene]
conflicts_with: []
file_globs: [".mp4", ".wav", ".svg"]
error_signatures: ["NVENC", "h264_nvenc"]
---

# SKILL 29: media-photo-video-nvenc

## Назначение
FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper

## Сигналы активации (OmniSkillRouter v2, <15 мс)
- **Ключевые слова (BM25 + sqlite-vec):** ffmpeg, nvenc, video, audio, comfyui, resvg, видео
- **Фазы жизненного цикла:** Implement → Verify
- **Активные файловые маски:** .mp4, .wav, .svg
- **Сигнатуры ошибок (Error Signature Trigger):** NVENC, h264_nvenc

## Подключаемые MCP-серверы (Lazy Hydration)
- `omni-ffmpeg-mcp`
- `omni-image-mcp`
- `omni-audio-mcp`
- `omni-comfyui-mcp`

## Инженерный протокол выполнения
1. Проверить границы `PrivacyGate` (`AIRGAPPED_LOCAL_ONLY` / `STRICT_LOCAL`) и бюджет `BudgetRunwayGuard` (40 шагов / 250k токенов).
2. Читать структуру модулей через AST `.skeleton` (`omni-ast-mcp`) и `Diff-Only Reread` (экономия 75–92% токенов).
3. Применять изменения только через `Multi-File Atomic Transactions` с предварительным `BLAKE3` CAS-снапшотом (`omni-guard-mcp`).
4. Запрещены заглушки, `TODO`, `unimplemented!()`, `.unwrap()` и `.expect()` в продакшен-коде Контура 1.
5. Зафиксировать верифицированный результат в `.omnisess` для сбора золотых трасс `OmniDistill` (при `stop_gates_passed && user_approved`).
