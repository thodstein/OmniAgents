# Bypass Frankenstein Windows Launcher for acc-claude-1
# Active Layers: sing-box (VLESS/Reality) + Zapret (WinDivert/nfqws) + ByeDPI (ciadpi SOCKS5) + AmneziaWG (AWG Junk)
Start-Process -NoNewWindow "ciadpi.exe" -ArgumentList "--ip 127.0.0.1 --port 1080 --disorder 1 --split 1+s --ttl 4 --fake -1 --tlsrec 1+s"
Start-Process -NoNewWindow "winws.exe" -ArgumentList "--wf-tcp=80,443 --wf-udp=443 --filter-tcp=443 --dpi-desync=fake,multisplit --dpi-desync-ttl=4 --dpi-desync-fooling=md5sig"
Start-Process -NoNewWindow "sing-box.exe" -ArgumentList "run -c .omni/network/sing-box.frankenstein.acc-claude-1.json"
$env:HTTP_PROXY = "http://127.0.0.1:10809"
$env:HTTPS_PROXY = "http://127.0.0.1:10809"
$env:ALL_PROXY = "socks5h://127.0.0.1:10808"
Write-Host "Bypass Frankenstein active -> SOCKS5 :10808 | HTTP :10809"
