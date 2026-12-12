#!/usr/bin/env bash
# Komari + Liquid Glass 主题 管理菜单
# 程序使用官方 Komari（komari-monitor/komari 最新 Release），界面使用 Liquid Glass 主题（本仓库最新 Release）。
# 安装：bash <(curl -fsSL https://raw.githubusercontent.com/ergou212/komari-liquid-glass/main/scripts/komari.sh)
# 之后输入 komari 打开菜单；也可直接 komari update / theme / start / stop / restart / status / log
set -uo pipefail

REPO="ergou212/komari-liquid-glass"
RAW="https://raw.githubusercontent.com/${REPO}"
SELF_URL="${RAW}/main/scripts/komari.sh"
OFFICIAL_URL="https://github.com/komari-monitor/komari/releases/latest/download"
THEME_URL="${KOMARI_THEME_URL:-https://github.com/${REPO}/releases/latest/download/komari-theme-liquid-glass.zip}"
THEME_SHORT="liquid-glass"
CONF="/etc/komari-lg.conf"
SERVICE="komari"
UNIT="/etc/systemd/system/${SERVICE}.service"
CADDYFILE="/etc/caddy/Caddyfile"
MENU_BIN="/usr/local/bin/komari"

G='\033[32m'; R='\033[31m'; Y='\033[33m'; B='\033[36m'; N='\033[0m'
ok()   { echo -e "${G}✓${N} $*"; }
warn() { echo -e "${Y}!${N} $*"; }
err()  { echo -e "${R}✗${N} $*"; }

[ "$(id -u)" -eq 0 ] || { err "请用 root 运行（sudo -i 后再执行）"; exit 1; }

# ── 配置：安装目录 / 端口 / 域名 ──
DIR=""; PORT="25774"; DOMAIN=""
[ -f "$CONF" ] && . "$CONF"
if [ -z "$DIR" ] && [ -f "$UNIT" ]; then
  DIR=$(sed -n 's/^WorkingDirectory=//p' "$UNIT" | head -1)
  p=$(sed -n 's/.*server -l [^:]*:\([0-9]*\).*/\1/p' "$UNIT" | head -1); [ -n "$p" ] && PORT="$p"
fi
# 已手动配置过 Caddy 反代（未经本菜单）时，从 Caddyfile 识别域名
if [ -z "$DOMAIN" ] && [ ! -f "$CONF" ] && [ -f "$CADDYFILE" ] && grep -q "reverse_proxy 127.0.0.1:$PORT" "$CADDYFILE"; then
  DOMAIN=$(awk '/\{/{print $1; exit}' "$CADDYFILE")
fi
DIR="${DIR:-/opt/komari}"
BIN="$DIR/komari"
DB="$DIR/data/komari.db"

save_conf() { printf 'DIR="%s"\nPORT="%s"\nDOMAIN="%s"\n' "$DIR" "$PORT" "$DOMAIN" > "$CONF"; }
installed() { [ -x "$BIN" ]; }
running()   { systemctl is-active --quiet "$SERVICE"; }
listen_addr() { [ -n "$DOMAIN" ] && echo "127.0.0.1:$PORT" || echo "0.0.0.0:$PORT"; }
pause() { echo; read -rp "按回车返回菜单…" _; }

write_unit() {
  cat > "$UNIT" <<UNIT
[Unit]
Description=Komari Monitor (Liquid Glass)
After=network.target

[Service]
WorkingDirectory=$DIR
ExecStart=$BIN server -l $(listen_addr)
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
}

install_self() {
  local src="${BASH_SOURCE[0]:-}"
  if [ -n "$src" ] && [ -f "$src" ] && [ "$(readlink -f "$src")" != "$MENU_BIN" ]; then
    cp "$src" "$MENU_BIN"
  elif [ ! -f "$MENU_BIN" ] || [ "${1:-}" = "force" ]; then
    curl -fsSL "$SELF_URL" -o "$MENU_BIN.tmp" && mv "$MENU_BIN.tmp" "$MENU_BIN"
  fi
  chmod +x "$MENU_BIN" 2>/dev/null
}

arch_suffix() {
  case "$(uname -m)" in
    x86_64|amd64) echo amd64 ;;
    aarch64|arm64) echo arm64 ;;
    *) return 1 ;;
  esac
}

do_install() {
  local arch; arch=$(arch_suffix) || { err "不支持的架构：$(uname -m)"; return 1; }
  mkdir -p "$DIR"
  local tmp; tmp=$(mktemp -d)
  echo "下载官方 Komari 最新版…"
  curl -fL --progress-bar -o "$tmp/komari" "$OFFICIAL_URL/komari-linux-$arch" || { err "下载失败"; rm -rf "$tmp"; return 1; }
  chmod +x "$tmp/komari"
  "$tmp/komari" --help >/dev/null 2>&1 || { err "下载的文件无法运行，已放弃"; rm -rf "$tmp"; return 1; }
  local was_running=0; running && was_running=1
  if installed && cmp -s "$tmp/komari" "$BIN"; then
    ok "程序已经是最新版本"
  else
    installed && cp "$BIN" "$BIN.bak" && ok "旧程序已备份为 $BIN.bak"
    [ $was_running -eq 1 ] && systemctl stop "$SERVICE"
    install -m 755 "$tmp/komari" "$BIN"
    ok "程序已更新：$("$BIN" --help 2>&1 | sed -n 's/.*Komari Monitor \([^ ]*\).*/\1/p' | head -1)"
  fi
  rm -rf "$tmp"
  [ -f "$UNIT" ] || write_unit
  save_conf
  do_theme quiet
  systemctl enable "$SERVICE" >/dev/null 2>&1; systemctl restart "$SERVICE"
  if [ $was_running -eq 1 ]; then ok "已重启"; else ok "Komari 已启动"; fi
  show_url
}

extract_zip() { # zip 目标目录
  if command -v unzip >/dev/null 2>&1; then unzip -qo "$1" -d "$2"
  elif command -v python3 >/dev/null 2>&1; then python3 -m zipfile -e "$1" "$2"
  else apt-get install -y -qq unzip >/dev/null 2>&1 && unzip -qo "$1" -d "$2"; fi
}

# 下载 / 更新 Liquid Glass 主题文件到 data/theme/liquid-glass
do_theme() {
  local tmp; tmp=$(mktemp -d)
  [ "${1:-}" = "quiet" ] || echo "下载 Liquid Glass 主题最新版…"
  if ! curl -fsSL -o "$tmp/theme.zip" "$THEME_URL"; then err "主题下载失败"; rm -rf "$tmp"; return 1; fi
  mkdir -p "$tmp/x" && extract_zip "$tmp/theme.zip" "$tmp/x" || { err "解压失败"; rm -rf "$tmp"; return 1; }
  [ -f "$tmp/x/komari-theme.json" ] && [ -f "$tmp/x/dist/index.html" ] || { err "主题包不完整"; rm -rf "$tmp"; return 1; }
  local dest="$DIR/data/theme/$THEME_SHORT"
  mkdir -p "$DIR/data/theme"
  rm -rf "$dest.new" && mv "$tmp/x" "$dest.new" && rm -rf "$dest" && mv "$dest.new" "$dest"
  rm -rf "$tmp"
  local v; v=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$dest/komari-theme.json" | head -1)
  ok "Liquid Glass 主题已就位（版本 $v）"
  local cur; cur=$(current_theme)
  if [ "$cur" != "$THEME_SHORT" ] && [ "$cur" != "未初始化" ]; then
    warn "主题还没启用：选 8 启用，或在后台“主题管理”里启用"
  fi
}

ensure_sqlite() { command -v sqlite3 >/dev/null 2>&1 || apt-get install -y -qq sqlite3 >/dev/null 2>&1; command -v sqlite3 >/dev/null 2>&1; }
current_theme() {
  [ -f "$DB" ] || { echo "未初始化"; return; }
  ensure_sqlite || { echo "?"; return; }
  sqlite3 "$DB" "select value from configs where key='theme'" 2>/dev/null | tr -d '"'
}
set_theme() { # short
  [ -f "$DB" ] || { err "还没有完成安装向导（先在浏览器里完成初始化）"; return 1; }
  ensure_sqlite || { err "需要 sqlite3，请在后台“主题管理”里手动切换"; return 1; }
  [ "$1" = "default" ] || [ -f "$DIR/data/theme/$1/komari-theme.json" ] || do_theme || return 1
  local was=0; running && was=1 && systemctl stop "$SERVICE"
  sqlite3 "$DB" "INSERT INTO configs(key,value) VALUES('theme','\"$1\"') ON CONFLICT(key) DO UPDATE SET value=excluded.value"
  [ $was -eq 1 ] && systemctl start "$SERVICE"
  ok "当前主题：$1（浏览器里刷新即可）"
}

show_url() {
  if [ -n "$DOMAIN" ]; then echo -e "访问地址：${B}https://$DOMAIN${N}"
  else
    local ip; ip=$(curl -fsS4 --max-time 3 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
    echo -e "访问地址：${B}http://$ip:$PORT${N}（首次打开会进入安装向导）"
  fi
}

do_status() {
  if ! installed; then warn "尚未安装（选 1 安装）"; return; fi
  running && ok "运行中" || err "未运行"
  echo "安装目录：$DIR"
  echo "监听地址：$(listen_addr)"
  echo "数据库：  $DB"
  echo "当前主题：$(current_theme)"
  show_url
  echo; systemctl status "$SERVICE" --no-pager -n 5 2>/dev/null | sed -n '1,12p'
}

do_domain() {
  read -rp "输入域名（例如 komari.example.com，留空取消）：" d
  [ -n "$d" ] || return
  if ! command -v caddy >/dev/null 2>&1; then
    echo "安装 Caddy…"
    apt-get update -qq && apt-get install -y -qq caddy || { err "Caddy 安装失败，请参考 https://caddyserver.com/docs/install"; return 1; }
  fi
  [ -f "$CADDYFILE" ] && cp "$CADDYFILE" "$CADDYFILE.bak.$(date +%s)"
  cat > "$CADDYFILE" <<CADDY
$d {
    encode gzip zstd
    reverse_proxy 127.0.0.1:$PORT
}
CADDY
  DOMAIN="$d"; save_conf; write_unit
  systemctl restart "$SERVICE"; systemctl enable --now caddy >/dev/null 2>&1; systemctl restart caddy
  ok "已配置：https://$d（证书自动申请，首次可能要等一两分钟）"
  warn "域名需要先解析到本机 IP；使用 Cloudflare 时先用灰色云朵，证书签发后再改橙色并设为“完全（严格）”"
  warn "Komari 现在只监听 127.0.0.1:$PORT，外网只能通过域名访问"
}

do_remove_domain() {
  [ -n "$DOMAIN" ] || { warn "没有配置域名"; return; }
  DOMAIN=""; save_conf; write_unit; systemctl restart "$SERVICE"
  ok "已改回直接监听 0.0.0.0:$PORT（Caddy 配置保留在 $CADDYFILE，可自行删除）"
}

do_port() {
  read -rp "新端口（当前 $PORT）：" p
  [[ "$p" =~ ^[0-9]+$ ]] && [ "$p" -ge 1 ] && [ "$p" -le 65535 ] || { err "端口无效"; return; }
  PORT="$p"; save_conf; write_unit
  if [ -n "$DOMAIN" ] && [ -f "$CADDYFILE" ]; then sed -i "s#reverse_proxy 127.0.0.1:[0-9]*#reverse_proxy 127.0.0.1:$PORT#" "$CADDYFILE"; systemctl restart caddy; fi
  systemctl restart "$SERVICE"; ok "端口已改为 $PORT"
}

# 需要停服务再操作数据库的命令
with_stopped() {
  installed || { err "尚未安装"; return 1; }
  local was=0; running && was=1 && systemctl stop "$SERVICE"
  (cd "$DIR" && "$@"); local rc=$?
  [ $was -eq 1 ] && systemctl start "$SERVICE"
  return $rc
}

do_passwd() {
  local p1 p2
  read -rsp "新密码（至少 8 位，含大小写字母和数字）：" p1; echo
  read -rsp "再输入一次：" p2; echo
  [ "$p1" = "$p2" ] || { err "两次输入不一致"; return; }
  with_stopped "$BIN" chpasswd -d "$DB" -p "$p1" && ok "密码已修改"
}

do_backup() {
  installed || { err "尚未安装"; return; }
  local f="/root/komari-backup-$(date +%Y%m%d-%H%M%S).tar.gz"
  with_stopped tar -czf "$f" -C "$DIR" data && ok "已备份到 $f"
}

do_uninstall() {
  read -rp "确认卸载 Komari？输入 yes 继续：" a; [ "$a" = "yes" ] || return
  systemctl disable --now "$SERVICE" >/dev/null 2>&1; rm -f "$UNIT"; systemctl daemon-reload
  rm -f "$BIN" "$BIN.bak"
  read -rp "同时删除数据目录 $DIR/data？（不可恢复，输入 yes 删除）：" b
  if [ "$b" = "yes" ]; then rm -rf "$DIR/data"; ok "数据已删除"; else ok "数据已保留在 $DIR/data"; fi
  rm -f "$CONF"
  ok "已卸载。菜单命令保留在 $MENU_BIN，可用 rm $MENU_BIN 删除"
}

menu() {
  while true; do
    clear
    local st="${R}未安装${N}"; installed && { running && st="${G}运行中${N}" || st="${Y}已停止${N}"; }
    echo -e "${B}━━━━━━━━ Komari Liquid Glass ━━━━━━━━${N}"
    echo -e " 状态：$st    目录：$DIR"
    [ -n "$DOMAIN" ] && echo -e " 域名：https://$DOMAIN"
    echo -e "${B}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${N}"
    echo "  1. 安装 / 更新（官方程序 + Liquid Glass 主题）"
    echo "  2. 启动"
    echo "  3. 停止"
    echo "  4. 重启"
    echo "  5. 查看状态与访问地址"
    echo "  6. 查看实时日志（Ctrl+C 退出）"
    echo " ────────────────"
    echo "  7. 只更新 Liquid Glass 主题"
    echo "  8. 启用 Liquid Glass 主题"
    echo "  9. 切回官方默认主题"
    echo " ────────────────"
    echo " 10. 配置域名 + HTTPS（Caddy，开启压缩）"
    echo " 11. 取消域名，改回 IP:端口 访问"
    echo " 12. 修改端口"
    echo " ────────────────"
    echo " 13. 重置管理员密码"
    echo " 14. 关闭两步验证（2FA）"
    echo " 15. 强制允许密码登录"
    echo " 16. 备份数据"
    echo " ────────────────"
    echo " 17. 更新本菜单"
    echo " 18. 卸载"
    echo "  0. 退出"
    echo
    read -rp "请输入序号：" n
    echo
    case "$n" in
      1) do_install ;;
      2) installed && systemctl start "$SERVICE" && ok "已启动" || err "尚未安装" ;;
      3) systemctl stop "$SERVICE" && ok "已停止" ;;
      4) systemctl restart "$SERVICE" && ok "已重启" ;;
      5) do_status ;;
      6) journalctl -u "$SERVICE" -f -n 100 ;;
      7) do_theme ;;
      8) set_theme "$THEME_SHORT" ;;
      9) set_theme default ;;
      10) do_domain ;;
      11) do_remove_domain ;;
      12) do_port ;;
      13) do_passwd ;;
      14) with_stopped "$BIN" disable-2fa -d "$DB" && ok "两步验证已关闭" ;;
      15) with_stopped "$BIN" permit-login -d "$DB" && ok "已允许密码登录" ;;
      16) do_backup ;;
      17) install_self force && ok "菜单已更新，重新输入 komari 打开"; exit 0 ;;
      18) do_uninstall ;;
      0|q) exit 0 ;;
      *) warn "无效序号" ;;
    esac
    pause
  done
}

install_self
case "${1:-}" in
  install|update) do_install ;;
  theme)   do_theme ;;
  start)   systemctl start "$SERVICE" ;;
  stop)    systemctl stop "$SERVICE" ;;
  restart) systemctl restart "$SERVICE" ;;
  status)  do_status ;;
  log|logs) journalctl -u "$SERVICE" -f -n 100 ;;
  "") installed || { echo "首次运行：开始安装 Komari"; do_install; echo; warn "在浏览器里完成安装向导后，回到菜单选 8 启用 Liquid Glass 主题"; pause; }; menu ;;
  *) echo "用法：komari [install|update|theme|start|stop|restart|status|log]"; exit 1 ;;
esac
