# OmniAgents OS + antigravity-add-model (vahapogut/antigravity-add-model pattern)
$env:CLOUD_CODE_URL = "http://127.0.0.1:50999"
$env:ANTIGRAVITY_CLOUD_CODE_URL = "http://127.0.0.1:50999"
Write-Host "CLOUD_CODE_URL -> $env:CLOUD_CODE_URL (8 моделей активно)"
Start-Process "antigravity" -ArgumentList "."
