// 通しの試験: 本物の Obsidian＋Excalidraw に、この拡張だけを入れて確かめる
import fs from "node:fs"; import { start, wait } from "./app.mjs"; import { cases } from "./cases.mjs"; import { endings } from "./endings.mjs"; import { runner, tools } from "./kit.mjs";
const t = await start({ plugins: [{ dir: "/me", data: JSON.parse(fs.readFileSync("/fixtures/menus.json", "utf8")) }], excalidraw: { defaultPenMode: "always" }, size: [1700, 900] }), r = runner(t);
t.ctx.setDefaultTimeout(6000); await t.drawing(); await wait(500); const h = tools(t, r);
await cases(h); await endings(h);
const crash = await t.close(); if (crash) { console.log("× " + crash); r.ng++; }
console.log(`成功 ${r.ok} 失敗 ${r.ng}`); process.exit(r.ng ? 1 : 0);
