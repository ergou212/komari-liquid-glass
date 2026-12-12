#!/usr/bin/env node
/**
 * 把 dist/ 打包成可上传到官方 Komari 的主题包（zip 根目录：komari-theme.json + dist/）。
 * 仓库里的 komari-theme.json 用于“内置默认主题”（short=default）；作为独立主题时改为：
 *   short = liquid-glass（不能是 default）
 *   url   = GitHub 仓库地址 → 官方后台“主题管理 → 更新”会自动拉取该仓库最新 Release 的第一个附件
 * 用法：node scripts/build-theme.mjs [版本号] [输出路径]
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const version = process.argv[2] || new Date().toISOString().slice(0, 10).replaceAll("-", ".");
const out = resolve(process.argv[3] || join(root, "komari-theme-liquid-glass.zip"));
const repo = process.env.GITHUB_REPOSITORY || "ergou212/komari-liquid-glass";

if (!existsSync(join(root, "dist", "index.html"))) {
  console.error("dist/index.html 不存在，请先运行 npm run build");
  process.exit(1);
}
const meta = JSON.parse(readFileSync(join(root, "komari-theme.json"), "utf8"));
meta.name = "Komari Liquid Glass";
meta.short = "liquid-glass";
meta.version = version;
meta.description = "Apple-style Liquid Glass theme for Komari (WebGL2 glass with CSS fallback)";
meta.url = `https://github.com/${repo}`;

const work = mkdtempSync(join(tmpdir(), "lg-theme-"));
writeFileSync(join(work, "komari-theme.json"), JSON.stringify(meta, null, 2) + "\n");
cpSync(join(root, "dist"), join(work, "dist"), { recursive: true });
mkdirSync(resolve(out, ".."), { recursive: true });
rmSync(out, { force: true });
execFileSync("zip", ["-qr9", out, "komari-theme.json", "dist"], { cwd: work, stdio: "inherit" });
rmSync(work, { recursive: true, force: true });
console.log(`主题包：${out}（short=${meta.short}, version=${version}）`);
