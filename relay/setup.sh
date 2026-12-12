#!/usr/bin/env bash
#
# 문자 중계 서버 설치 — 우분투 24.04 서버에서 한 번 돌립니다.
#
#   curl -fsSL https://raw.githubusercontent.com/dlwldn4824/bandy/main/relay/setup.sh | sudo bash -s -- relay.hibandy.com
#
# 하는 일:
#   1. Node 와 Caddy 를 깝니다
#   2. 중계 서버 파일을 /opt/sms-relay 에 받습니다
#   3. 중계 비밀값을 만들어 /etc/sms-relay.env 에 둡니다 (이미 있으면 그대로 둡니다)
#   4. 서버가 꺼졌다 켜져도 다시 뜨게 systemd 에 올립니다
#   5. Caddy 가 주신 도메인으로 HTTPS 를 받아 중계 서버로 넘기게 합니다
#
# 다시 돌려도 됩니다. 비밀값은 바뀌지 않고 파일만 새로 받습니다.
#
# 솔라피 키는 이 서버에 두지 않습니다. 이 서버가 아는 것은 중계 비밀값뿐입니다.

set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "쓰는 법: sudo bash setup.sh <도메인>   예) sudo bash setup.sh relay.hibandy.com"
  exit 1
fi
if [ "$(id -u)" != "0" ]; then
  echo "관리자 권한이 필요합니다. 앞에 sudo 를 붙여 다시 돌려 주세요."
  exit 1
fi

RAW="https://raw.githubusercontent.com/dlwldn4824/bandy/main/relay"
ENV_FILE="/etc/sms-relay.env"

echo "[1/5] Node 와 Caddy 를 깝니다"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null
apt-get install -y nodejs caddy curl openssl >/dev/null

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Node $NODE_MAJOR 이 깔렸습니다. 18 이상이어야 합니다 — 우분투 24.04 에서 다시 해 주세요."
  exit 1
fi

echo "[2/5] 중계 서버 파일을 받습니다"
id smsrelay >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin smsrelay
install -d -o root -g root -m 755 /opt/sms-relay
curl -fsSL "$RAW/sms-relay.mjs" -o /opt/sms-relay/sms-relay.mjs
chmod 644 /opt/sms-relay/sms-relay.mjs

echo "[3/5] 중계 비밀값"
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  printf 'RELAY_SECRET=%s\nPORT=8787\nHOST=127.0.0.1\n' "$(openssl rand -hex 32)" > "$ENV_FILE"
  echo "      새로 만들었습니다"
else
  echo "      이미 있는 것을 그대로 씁니다"
fi
chown root:smsrelay "$ENV_FILE"
chmod 640 "$ENV_FILE"

echo "[4/5] 꺼졌다 켜져도 다시 뜨게 합니다"
cat > /etc/systemd/system/sms-relay.service <<'UNIT'
[Unit]
Description=BANDY 문자 중계 서버
After=network-online.target
Wants=network-online.target

[Service]
User=smsrelay
EnvironmentFile=/etc/sms-relay.env
ExecStart=/usr/bin/node /opt/sms-relay/sms-relay.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable sms-relay >/dev/null 2>&1
systemctl restart sms-relay

echo "[5/5] HTTPS 를 받습니다 ($DOMAIN)"
if [ -f /etc/caddy/Caddyfile ] && ! grep -q "sms-relay" /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-sms-relay"
fi
cat > /etc/caddy/Caddyfile <<CADDY
# sms-relay — relay/setup.sh 가 적었습니다
$DOMAIN {
	reverse_proxy 127.0.0.1:8787
}
CADDY
systemctl enable caddy >/dev/null 2>&1
systemctl restart caddy

sleep 2
LOCAL_OK="$(curl -fsS http://127.0.0.1:8787/health || true)"
PUBLIC_IP="$(curl -4 -fsS https://checkip.amazonaws.com || true)"
SECRET="$(grep '^RELAY_SECRET=' "$ENV_FILE" | cut -d= -f2)"

echo
echo "────────────────────────────────────────────"
if [ "$LOCAL_OK" = '{"ok":true}' ]; then
  echo "중계 서버가 떴습니다."
else
  echo "중계 서버가 답하지 않습니다. 이것을 돌려 까닭을 보세요:  journalctl -u sms-relay -n 20"
fi
echo
echo "이 서버의 IP (솔라피의 「IP 직접 입력」 에 넣는 값):"
echo "    ${PUBLIC_IP:-알 수 없음 — 클라우드 콘솔에서 고정 IP 를 확인하세요}"
echo
echo "버셀에 넣을 값 둘:"
echo "    SMS_RELAY_URL     https://$DOMAIN"
echo "    SMS_RELAY_SECRET  $SECRET"
echo
echo "주소가 열리는지 확인 (1~2분 뒤, {\"ok\":true} 가 나오면 됩니다):"
echo "    curl https://$DOMAIN/health"
echo
echo "비밀값은 버셀에만 넣으세요. 채팅이나 저장소에 붙이지 마세요."
echo "────────────────────────────────────────────"
