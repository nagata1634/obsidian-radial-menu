// 通しの試験。本物の Obsidian＋Excalidraw を 1 回起動して、順に確かめる。
import fs from "node:fs"; import { start, wait, ME, EX } from "./app.mjs";
const preset = JSON.parse(fs.readFileSync("/fixtures/menus.json", "utf8"));
const config = structuredClone(preset);
config.menus.push({ id: "odd", name: "変な設定", items: [{ name: "無い命令", icon: "x", action: { type: "command", id: "no:such" } }, { name: "無いメニュー", action: { type: "menu", id: "gone" } }, { name: "無い絵柄", icon: "no-such-icon", action: { type: "command", id: "app:go-back" } }, { name: "使える", icon: "check", action: { type: "command", id: "command-palette:open" } }] });
const t = await start({ config }); const { page } = t; t.ctx.setDefaultTimeout(5000);
let ok = 0, ng = 0;
const yes = (v, m) => { if (!v) throw new Error(m); };
const sorted = (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
const eq = (a, b, m = "") => { if (JSON.stringify(a, sorted) !== JSON.stringify(b, sorted)) throw new Error(`${m} 期待 ${JSON.stringify(b)} / 実際 ${JSON.stringify(a)}`); };
const test = async (name, f) => {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  t.errors.length = 0;
  try { await f(); eq(t.errors.filter((e) => !/ERR_INTERNET|ERR_NAME|Failed to load resource|fetch/i.test(e)), [], "画面の失敗の記録"); ok++; console.log("○ " + name); }
  catch (e) { ng++; console.log("× " + name + " — " + String(e.message).split("\n")[0]); for (const [i, p] of t.ctx.pages().entries()) await p.screenshot({ path: `/out/失敗-${ng}${i ? "-別窓" : ""}.png` }).catch(() => {}); }
  for (let i = 0; i < 3 && (await t.menu().catch(() => null)); i++) await page.evaluate((ME) => app.plugins.plugins[ME]?.view?.close(), ME).catch(() => {});
};
const open = async (at = t.mid) => { await t.hover(...at); await t.key("F9"); const m = await t.menu(); yes(m, "メニューが開かない"); return m; };
const reset = (els = []) => page.evaluate((els) => { const a = app.workspace.activeLeaf.view.excalidrawAPI; a.updateScene({ elements: [], appState: { openSidebar: null, selectedElementIds: {} } }); a.setActiveTool({ type: "selection" }); }, els).then(() => wait(120));
const dirty = async () => (await t.st()).els.length;
const focus = () => page.evaluate(() => { const e = document.activeElement; return e.tagName + "." + [...e.classList].join("."); });

console.log("Obsidian の版:", (await page.title()).match(/[\d.]+$/)?.[0]); await t.drawing();
await page.waitForFunction((ids) => ids.every((i) => app.commands.commands[i]), preset.menus.flatMap((m) => m.items).filter((i) => i.action.type === "command").map((i) => i.action.id), { timeout: 30000 });
await page.evaluate(() => { window.ran = []; const c = app.commands, f = c.executeCommandById; c.executeCommandById = function (id) { window.ran.push(id); return f.apply(this, arguments); };
  const v = app.workspace.activeLeaf.view.containerEl; window.keys = []; v.addEventListener("keydown", (e) => window.keys.push([e.key, e.ctrlKey, e.shiftKey, e.isTrusted]), true); });

// ---- 32 項目 ----
const tool = (x) => async () => eq((await t.st()).tool, x, "道具"), pen = (k, v) => async () => { const s = await t.st(); eq([s.tool, s[k]], ["freedraw", v], "ペン"); };
const grew = (type) => async () => { await page.waitForFunction(() => app.workspace.activeLeaf.view.excalidrawAPI.getSceneElements().length > 0, null, { timeout: 3000 }); const e = (await t.st()).els; yes(e.some((x) => x.type === type), "増えた物 " + e.map((x) => x.type)); };
const library = async () => eq((await t.st()).sidebar, "library");
const effect = { "ペン": tool("freedraw"), "消しゴム": tool("eraser"), "選択": tool("selection"), "黒": pen("color", "#000000"), "青": pen("color", "#0066FF"), "赤": pen("color", "#FF0000"), "黄": pen("color", "#FFFF00"), "太さ 0.5": pen("width", 0.5), "太さ 1": pen("width", 1), "太さ 2": pen("width", 2), "太さ 4": pen("width", 4),
  "ライブラリ": library, "四角を置く": grew("rectangle"), "丸を置く": grew("ellipse"), "文字を置く": grew("text"), "矢印を置く": grew("arrow"), "枠を置く": grew("frame"),
  "投げ縄": tool("lasso"), "手のひら": tool("hand"), "長方形": tool("rectangle"), "ひし形": tool("diamond"), "円": tool("ellipse"), "直線": tool("line"), "矢印": tool("arrow") };
const draw = async () => { await page.evaluate(() => app.workspace.activeLeaf.view.excalidrawAPI.setActiveTool({ type: "freedraw" })); await wait(100); const [x, y] = t.mid; await t.stroke([[x - 200, y - 100], [x - 150, y - 80], [x - 100, y - 100]]); };
const path = { basic: null, pen: "色と太さ", insert: "挿入", shapes: "図形" };
let reached = 0;
for (const menu of preset.menus) for (const item of menu.items) await test(`項目: ${menu.name} → ${item.name}`, async () => {
  await reset(); const { action } = item; let before = 0;
  if (item.name === "元に戻す" || item.name === "やり直す") { await draw(); await draw(); before = await dirty(); eq(before, 2, "下ごしらえの線"); if (item.name === "やり直す") { await t.key("Control+z"); eq(await dirty(), 1, "下ごしらえの取り消し"); } }
  if (item.name === "ロック") { await draw(); await page.evaluate(() => { const a = app.workspace.activeLeaf.view.excalidrawAPI; a.setActiveTool({ type: "selection" }); a.updateScene({ appState: { selectedElementIds: { [a.getSceneElements()[0].id]: true } } }); }); await wait(100); }
  await open(); if (path[menu.id]) await t.tapItem(path[menu.id]);
  eq((await t.menu()).name, menu.name); await page.evaluate(() => { window.ran = []; window.keys = []; });
  let chooser; if (item.name === "画像") chooser = page.waitForEvent("filechooser", { timeout: 2000 }).catch(() => null);
  await t.tapItem(item.name); await wait(250);
  if (action.type === "menu") { eq((await t.menu()).name, preset.menus.find((m) => m.id === action.id).name); reached++; return; }
  eq(await t.menu(), null, "閉じていない");
  if (action.type === "command") { eq(await page.evaluate(() => window.ran), [action.id], "動いたコマンド"); await effect[item.name](); }
  else if (item.name === "元に戻す") eq(await dirty(), 1);
  else if (item.name === "やり直す") eq(await dirty(), 2);
  else if (item.name === "ロック") eq((await t.st()).els.map((e) => e.locked), [true]);
  else if (item.name === "画像") yes((await chooser) || (await t.st()).tool === "image", "画像を選ぶ画面が出ない");
  else if (item.name === "付箋") { const k = await page.evaluate(() => window.keys); eq(k, [["n", false, false, false]]); eq((await t.st()).tool, "stickynote"); }
  reached++;
});
console.log(`  → 届いた項目 ${reached} / 32`);

// ---- 絵に影響しない ----
await test("ペンの道具のまま、項目・中央・外側・灰色をタップしても、絵に点が描かれない", async () => {
  await reset(); await page.evaluate(() => app.workspace.activeLeaf.view.excalidrawAPI.setActiveTool({ type: "freedraw" }));
  const [x, y] = t.mid; let m = await open(); await t.tap(m.hub[0], m.hub[1]); eq(await dirty(), 0, "中央で点"); eq(await t.menu(), null, "中央で閉じない");
  await open(); await t.tap(x + 300, y + 200); eq(await dirty(), 0, "外側で点"); eq(await t.menu(), null, "外側で閉じない");
  await t.hover(x, y); await page.evaluate((ME) => app.commands.executeCommandById(ME + ":open-odd"), ME); await t.tapItem("無い命令"); eq(await dirty(), 0, "灰色で点"); await t.key("Escape");
  await open(); await t.tapItem("色と太さ"); await t.tapItem("青"); eq(await dirty(), 0, "項目"); eq((await t.st()).tool, "freedraw");
  for (const p of ["mouse", "pen"]) { await open(); await t.tap(x + 300, y + 200, { pointerType: p }); eq(await dirty(), 0, p); }
  await t.stroke([[x - 200, y - 100], [x - 150, y - 80], [x - 100, y - 100]]); eq(await dirty(), 1, "その後に普通に描けない");
});
await test("開く前に押していた場所と違っても、閉じた後の最初の線が欠けない", async () => {
  await reset(); await open(); await t.tapItem("ペン"); const [x, y] = t.mid;
  await t.stroke([[x, y], [x + 50, y + 20], [x + 100, y]]); const w = await page.evaluate(() => app.workspace.activeLeaf.view.excalidrawAPI.getSceneElements().map((e) => Math.round(e.width))); eq(w, [100]);
});
await test("線を引いている途中で開いても、線は終わり、絵の側が押しっぱなしにならない", async () => {
  await reset(); await page.evaluate(() => app.workspace.activeLeaf.view.excalidrawAPI.setActiveTool({ type: "freedraw" })); const [x, y] = t.mid;
  await t.hover(x - 200, y); await t.pen("mousePressed", x - 200, y); for (let i = 1; i < 6; i++) await t.pen("mouseMoved", x - 200 + i * 10, y + i, { buttons: 1 });
  await t.key("F9"); yes(await t.menu(), "開かない"); for (let i = 6; i < 11; i++) await t.pen("mouseMoved", x - 200 + i * 10, y + i, { buttons: 1 }); await t.pen("mouseReleased", x - 100, y + 10); await wait(200);
  yes(await t.menu(), "線の終わりでメニューまで閉じた"); await t.key("Escape");
  for (let i = 0; i < 5; i++) await t.hover(x + i * 20, y + 100); const s = await page.evaluate(() => { const a = app.workspace.activeLeaf.view.excalidrawAPI; return [a.getSceneElements().map((e) => Math.round(e.width)), a.getAppState().newElement ?? null]; }); eq(s, [[100], null]);
  // Excalidraw の線はポインターを捕まえているので板に届かない。捕まえずに窓で聞く作りの画面でも、終わりが届くこと
  await page.evaluate(() => { const d = app.workspace.activeLeaf.view.containerEl.createDiv({ cls: "zz-drag" }); d.style.cssText = "position:absolute;inset:0;z-index:50;"; window.drag = { moves: 0, up: 0 }; d.addEventListener("pointerdown", () => { window.addEventListener("pointermove", window.dm = () => drag.moves++); window.addEventListener("pointerup", window.du = () => drag.up++); }); });
  await t.hover(x, y); await t.pen("mousePressed", x, y); await t.key("F9"); for (let i = 1; i < 5; i++) await t.pen("mouseMoved", x + i * 5, y, { buttons: 1 }); await t.pen("mouseReleased", x + 20, y); await wait(150); yes(await t.menu(), "メニューまで閉じた"); await t.key("Escape");
  const d = await page.evaluate(() => { window.removeEventListener("pointermove", dm); window.removeEventListener("pointerup", du); document.querySelector(".zz-drag").remove(); return drag; }); eq([d.moves >= 4, d.up], [true, 1], "捕まえない画面 " + JSON.stringify(d));
});
await test("選択とフォーカスは、開いて閉じても元のまま", async () => {
  await reset(); await draw(); await page.evaluate(() => app.workspace.activeLeaf.view.excalidrawAPI.setActiveTool({ type: "selection" })); const [x, y] = t.mid; await t.tap(x - 150, y - 80); const sel = (await t.st()).sel; eq(sel.length, 1, "下ごしらえの選択"); const f = await focus();
  const same = async (m) => { eq(await t.menu(), null, m + " 閉じていない"); eq((await t.st()).sel, sel, m + " 選択"); eq(await focus(), f, m + " フォーカス"); };
  let m = await open(); await t.tap(x + 300, y + 200); await same("外側"); m = await open(); await t.tap(...m.hub.slice(0, 2)); await same("中央"); await open(); await t.key("F9"); await same("もう一度"); await open(); await t.key("Escape"); await same("Esc");
  await open(); await t.tapItem("図形"); await t.tapItem("ロック"); eq((await t.st()).els[0].locked, true, "選んだ物に効かない");
});
await test("ノートを書いている所でも、文字の選択とフォーカスが残り、キーの動作が効く", async () => {
  const leaf = await page.evaluate(async () => { const back = app.workspace.activeLeaf; window.backLeaf = back; const l = app.workspace.getLeaf("tab"); await l.openFile(app.vault.getFileByPath("メモ.md")); app.workspace.setActiveLeaf(l, { focus: true }); window.noteLeaf = l; const e = l.view.editor; e.focus(); e.replaceRange("追記", { line: 3, ch: 0 }); e.setSelection({ line: 2, ch: 0 }, { line: 2, ch: 3 }); return e.getSelection(); });
  eq(leaf, "本文の"); const f = await focus(); await open(); await t.tap(t.mid[0] + 320, t.mid[1]); eq(await page.evaluate(() => noteLeaf.view.editor.getSelection()), "本文の"); eq(await focus(), f);
  const text = await page.evaluate(() => noteLeaf.view.editor.getValue()); yes(text.includes("追記"), "下ごしらえ"); await open(); await t.tapItem("元に戻す"); yes(!(await page.evaluate(() => noteLeaf.view.editor.getValue())).includes("追記"), "元に戻らない");
  await page.evaluate(() => { noteLeaf.detach(); app.workspace.setActiveLeaf(backLeaf, { focus: true }); }); await wait(400);
});

// ---- 開く・閉じる ----
await test("浮かせているだけのペンの位置に開く", async () => { const [x, y] = t.mid; for (const p of [[x - 100, y - 50], [x + 120, y + 60]]) { const m = await open(p); eq(m.hub.slice(0, 2).map(Math.round), p); await t.key("F9"); } });
await test("四隅と辺でも切れない・全部の項目を押せる", async () => {
  const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
  for (const p of [[2, 2], [w - 2, 2], [2, h - 2], [w - 2, h - 2], [w - 1, h / 2], [w / 2, 1]]) { const m = await open(p), r = m.outer / 2, [x, y] = m.hub; yes(x - r >= 0 && y - r >= 0 && x + r <= w && y + r <= h, "切れた " + p); yes(m.items.every((i) => i.at[0] > 20 && i.at[1] > 20 && i.at[0] < w - 20 && i.at[1] < h - 20), "項目 " + p); await t.key("F9"); }
});
await test("下位メニューは同じ場所・中央で 1 つ戻る・もう一度中央で閉じる", async () => {
  const a = await open(); eq(a.hubName, "閉じる"); await t.tapItem("挿入"); const b = await t.menu(); eq([b.name, b.hubName, b.count], ["挿入", "戻る", 1]); eq(b.hub, a.hub); await t.tap(...b.hub.slice(0, 2)); eq((await t.menu()).name, "基本"); await t.tap(...a.hub.slice(0, 2)); eq(await t.menu(), null);
});
await test("2 回押しで閉じる・下位メニューからでも閉じる・別のメニューのコマンドなら替わる", async () => {
  await open(); await t.key("F9"); eq(await t.menu(), null); await open(); await t.tapItem("図形"); await t.key("F9"); eq(await t.menu(), null); await open(); await page.evaluate((ME) => app.commands.executeCommandById(ME + ":open-pen"), ME); const m = await t.menu(); eq([m.name, m.count], ["色と太さ", 1]);
});
await test("ボタンを押しっぱなしにしても、開いたまま", async () => {
  await t.hover(...t.mid); const n = []; for (let i = 0; i < 8; i++) { await page.keyboard.down("F9"); n.push(!!(await t.menu())); } await page.keyboard.up("F9"); eq(n, Array(8).fill(true));
});
await test("矢印と Enter で選ぶ・Backspace で戻る・最初の Enter は何もしない", async () => {
  await reset(); await open(); await t.key("Enter"); yes(await t.menu(), "何も選んでいないのに閉じた"); for (let i = 0; i < 6; i++) await t.key("ArrowRight"); eq((await t.menu()).items.findIndex((i) => i.marked), 5); await t.key("Enter"); eq((await t.menu()).name, "図形"); await t.key("Backspace"); eq((await t.menu()).name, "基本"); await t.key("ArrowLeft"); await t.key("ArrowLeft"); await t.key("ArrowLeft"); await t.key("ArrowRight"); await t.key("ArrowRight"); await t.key("ArrowRight"); await t.key("Enter"); eq(await t.menu(), null); eq((await t.st()).tool, "freedraw");
});
await test("押してから別の項目へずらして離すと、何も起きない", async () => {
  await reset(); const m = await open(), [a, b] = [m.items[0].at, m.items[4].at]; await t.hover(a[0], a[1]); await t.pen("mousePressed", a[0], a[1]); await t.pen("mouseMoved", b[0], b[1], { buttons: 1 }); await t.pen("mouseReleased", b[0], b[1]); await wait(200); eq((await t.menu())?.name, "基本"); eq((await t.st()).tool, "selection"); eq(await dirty(), 0);
});
await test("無いコマンド・無いメニュー・無い絵柄でも落ちず、灰色で出る", async () => {
  await t.hover(...t.mid); await page.evaluate((ME) => app.commands.executeCommandById(ME + ":open-odd"), ME); const m = await t.menu(); eq(m.items.map((i) => i.blocked), [true, true, false, false]); await t.tapItem("無い命令"); yes(await t.menu(), "灰色を押したら閉じた"); yes((await page.evaluate(() => document.querySelector(".notice")?.textContent ?? "")).includes("no:such"), "知らせが出ない"); await t.tapItem("使える"); eq(await page.evaluate(() => !!document.querySelector(".prompt")), true); await t.key("Escape");
});
await test("別窓でも、その窓のペンの位置に開き、その窓の絵に効く", async () => {
  await reset(); const before = t.windows(); const [p] = await Promise.all([t.ctx.waitForEvent("page"), page.evaluate(() => { window.popLeaf = app.workspace.openPopoutLeaf({ size: { width: 900, height: 700 } }); return popLeaf.openFile(app.workspace.getLeavesOfType("excalidraw")[0].view.file); })]);
  await wait(3000); await p.waitForFunction(() => document.querySelector("canvas.interactive")); const id = t.windows().find((w) => !before.includes(w)); yes(id, "別窓の番号が分からない"); await t.front(before[0]); await t.front(id);
  const at = [430, 400]; await t.hover(...at, { p }); await t.key("F9", p); const m = await t.menu(p); yes(m, "別窓に開かない"); eq(await t.menu(), null, "元の窓に出た"); eq(m.hub.slice(0, 2).map(Math.round), at); await p.screenshot({ path: "/out/別窓.png" });
  await t.tapItem("図形", p); await t.tapItem("矢印", p); eq(await page.evaluate(() => popLeaf.view.excalidrawAPI.getAppState().activeTool.type), "arrow"); eq(await t.menu(p), null);
  await t.hover(850, 650, { p }); await t.key("F9", p); const c = await t.menu(p); yes(c.hub[0] + c.outer / 2 <= 900 && c.hub[1] + c.outer / 2 <= 700, "別窓の端で切れた"); await t.key("F9", p);
  // 元の窓へ戻ると、元の窓の位置に出る
  await t.front(before[0]); await t.hover(...t.mid); await t.key("F9"); yes(await t.menu(), "元の窓に開かない"); eq(await t.menu(p), null); await t.key("F9");
  await page.evaluate(() => popLeaf.detach()); await wait(800); eq(await page.evaluate((ME) => app.plugins.plugins[ME].pointers.size, ME), 1, "閉じた窓を覚えたまま"); await page.evaluate(() => app.workspace.setActiveLeaf(app.workspace.getLeavesOfType("excalidraw")[0], { focus: true })); await wait(300);
});
await test("指（タッチ）でも選べる", async () => {
  await reset(); const m = await open(), c = await t.cdp(), at = m.items[0].at; await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1] }] }); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await wait(300); eq(await t.menu(), null); eq((await t.st()).tool, "freedraw"); eq(await dirty(), 0);
});

// ---- 閉じている間 ----
await test("閉じている間: 端のボタンの層だけ・描画の繰り返しなし", async () => {
  eq(await page.evaluate(() => [...document.querySelectorAll("[class*=pen-radial-menu]")].map((e) => [...e.classList].filter((c) => c.startsWith("pen-radial-menu")).join()).sort()), ["pen-radial-menu-edge", "pen-radial-menu-edge-layer", "pen-radial-menu-host"]);
  // 予約は 3 か所だけ: 開いたばかりのキー、長押し、絵の読み込み待ち
  const src = fs.readFileSync("/me/main.js", "utf8"); eq([/setInterval|requestAnimationFrame|ResizeObserver/.test(src), (src.match(/setTimeout/g) ?? []).length], [false, 3]);
  eq([/require\("(?!obsidian")/.test(src), /fetch\(|XMLHttpRequest|requestUrl|WebSocket|eval\(|innerHTML/.test(src)], [false, false], "通信や Node");
});

// ---- 設定画面 ----
// 1.15 では設定が別の窓に出る。前の版のように同じ窓に出ても動くように、両方から探す
let sp = page; const M = (s) => sp.locator(".modal-container, .modal").last().locator(s);
const openSettings = async () => { await page.evaluate((ME) => { app.setting.open(); app.setting.openTabById(ME); }, ME); await wait(1500); for (const p of t.ctx.pages()) if (await p.evaluate(() => !!document.querySelector(".vertical-tab-content"))) sp = p; if (sp !== page) await t.front(t.windows().at(-1)); };
await test("設定: メニューと項目の追加・編集・並べ替え・削除が保存され、コマンドになる", async () => {
  await openSettings(); await sp.screenshot({ path: "/out/設定.png" });
  const cfg = () => JSON.parse(fs.readFileSync(`${t.vault}/.obsidian/plugins/${ME}/data.json`)); const tab = sp.locator(".vertical-tab-content").last();
  await tab.getByText("メニューを追加", { exact: true }).click(); await wait(300); eq(cfg().menus.at(-1), { id: "menu", name: "新しいメニュー", items: [] });
  await tab.getByLabel("メニューの名前").last().fill("試し"); await wait(300); eq(await page.evaluate((ME) => app.commands.commands[ME + ":open-menu"].name, ME), "Pen Radial Menu: メニューを開く: 試し");
  for (const [n, key] of [["一", "9"], ["二", "Ctrl+Shift+L"]]) {
    await tab.getByText("項目を追加", { exact: true }).last().click(); await wait(200); await M("input[type=text]").first().fill(n); await M("select:not(.is-measuring)").last().selectOption("key"); await wait(150); eq(await M("button.mod-cta").isDisabled(), true, "空のキーで完了できる"); await M("input[type=text]").last().fill(key); if (n === "一") { await M("select:not(.is-measuring)").first().selectOption("red"); await wait(100); } await sp.screenshot({ path: "/out/項目の編集.png" }); await M("button.mod-cta").click(); await wait(300);
  }
  eq(cfg().menus.at(-1).items, [{ name: "一", color: "red", action: { type: "key", key: "9" } }, { name: "二", action: { type: "key", key: "Ctrl+Shift+L" } }]);
  await tab.getByLabel("上へ").last().click(); await wait(300); eq(cfg().menus.at(-1).items.map((i) => i.name), ["二", "一"]);
  // コマンド選びとアイコン選び
  await tab.getByLabel("項目を編集").last().click(); await wait(200); await M("select:not(.is-measuring)").last().selectOption("command"); await wait(150); await M("button").filter({ hasText: "選ぶ" }).last().click(); await wait(200); await sp.keyboard.type("試験/青"); await wait(300); await sp.keyboard.press("Enter"); await wait(300);
  await M("button").filter({ hasText: "選ぶ" }).first().click(); await wait(200); await sp.keyboard.type("eraser"); await wait(300); await sp.screenshot({ path: "/out/アイコン選び.png" }); await sp.keyboard.press("Enter"); await wait(300); await M("button.mod-cta").click(); await wait(300);
  const it = cfg().menus.at(-1).items.at(-1); eq([it.name, it.action], ["一", { type: "command", id: EX + ":試験/青" }]); yes(/eraser/.test(it.icon), it.icon);
  await tab.getByLabel("項目を削除").last().click(); await wait(300); eq(cfg().menus.at(-1).items.length, 1);
  await tab.getByLabel("メニューを削除").last().click(); await wait(200); await M("button.mod-warning").click(); await wait(300); eq(cfg().menus.map((m) => m.id), ["basic", "pen", "insert", "shapes", "odd"]); eq(await page.evaluate((ME) => ME + ":open-menu" in app.commands.commands, ME), false);
});
await test("設定: 書き出した物を読み込むと同じ・足すと id が分かれる・違うファイルは断る", async () => {
  if (sp === page || sp.isClosed()) await openSettings(); const tab = sp.locator(".vertical-tab-content").last(), now = () => page.evaluate((ME) => app.plugins.plugins[ME].config, ME); const before = await now();
  await tab.getByText("書き出す", { exact: true }).click(); await wait(200); const json = await M("textarea").inputValue(); await sp.keyboard.press("Escape"); await wait(200); eq(JSON.parse(json), before);
  const load = async (s, button) => { await tab.getByText("読み込む", { exact: true }).click(); await wait(200); await M("textarea").fill(s); await M("button").filter({ hasText: button }).click(); await wait(300); };
  await load("{}", "入れ替える"); eq(await now(), before, "違うファイルで消えた"); await sp.keyboard.press("Escape"); await wait(200);
  await load(json, "足す"); eq((await now()).menus.map((m) => m.id), [...before.menus.map((m) => m.id), ...before.menus.map((m) => m.id + "-2")]); await load(json, "入れ替える"); eq(await now(), before);
  await page.evaluate(() => app.setting.close()); await wait(300);
});
await test("開いたままプラグインを止めても、部品もコマンドも残らない・入れ直すと戻る", async () => {
  await open(); await page.evaluate((ME) => app.plugins.disablePlugin(ME), ME); await wait(200); eq(await t.menu(), null); eq(await page.evaluate((ME) => Object.keys(app.commands.commands).filter((c) => c.startsWith(ME)).length, ME), 0); await t.key("ArrowRight"); await page.evaluate((ME) => app.plugins.enablePlugin(ME), ME); await wait(300); await open();
});
await test("スマホの表示（Obsidian の模擬）でも開いて選べる", async () => {
  await page.evaluate(() => app.emulateMobile(true)); await wait(3000); await page.waitForFunction(() => window.app?.workspace?.layoutReady); await wait(2000); await page.setViewportSize({ width: 390, height: 780 }); await wait(600); await t.hover(385, 600); await page.evaluate((ME) => app.commands.executeCommandById(ME + ":open-basic"), ME); await wait(200);
  const m = await t.menu(); yes(m, "開かない"); yes(m.hub[0] - m.outer / 2 >= 0 && m.hub[0] + m.outer / 2 <= 390, "はみ出した"); await page.screenshot({ path: "/out/スマホ.png" }); await t.tapItem("図形"); eq((await t.menu()).name, "図形"); await t.key("Escape"); eq(await t.menu(), null);
  // キーボードが無くても開ける入口: ノートを見ているときの、下の帯のメニューの中（リボン）
  await page.evaluate(() => { const i = app.workspace.leftRibbon.items.find((i) => i.title === "メニューを開く"); if (!i) throw new Error("リボンに無い"); i.callback(new MouseEvent("click")); }); await wait(300); eq((await t.menu())?.name, "基本"); await t.key("Escape"); await page.evaluate(() => app.emulateMobile(false)); await wait(1500);
});
const crash = await t.close(); if (crash) { ng++; console.log("× " + crash); } else console.log("○ 最後まで落ちず、正しく閉じた");
console.log(`結果: 成功 ${ok} / 失敗 ${ng}`); process.exit(ng ? 1 : 0);
