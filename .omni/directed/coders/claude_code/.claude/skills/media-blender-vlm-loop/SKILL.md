---
name: media-blender-vlm-loop
description: "Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM. MCP: omni-blender-mcp, omni-visual-qa-mcp."
allowed-tools: "Read, Grep, Glob, omni-blender-mcp, omni-visual-qa-mcp"
---

# Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM

Категория: 3D, Фото, Видео, Релизы
Фазы: Implement, Verify
Активируемые MCP: omni-blender-mcp, omni-visual-qa-mcp

## Компактная инструкция (Tier 0/1)
[media-blender-vlm-loop] Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM. Активирует MCP: omni-blender-mcp, omni-visual-qa-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 28: media-blender-vlm-loop
Категория: 3D, Фото, Видео, Релизы
Назначение: Контур 2 Blender 6 ракурсов, wireframe, X-ray и Turntable Diff для VLM
Триггеры фаз: Implement, Verify
Сигнатуры ошибок: нет
Подключаемые MCP: omni-blender-mcp, omni-visual-qa-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
