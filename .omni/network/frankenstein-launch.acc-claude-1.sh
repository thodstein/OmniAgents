#!/usr/bin/env bash
set -euo pipefail
# Bypass Frankenstein Linux/Android Launcher for acc-claude-1
# Active Layers: sing-box (VLESS/Reality) + Zapret (WinDivert/nfqws) + ByeDPI (ciadpi SOCKS5) + AmneziaWG (AWG Junk)
ciadpi --ip 127.0.0.1 --port 1080 --disorder 1 --split 1+s --ttl 4 --fake -1 --tlsrec 1+s &
sudo nfqws --qnum=200 --dpi-desync=fake,multisplit --dpi-desync-ttl=4 --dpi-desync-fooling=badseq &
sudo awg-quick up .omni/network/amneziawg.frankenstein.acc-claude-1.conf || true
sing-box run -c .omni/network/sing-box.frankenstein.acc-claude-1.json &
export HTTP_PROXY="http://127.0.0.1:10809" HTTPS_PROXY="http://127.0.0.1:10809" ALL_PROXY="socks5h://127.0.0.1:10808"
echo "Bypass Frankenstein READY (SOCKS5 127.0.0.1:10808, HTTP 127.0.0.1:10809)"
