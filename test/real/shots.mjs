// 明・暗の画面写真（試験用の Vault だけ。本人のノートは写らない）と、英語の表示・壊れた設定・最初の中身の確認
import fs from "node:fs"; import { start, wait, ME } from "./app.mjs";
const config = JSON.parse(fs.readFileSync("/presets/excalidraw-ja.json", "utf8")); let ng = 0;
const check = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); ng += !ok; console.log((ok ? "○ " : "× ") + n + (ok ? "" : ` 期待 ${JSON.stringify(b)} / 実際 ${JSON.stringify(a)}`)); };
const end = async (t) => { const c = await t.close(); if (c) { ng++; console.log("× " + c); } };
for (const [name, theme] of [["light", "moonstone"], ["dark", "obsidian"]]) {
  const t = await start({ config, theme, size: [1200, 800] }); const { page } = t; await t.drawing(); const [x, y] = t.mid;
  if (theme === "obsidian") await page.evaluate(() => app.workspace.activeLeaf.view.excalidrawAPI.updateScene({ appState: { theme: "dark" } }));
  await page.waitForFunction(() => app.commands.commands["obsidian-excalidraw-plugin:ペン切替・黒"] && app.commands.commands["obsidian-excalidraw-plugin:挿入テンプレート/Cluster枠"]);
  await page.evaluate(() => app.workspace.activeLeaf.view.excalidrawAPI.setActiveTool({ type: "freedraw" })); await wait(200);
  await t.stroke(Array.from({ length: 60 }, (_, i) => [x - 330 + i * 11, y - 120 + Math.sin(i / 4) * 40])); await t.stroke(Array.from({ length: 60 }, (_, i) => [x - 330 + i * 11, y + 130 + Math.cos(i / 5) * 40]));
  const clip = { x: x - 260, y: y - 190, width: 520, height: 380 };
  await t.hover(x, y); await t.key("F9"); const m = await t.menu(); await t.hover(...m.items[3].at); await page.screenshot({ path: `/out/basic-${name}.png`, clip });
  for (const [f, item] of [["pen", "色と太さ"], ["insert", "挿入"], ["shapes", "図形"]]) { if ((await t.menu()).name !== "基本") await t.tap(x, y); await t.tapItem(item); await t.hover(x + 250, y + 180); await page.screenshot({ path: `/out/${f}-${name}.png`, clip }); }
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".pen-radial-menu-disc"), "::before").backgroundColor); check(`${name}: テーマの色`, bg, name === "light" ? "rgb(255, 255, 255)" : await page.evaluate(() => { const e = document.body.createDiv(); e.style.color = "var(--background-primary)"; const c = getComputedStyle(e).color; e.remove(); return c; }));
  check(`${name}: 文字が枠からはみ出さない`, await page.evaluate(() => [...document.querySelectorAll(".pen-radial-menu-name")].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), []);
  await end(t);
}
{ // 設定が無いとき: 最初の中身が入り、英語で出て、ファイルは作らない
  const t = await start({ lang: "en" }); await t.hover(700, 450); await t.key("F9"); const m = await t.menu(); check("最初の中身（英語）", [m?.name, m?.items.length, m?.items[0].name], ["Main", 8, "Commands"]); await t.page.screenshot({ path: "/out/英語.png" });
  check("読んだだけでは設定ファイルを作らない", fs.existsSync(`${t.vault}/.obsidian/plugins/${ME}/data.json`), false); await t.tapItem("Commands"); check("コマンドパレットが開く", await t.page.evaluate(() => !!document.querySelector(".prompt")), true); await t.key("Escape");
  check("最初の中身のコマンドが全部ある", await t.page.evaluate((ME) => app.plugins.plugins[ME].config.menus[0].items.filter((i) => i.action.type === "command" && !app.commands.commands[i.action.id]).map((i) => i.action.id), ME), []); await end(t);
}
for (const [name, text] of [["JSON として読めない", "{こわれた"], ["中身が違う", '{"menus":5}'], ["一部だけ壊れている", JSON.stringify({ ...config, menus: [null, ...config.menus] })]]) {
  const t = await start({ config: text }); const s = await t.page.evaluate((ME) => { const p = app.plugins.plugins[ME]; return p && [p.config.menus.map((m) => m.id), p.skipped]; }, ME);
  check(`壊れた設定（${name}）でも動く`, s, name === "一部だけ壊れている" ? [["basic", "pen", "insert", "shapes"], 1] : [["main"], 1]); check("  壊れたファイルを勝手に書き換えない", fs.readFileSync(`${t.vault}/.obsidian/plugins/${ME}/data.json`, "utf8"), text); await t.hover(700, 450); await t.key("F9"); check("  開く", !!(await t.menu()), true); await end(t);
}
console.log("失敗", ng); process.exit(ng ? 1 : 0);
