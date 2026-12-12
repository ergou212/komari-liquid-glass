# Komari Liquid Glass · 构建与部署

前端作为 Komari 的**默认主题**嵌入后端二进制，部署方式与官方完全一致。

## 一、直接使用编译好的二进制

交付目录里的 `komari-liquid-glass-linux-amd64` 已内置新前端：

```bash
chmod +x komari-liquid-glass-linux-amd64
./komari-liquid-glass-linux-amd64 server -l 0.0.0.0:25774
```

首次启动会进入安装向导（浏览器打开 `http://<IP>:25774`），设置管理员账号、站点名和指标数据库。
已有 Komari 实例：停止旧进程，用新二进制以相同的 `-d`（数据库路径）启动即可，数据库和 Agent 无需任何改动。

## 二、从源码构建

依赖：Node 22 / npm 10、Go 1.24+（会自动拉取 go.mod 要求的工具链）、gcc（SQLite 需要 CGO）、zstd、tar。

```bash
# 1. 前端
git clone https://github.com/komari-monitor/komari-web.git
cd komari-web
git am /path/to/komari-liquid-glass.patch   # 或直接使用交付的源码包
npm ci
npm run build                                 # 输出 dist/

# 2. 打包为默认主题（官方格式）
tar -cf /tmp/dist.tar -C dist .
zstd -19 -T0 -f /tmp/dist.tar -o ../komari/web/public/defaultTheme/dist.tar.zst
cp komari-theme.json ../komari/web/public/defaultTheme/komari-theme.json

# 3. 后端
cd ../komari
CGO_ENABLED=1 go build -trimpath \
  -tags "nomsgpack sqlite_omit_load_extension" \
  -ldflags "-s -w" -o komari .
```

注意：`CGO_ENABLED=0` 会编译失败（`internal/sqlitetune` 依赖 cgo 版 sqlite3），必须开启 CGO。

## 三、只作为主题安装（不替换二进制）

把 `dist/` 与 `komari-theme.json` 打成 zip（根目录含 `komari-theme.json` 和 `dist/`），在“管理后台 → 主题管理”上传即可。
此时需要把 `komari-theme.json` 的 `short` 改成非 `default` 的值（例如 `liquid-glass`），避免与内置默认主题冲突。

## 四、Docker

官方 Dockerfile 复制名为 `komari-${TARGETOS}-${TARGETARCH}` 的预编译二进制：按第二步构建，把产物命名为 `komari-linux-amd64`（或对应架构）放在仓库根目录，再执行 `docker build --build-arg TARGETOS=linux --build-arg TARGETARCH=amd64 -t komari-liquid-glass .`。

## 五、反向代理

与原版相同：需要转发 WebSocket（`/api/rpc2`、`/api/clients/v2/rpc`、终端）。建议启用 HTTPS，否则首页会显示原有的安全警告。

## 六、可选设置

- 关闭液态玻璃 WebGL 效果：登录后在右上角头像菜单关闭“液态玻璃光学效果”（保存在浏览器 localStorage `lg-glass=off`），或在系统中开启“减弱动态效果”。
- 主题设置（管理后台 → 默认主题设置）中的所有原有选项继续生效。

## 七、一键管理菜单（推荐）

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/ergou212/komari-liquid-glass/main/scripts/komari.sh)
```

首次运行会自动下载二进制、校验 SHA256、注册 systemd 服务并启动，之后输入 `komari` 打开菜单：
安装 / 更新、启动、停止、重启、状态、日志、配置域名 + HTTPS（Caddy，开启 gzip/zstd 压缩）、取消域名、改端口、
重置管理员密码、关闭 2FA、强制允许密码登录、备份数据、更新菜单、卸载。
也可以直接用 `komari update`、`komari restart`、`komari status`、`komari log`。
已有手动配置的 `komari.service` 和 Caddy 反代时，菜单会自动识别安装目录、端口和域名，不会覆盖。
