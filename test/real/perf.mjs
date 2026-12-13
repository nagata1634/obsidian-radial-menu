// 軽さの計測。プラグインなし・ありを交互に起動し、同じ操作の時間を比べる
import fs from "node:fs"; import { start, wait, ME } from "./app.mjs";
const config = JSON.parse(fs.readFileSync("/presets/excalidraw-ja.json", "utf8")), N = Number(process.env.ROUNDS ?? 3);
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }, r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 10000) / 10000;
const out = { なし: [], あり: [], 仕事なし: [], 仕事あり: [], 開く: [], onload: [], 閉じている間: [] };
for (let round = 0; round < N; round++) for (const plugin of round % 2 ? [true, false] : [false, true]) {
  const t = await start({ plugin, config }); const { page } = t;
  // 大きめの絵: 手書きの線 3,000 本（1 本 40 点）
  await t.drawing(); await page.evaluate(() => { const a = app.workspace.activeLeaf.view.excalidrawAPI, els = []; for (let i = 0; i < 3000; i++) { const pts = []; for (let k = 0; k < 40; k++) pts.push([k * 3, Math.sin(k / 3 + i) * 12]); els.push({ id: "e" + i, type: "freedraw", x: (i % 60) * 130 - 3900, y: Math.floor(i / 60) * 40 - 1000, width: 117, height: 24, angle: 0, strokeColor: "#000", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: i, version: 1, versionNonce: i, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, points: pts, pressures: [], simulatePressure: true }); } a.updateScene({ elements: els }); a.setActiveTool({ type: "freedraw" }); }); await wait(3000);
  // pointermove 1 回の処理時間: 一番外で受けてから、泡が戻りきるまで（Excalidraw の処理を含む）
  const run = async () => { await page.evaluate(() => { window.T = []; let s = 0; window.on1 = () => (s = performance.now()); window.on2 = () => window.T.push(performance.now() - s); const w = window.realAdd ?? window.addEventListener; w.call(window, "pointermove", on1, true); w.call(window, "pointermove", on2); });
    const [x, y] = t.mid; await t.hover(x - 300, y); await t.pen("mousePressed", x - 300, y); for (let i = 0; i < 300; i++) await t.pen("mouseMoved", x - 300 + i * 2, y + Math.sin(i / 10) * 60, { buttons: 1 }); await t.pen("mouseReleased", x + 300, y);
    return page.evaluate(() => { window.removeEventListener("pointermove", on1, true); window.removeEventListener("pointermove", on2); return window.T; }); };
  // Excalidraw は線の計算を次の描画までまとめるので、受け口の時間だけでは足りない。画面のスレッドが働いた合計（TaskDuration・ScriptDuration）も見る
  const c = await t.cdp(); await c.send("Performance.enable"); const work = async () => { const m = Object.fromEntries((await c.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value])); return [m.TaskDuration * 1000, m.ScriptDuration * 1000]; };
  await run(); for (let i = 0; i < 4; i++) { await wait(1500); const a = await work(); out[plugin ? "あり" : "なし"].push(...(await run())); await wait(300); const b = await work(); out[plugin ? "仕事あり" : "仕事なし"].push([(b[0] - a[0]) / 300, (b[1] - a[1]) / 300]); }
  if (plugin) {
    // 受け口そのものの時間: 合成の pointermove を 10 万回（ほかの受け手のいない所で、受け口だけを呼ぶ）
    out.閉じている間.push(await page.evaluate((ME) => { const p = app.plugins.plugins[ME]; let f; const fake = { innerWidth: 1, innerHeight: 1 }, keep = p.registerDomEvent; p.registerDomEvent = (w, type, cb) => { if (type === "pointermove") f = cb; }; p.follow(fake); p.registerDomEvent = keep; p.pointers.delete(fake); const e = new PointerEvent("pointermove", { clientX: 5, clientY: 6 }); for (let i = 0; i < 1e5; i++) f(e); const s = performance.now(); for (let i = 0; i < 1e6; i++) f(e); return (performance.now() - s) / 1e6; }, ME));
    // 開く命令 → 画面に出る（次の描画が終わる）まで。命令の中の時間も分けて測る
    await t.hover(...t.mid); for (const id of ["open-basic", "open-pen"]) for (let i = 0; i < 25; i++) out.開く.push(await page.evaluate(({ id, ME }) => new Promise((done) => { requestAnimationFrame(() => setTimeout(() => { const s = performance.now(); app.commands.executeCommandById(`${ME}:${id}`); const js = performance.now() - s; document.querySelector(".pen-radial-menu-disc").getBoundingClientRect(); const lay = performance.now() - s; requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => { const shown = performance.now() - s; app.commands.executeCommandById(`${ME}:${id}`); done([js, lay, shown]); }; ch.port2.postMessage(0); }); }, 5)); }), { id, ME }));
    // onload: 読み込みから登録まで。止めて入れ直し、ファイルの読み取り（loadData）の時間も分ける
    for (let i = 0; i < 20; i++) out.onload.push(await page.evaluate(async (ME) => { const C = app.plugins.plugins[ME].constructor, m = app.plugins.manifests[ME], p = new C(app, m), load = p.loadData.bind(p); let io = 0; p.loadData = async () => { const s = performance.now(), v = await load(); io = performance.now() - s; return v; }; await app.plugins.disablePlugin(ME); const s = performance.now(); await p.onload(); const all = performance.now() - s; p.unload(); p._children?.forEach?.((c) => c.unload?.()); for (const e of p._events ?? []) e(); await app.plugins.enablePlugin(ME); return [all, io]; }, ME));
  }
  const crash = await t.close(); if (crash) { console.log("× " + crash); process.exit(1); }
}
const col = (i, a) => a.map((x) => x[i]), line = (n, a) => console.log(n.padEnd(34, "　"), "中央", r4(q(a, 0.5)), "ms  95%", r4(q(a, 0.95)), "ms  最大", r2(Math.max(...a)), "ms  回数", a.length);
line("線を引く pointermove 1 回・なし", out.なし); line("線を引く pointermove 1 回・あり", out.あり);
line("同・画面のスレッドの仕事の合計・なし", col(0, out.仕事なし)); line("同・画面のスレッドの仕事の合計・あり", col(0, out.仕事あり)); line("同・うち JS・なし", col(1, out.仕事なし)); line("同・うち JS・あり", col(1, out.仕事あり));
console.log("受け口だけ 1 回", out.閉じている間.map((x) => r2(x * 1e6) + " ナノ秒").join(" / ")); console.log("16.7ms を超えて表示された回数", out.開く.filter((x) => x[2] > 16.7).length, "/", out.開く.length); line("開く: 命令の中（部品を作る）", col(0, out.開く)); line("開く: 並べ終わるまで", col(1, out.開く)); line("開く: 描き終わるまで", col(2, out.開く));
line("onload 全体", col(0, out.onload)); line("onload のうちファイルを読む時間", col(1, out.onload)); line("onload のうち自分の処理", out.onload.map(([a, b]) => a - b));
process.exit(0);
