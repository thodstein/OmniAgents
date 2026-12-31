---
name: media-3d-cad-mesh-qa
description: "B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android. MCP: omni-3d-cad-mcp, omni-3d-kit-mcp."
allowed-tools: "Read, Grep, Glob, omni-3d-cad-mcp, omni-3d-kit-mcp"
---

# B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android

Категория: 3D, Фото, Видео, Релизы
Фазы: Implement, Verify
Активируемые MCP: omni-3d-cad-mcp, omni-3d-kit-mcp

## Компактная инструкция (Tier 0/1)
[media-3d-cad-mesh-qa] B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android. Активирует MCP: omni-3d-cad-mcp, omni-3d-kit-mcp. Соблюдать PrivacyGate и Zero-Unwrap.

## Полное правило
# SKILL 27: media-3d-cad-mesh-qa
Категория: 3D, Фото, Видео, Релизы
Назначение: B-Rep CAD (truck) и оптимизация GLB/glTF через meshopt для Android
Триггеры фаз: Implement, Verify
Сигнатуры ошибок: нет
Подключаемые MCP: omni-3d-cad-mcp, omni-3d-kit-mcp
Правило: Выполнять только через атомарные транзакции, CAS BLAKE3 снапшоты и обязательные Stop-Gates.
