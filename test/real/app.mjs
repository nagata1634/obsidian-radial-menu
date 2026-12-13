// 本物の Obsidian を、コンテナの中の仮の画面で動かす。ペンとキーは CDP の本物の入力（isTrusted）で送る。
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import { chromium } from "/h/node_modules/playwright-core/index.mjs";

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const EX = "obsidian-excalidraw-plugin";
export const ME = "pen-radial-menu";

/** config: プラグインの data.json に書く中身（undefined なら書かない）。plugin: false なら自分のプラグインを入れない */
export async function start({ config, plugin = true, size = [1400, 900], lang = "ja", theme = "moonstone" } = {}) {
  const H = fs.mkdtempSync("/tmp/home-"), V = H + "/vault", P = V + "/.obsidian/plugins";
  fs.mkdirSync(H + "/.config/obsidian", { recursive: true });
  fs.mkdirSync(P + "/" + EX, { recursive: true });
  for (const f of ["main.js", "manifest.json", "styles.css"]) fs.copyFileSync("/excalidraw/" + f, `${P}/${EX}/${f}`);
  if (fs.existsSync("/scripts")) fs.cpSync("/scripts", V + "/Scripts", { recursive: true });
  fs.writeFileSync(`${P}/${EX}/data.json`, JSON.stringify({ folder: "", scriptFolderPath: "Scripts", previousRelease: JSON.parse(fs.readFileSync("/excalidraw/manifest.json")).version, showReleaseNotes: false, showNewVersionNotification: false, compareManifestToPluginVersion: false, defaultPenMode: "never", libraryStorageMode: "vault", libraryMigrationStatus: "not-required", startupScriptPath: process.env.STARTUP ?? "" }));
  if (plugin) {
    fs.mkdirSync(`${P}/${ME}`);
    for (const f of ["main.js", "manifest.json", "styles.css"]) fs.copyFileSync("/me/" + f, `${P}/${ME}/${f}`);
    if (config !== undefined) fs.writeFileSync(`${P}/${ME}/data.json`, typeof config === "string" ? config : JSON.stringify(config));
  }
  fs.writeFileSync(V + "/.obsidian/community-plugins.json", JSON.stringify(plugin ? [EX, ME] : [EX]));
  fs.writeFileSync(V + "/.obsidian/hotkeys.json", JSON.stringify({ [`${ME}:open-basic`]: [{ modifiers: [], key: "F9" }], [`${ME}:open-main`]: [{ modifiers: [], key: "F9" }] }));
  fs.writeFileSync(V + "/.obsidian/appearance.json", JSON.stringify({ theme }));
  fs.writeFileSync(V + "/メモ.md", "# 試験用のノート\n\n本文の文字\n");
  fs.writeFileSync(H + "/.config/obsidian/obsidian.json", JSON.stringify({ vaults: { aaaaaaaaaaaaaaaa: { path: V, ts: 1, open: true } } }));
  fs.writeFileSync(H + "/.config/obsidian/aaaaaaaaaaaaaaaa.json", JSON.stringify({ x: 0, y: 0, width: size[0], height: size[1], isMaximized: false, devTools: false, zoom: 0 }));
  // 画面（Xvfb）・窓の管理（openbox）・Obsidian を別々に動かす。終わるときは Obsidian を先に閉じる
  const env = { ...process.env, HOME: H, DISPLAY: ":9" }, quiet = { env, stdio: "ignore" };
  const xvfb = spawn("Xvfb", [":9", "-screen", "0", `${size[0]}x${size[1]}x24`, "-nolisten", "tcp"], quiet);
  for (let i = 0; i < 50 && !fs.existsSync("/tmp/.X11-unix/X9"); i++) await wait(100);
  const wm = spawn("openbox", [], quiet);
  const proc = spawn("/app/obsidian", ["--no-sandbox", "--disable-gpu", "--remote-debugging-port=9222"], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "", exit = null; for (const s of [proc.stdout, proc.stderr]) s.on("data", (d) => (log += d));
  const ended = new Promise((r) => proc.on("exit", (code, signal) => { exit = { code, signal, at: new Date().toISOString() }; r(); }));
  let browser; for (let i = 0; i < 80 && !browser; i++) { await wait(250); try { browser = await chromium.connectOverCDP("http://127.0.0.1:9222"); } catch {} }
  if (!browser) throw new Error("起動しない " + log.slice(-800));
  const ctx = browser.contexts()[0]; let page;
  for (let i = 0; i < 80 && !page; i++) { page = ctx.pages().find((p) => p.url().includes("index.html")); await wait(100); }
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  let crashes = 0; ctx.on("page", (p) => p.on("crash", () => crashes++)); page.on("crash", () => crashes++);
  await page.waitForFunction(() => window.app?.workspace?.layoutReady);
  await page.evaluate(async (lang) => { localStorage.setItem("language", lang); await app.plugins.setEnable(true); }, lang);
  await page.reload(); await page.waitForFunction(() => window.app?.workspace?.layoutReady); await wait(2500);
  await page.evaluate(() => document.querySelectorAll(".modal-close-button").forEach((b) => b.click()));
  const t = { page, ctx, errors, vault: V, browser, log: () => log };
  const cdps = new Map(); t.cdp = async (p = page) => { if (!cdps.has(p)) cdps.set(p, await ctx.newCDPSession(p)); return cdps.get(p); };
  /** ペン 1 つの動き */
  t.pen = async (type, x, y, { buttons = type === "mouseMoved" ? 0 : 1, p = page, pointerType = "pen" } = {}) =>
    (await t.cdp(p)).send("Input.dispatchMouseEvent", { type, x, y, pointerType, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons: type === "mouseReleased" ? 0 : buttons, clickCount: type === "mouseMoved" ? 0 : 1, force: type === "mouseReleased" ? 0 : 0.5 });
  t.hover = async (x, y, o) => { await t.pen("mouseMoved", x, y, { ...o, buttons: 0 }); await wait(30); };
  t.tap = async (x, y, o) => { await t.pen("mouseMoved", x, y, { ...o, buttons: 0 }); await t.pen("mousePressed", x, y, o); await t.pen("mouseReleased", x, y, o); await wait(150); };
  t.stroke = async (pts) => { await t.hover(...pts[0]); await t.pen("mousePressed", ...pts[0]); for (const q of pts) { await t.pen("mouseMoved", ...q, { buttons: 1 }); await wait(8); } await t.pen("mouseReleased", ...pts.at(-1)); await wait(150); };
  t.key = async (k, p = page) => { await p.keyboard.press(k); await wait(120); };
  /** 開いているメニュー。無ければ null */
  t.menu = (p = page) => p.evaluate(() => {
    const o = document.querySelectorAll(".pen-radial-menu"); if (!o.length) return null;
    const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; };
    const d = o[0].querySelector(".pen-radial-menu-disc"), outer = parseFloat(getComputedStyle(d).getPropertyValue("--prm-outer"));
    return { count: o.length, name: d.ariaLabel, hub: c(d.querySelector(".pen-radial-menu-hub")), hubName: d.querySelector(".pen-radial-menu-hub").ariaLabel, outer, items: [...d.querySelectorAll(".pen-radial-menu-item")].map((e) => ({ name: e.textContent, at: c(e), blocked: e.classList.contains("is-blocked"), marked: e.classList.contains("is-marked"), icon: !!e.querySelector("svg") })) };
  });
  t.tapItem = async (name, p = page) => { const m = await t.menu(p), i = m?.items.find((x) => x.name === name); if (!i) throw new Error(`項目が無い: ${name} / ${JSON.stringify(m?.items.map((x) => x.name))}`); await t.tap(i.at[0], i.at[1], { p }); };
  /** 新しい絵を開く */
  t.drawing = async () => {
    await page.evaluate((EX) => app.commands.executeCommandById(EX + ":excalidraw-autocreate-newtab"), EX);
    await page.waitForFunction((EX) => app.workspace.activeLeaf?.view?.getViewType?.() === "excalidraw" && app.workspace.activeLeaf.view.excalidrawAPI?.getAppState, EX, { timeout: 20000 });
    await wait(800);
    const b = await page.evaluate(() => { const r = app.workspace.activeLeaf.view.containerEl.querySelector("canvas.interactive").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    t.mid = [Math.round(b[0] + b[2] / 2), Math.round(b[1] + b[3] / 2)]; t.box = b;
  };
  t.st = () => page.evaluate(() => { const a = app.workspace.activeLeaf.view.excalidrawAPI, s = a.getAppState(); return { tool: s.activeTool.type, color: s.currentItemStrokeColor, width: s.currentItemStrokeWidth, sel: Object.keys(s.selectedElementIds).filter((k) => s.selectedElementIds[k]), sidebar: s.openSidebar?.name ?? s.openSidebar ?? null, els: a.getSceneElements().map((e) => ({ id: e.id, type: e.type, locked: e.locked, x: e.x, y: e.y, text: e.text })) }; });
  /** X11 の窓の番号。窓を本当に手前に出す（Playwright は「どの窓も手前」に見せかけるので、それを切る） */
  const x = (...a) => { try { return execFileSync("xdotool", a, { env, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } };
  t.windows = () => x("search", "--name", " - Obsidian ").split("\n").filter(Boolean);
  t.front = async (id) => { for (const p of ctx.pages()) await (await t.cdp(p)).send("Emulation.setFocusEmulationEnabled", { enabled: false }).catch(() => {}); x("windowactivate", "--sync", id); await wait(400); };
  t.alive = () => exit === null && crashes === 0;
  /** 正しく閉じる。途中で落ちていた・閉じるときに落ちた、を区別して返す。落ちていなければ null */
  t.close = async () => {
    const early = exit, inside = crashes;
    if (!early) { await browser.newBrowserCDPSession().then((c) => c.send("Browser.close")).catch(() => {}); await Promise.race([ended, wait(10000)]); }
    const hung = !exit; if (hung) { proc.kill("SIGKILL"); await ended; }
    wm.kill(); xvfb.kill(); await wait(200); fs.rmSync(H, { recursive: true, force: true });
    if (early) return `試験の途中で Obsidian が終わった ${JSON.stringify(early)}`;
    if (inside) return `画面のプロセスが ${inside} 回落ちた`;
    if (hung) return "閉じる命令で終わらない";
    return exit.signal || exit.code ? `閉じるときに落ちた ${JSON.stringify(exit)}` : null;
  };
  return t;
}
