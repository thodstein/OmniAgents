---
name: media-photo-video-nvenc
description: "FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper. MCP: omni-ffmpeg-mcp, omni-image-mcp, omni-audio-mcp, omni-comfyui-mcp."
allowed-tools: "Read, Grep, Glob, omni-ffmpeg-mcp, omni-image-mcp, omni-audio-mcp, omni-comfyui-mcp"
---

# FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper

Категория: 3D, Фото, Видео, Релизы
Фазы: Implement, Verify
Активируемые MCP: omni-ffmpeg-mcp, omni-image-mcp, omni-audio-mcp, omni-comfyui-mcp

## Компактная инструкция (Tier 0/1)
[media-photo-video-nvenc] FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper. Активирует MCP: omni-ffmpeg-mcp, omni-image-mcp, omni-audio-mcp, omni-comfyui-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 29: media-photo-video-nvenc
Категория: 3D, Фото, Видео, Релизы
Назначение: FFmpeg NVENC (dryRun + Contact-Sheets), resvg, ComfyUI (<=5.2 ГБ) и whisper
Триггеры фаз: Implement, Verify
Сигнатуры ошибок: NVENC, h264_nvenc
Подключаемые MCP: omni-ffmpeg-mcp, omni-image-mcp, omni-audio-mcp, omni-comfyui-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
