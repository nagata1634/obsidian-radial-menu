// 試験の道具: 期待と違えば落ちる・画面の失敗の記録も見る・線の作り方
import { wait } from "./app.mjs";
export const yes = (v, m) => { if (!v) throw new Error(m); };
export const eq = (a, b, m = "") => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} 期待 ${JSON.stringify(b)} / 実際 ${JSON.stringify(a)}`.slice(0, 400)); };
export const near = (a, b, g, m = "") => { if (Math.abs(a - b) > g) throw new Error(`${m} 期待 ${b}±${g} / 実際 ${a}`); };
export const runner = (t) => {
  const r = { ok: 0, ng: 0, bad: [] };
  r.test = async (name, f) => {
    if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
    t.errors.length = 0;
    try { await f(); const e = t.errors.filter((x) => !/ERR_INTERNET|ERR_NAME|Failed to load resource|fetch|ERR_PROXY/i.test(x)); eq(e, [], "画面の失敗の記録"); r.ok++; console.log("○ " + name); }
    catch (e) { r.ng++; r.bad.push(name); console.log("× " + name + " — " + String(e.message).split("\n")[0]); await t.page.screenshot({ path: `/out/失敗-${r.ng}.png` }).catch(() => {}); }
  };
  return r;
};
/** (x, y) から w 進みながら、高さ h で n 往復 */
export const rub = (x, y, w, h, n = 5) => Array.from({ length: n * 2 * 5 + 1 }, (_, i) => { const u = i / (n * 10), v = (i / 5) % 2, k = v < 1 ? v : 2 - v; return [Math.round(x + u * w), Math.round(y + k * h)]; });
export const line = (a, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
export const path = (...v) => v.flatMap((p, i) => (i ? line(v[i - 1], p).slice(1) : [p]));
export const el = (p) => ({ id: Math.random().toString(36).slice(2, 12), type: "rectangle", x: 0, y: 0, width: 10, height: 10, angle: 0, strokeColor: "#000000", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...p });
export const ink = (pts, p = {}) => { const [x, y] = pts[0], q = pts.map((a) => [a[0] - x, a[1] - y]), xs = q.map((a) => a[0]), ys = q.map((a) => a[1]); return el({ type: "freedraw", x, y, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), points: q, pressures: q.map(() => 0.4), simulatePressure: false, strokeOptions: { variability: "constant", streamline: 0.2 }, ...p }); };
export const loop = (X, Y, w, h) => Array.from({ length: 28 }, (_, i) => [X + w / 2 + (w / 2) * Math.cos((i / 27) * 6.2), Y + h / 2 + (h / 2) * Math.sin((i / 27) * 6.2)]);
export const V = (X, Y, s = 30) => path([X, Y], [X + s / 3, Y + s], [X + s / 1.5, Y]);
export const strip = (e) => { const rnd = (v) => (Array.isArray(v) ? v.map(rnd) : typeof v === "number" ? Math.round(v * 100) / 100 : v); return [e.id, e.x, e.y, e.width, e.height, e.fontSize, (e.points ?? []).at(-1)].map(rnd); };
export const abs = (e) => e.points.map((p) => [Math.round(p[0] + e.x), Math.round(p[1] + e.y)]);
const SHELF = "excalidraw-pen-shelf";
export const FOUR = [["#000000", 1, 100], ["#0066FF", 1, 100], ["#FF0000", 1, 100], ["#FFFF00", 12, 40]].map(([color, width, opacity]) => ({ color, width, opacity }));

/** 絵を開いた後に使う道具。棚の拡張が入っていれば棚を押し、無ければ Excalidraw に直接頼む。同じ試験を、単独でも全部入りでも流せる */
export const tools = (t, r) => {
  const { page } = t, h = { t, page, test: r.test, has: (id) => t.names.includes(id) }; [h.x, h.y] = t.mid; const { x, y } = h; void x; void y;
  const api = (h.api = (f, a) => page.evaluate(`((api, arg) => { ${f} })(app.workspace.activeLeaf.view.excalidrawAPI, ${JSON.stringify(a ?? null)})`));
  h.put = async (els) => { await api("api.updateScene({ elements: arg, captureUpdate: 'IMMEDIATELY' })", els.map((e, i) => ({ ...e, updated: 1, index: "a" + i }))); await wait(120); }; // 画面の外から入れた古い物（同期と同じ扱い）
  /** 棚を通さずに、この色と太さのペンを持つ */
  h.rawPen = async ({ color, width, opacity }) => { const sheer = opacity < 100; await api("api.setActiveTool({ type: 'freedraw', locked: true }); api.updateScene({ appState: arg })", { currentItemStrokeColor: color, currentItemBackgroundColor: sheer ? color : "transparent", currentItemFillStyle: sheer ? "solid" : "hachure", currentItemStrokeWidth: width, currentItemOpacity: opacity, currentStrokeOptions: { highlighter: sheer, constantPressure: sheer, hasOutline: false, outlineWidth: 1, options: { thinning: sheer ? 1 : 0.6, smoothing: 0.5, streamline: 0.5, easing: sheer ? "linear" : "easeOutSine", start: { cap: true, taper: 0, easing: "linear" }, end: { cap: true, taper: 0, easing: "linear" } } }, resetCustomPen: null }); await wait(200); };
  h.pen = async (i = 0) => { if (!h.has(SHELF)) return h.rawPen(FOUR[i]); await page.locator(".hk-pen").nth(i).click(); await wait(220); if (await page.locator(".hk-pop").count()) await page.locator(".hk-close").click(); };
  h.clear = async () => { await api("api.updateScene({ elements: [], appState: { openSidebar: null, selectedElementIds: {}, selectedGroupIds: {}, scrollX: 0, scrollY: 0, zoom: { value: 1 }, penMode: true }, captureUpdate: 'NEVER' }); api.history.clear()"); await h.pen(0); await wait(60); };
  /** 絵の中の場所 → 画面、画面 → 絵の中 */
  const s5 = () => api("const s = api.getAppState(); return [s.scrollX, s.scrollY, s.zoom.value, s.offsetLeft, s.offsetTop]");
  h.scr = async (p) => { const s = await s5(); return [(p[0] + s[0]) * s[2] + s[3], (p[1] + s[1]) * s[2] + s[4]]; }; h.at = async (X, Y) => { const s = await s5(); return [(X - s[3]) / s[2] - s[0], (Y - s[4]) / s[2] - s[1]]; };
  h.els = async () => (await t.st()).els; h.types = async () => (await h.els()).map((e) => e.type).join(); h.ids = async () => (await h.els()).map((e) => e.id).sort();
  for (const n of ["undo", "redo"]) h[n] = async () => { if (h.has(SHELF)) await page.locator(".hk-" + n).click(); else await api(`api.history.${n}()`); await wait(200); };
  /** 分けた拡張のどれかのコマンド。棚の無いときの消しゴムと投げ縄は、Excalidraw の道具で代わりをする */
  h.cmd = async (id) => {
    const full = t.names.map((n) => `${n}:${id}`), found = await page.evaluate((full) => { const c = full.find((f) => f in app.commands.commands); if (c) app.commands.executeCommandById(c); return !!c; }, full);
    if (!found && id === "lasso") await api("api.setActiveTool({ type: 'lasso' })"); else if (!found && id === "toggle-eraser") { if ((await t.st()).tool === "eraser") await h.pen(0); else await api("api.setActiveTool({ type: 'eraser' })"); } else if (!found) throw new Error("コマンドが無い " + id); await wait(250);
  };
  /** その項目を持つ拡張の設定を替える */
  h.opt = async (k, v) => { const n = await page.evaluate(([names, k, v]) => { let n = 0; for (const id of names) { const p = app.plugins.plugins[id], c = p?.config && (k in p.config ? p.config : p.config.drawing && k in p.config.drawing ? p.config.drawing : null); if (c) { c[k] = v; p.refresh(); n++; } } return n; }, [t.names, k, v]); if (!n) throw new Error("設定が無い " + k); };
  /** 指で書く端末にする（ペンを使ったことがない） */
  h.finger = () => page.evaluate((id) => { const p = app.plugins.plugins[id]; if (p) p.device.pen = false; app.workspace.activeLeaf.view.excalidrawAPI.updateScene({ appState: { penMode: false } }); }, SHELF);
  h.each = async (name, f) => { for (const [n, o] of [["ペン", { pointerType: "pen" }], ["指", { pointerType: "touch" }]]) await h.test(`${name}（${n}）`, async () => { await h.clear(); if (n === "指") { await h.finger(); await wait(80); } await f(o); }); };
  h.shelf = h.has(SHELF);
  return h;
};
export { wait };
