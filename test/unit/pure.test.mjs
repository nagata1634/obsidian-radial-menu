// 計算と設定の読み込みの試験。画面も Obsidian も要らない。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import esbuild from "esbuild";

const load = async (f) => {
  const r = await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64"));
};
const L = await load("src/layout.ts"), C = await load("src/config.ts");
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, `${m ?? ""} ${a} != ${b}`);

test("並び: 真上から時計回り", () => {
  const at = (i) => L.itemOffset(i, 8, 100);
  near(at(0)[0], 0); near(at(0)[1], -100); near(at(2)[0], 100); near(at(2)[1], 0); near(at(4)[1], 100); near(at(6)[0], -100);
});
test("当たり: 描いた場所を押すと、その項目になる（1〜16 個）", () => {
  for (let n = 1; n <= 16; n++) {
    const l = L.layout(n, 72, 1000, 1000, 2000, 2000);
    for (let i = 0; i < n; i++) assert.equal(L.hit(...L.itemOffset(i, n, l.ring), n, l), i, `${n} 個の ${i}`);
    assert.equal(L.hit(0, 0, n, l), L.HUB); assert.equal(L.hit(l.outer + 1, 0, n, l), L.OUTSIDE);
  }
});
test("当たり: 項目の丸の端を押しても、その項目になる", () => {
  const l = L.layout(8, 72, 1000, 1000, 2000, 2000);
  for (let i = 0; i < 8; i++) for (let a = 0; a < 12; a++) {
    const [x, y] = L.itemOffset(i, 8, l.ring), r = l.item / 2 - 1;
    assert.equal(L.hit(x + Math.cos(a / 12 * 6.283) * r, y + Math.sin(a / 12 * 6.283) * r, 8, l), i);
  }
});
test("隣の項目と重ならない・中央とも重ならない", () => {
  for (let n = 2; n <= 16; n++) {
    const l = L.layout(n, 72, 1000, 1000, 2000, 2000), [a, b] = [L.itemOffset(0, n, l.ring), L.itemOffset(1, n, l.ring)];
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= l.item, `${n} 個`); assert.ok(l.ring - l.item / 2 >= l.hub);
  }
});
test("端の寄せ: 四隅でも全部が窓の中・余裕があれば動かさない", () => {
  for (const [x, y] of [[0, 0], [1400, 0], [0, 900], [1400, 900], [-50, 2000]]) {
    const l = L.layout(8, 72, x, y, 1400, 900);
    assert.ok(l.x - l.outer >= 0 && l.y - l.outer >= 0 && l.x + l.outer <= 1400 && l.y + l.outer <= 900, `${x},${y}`);
  }
  const l = L.layout(8, 72, 700, 450, 1400, 900); assert.deepEqual([l.x, l.y], [700, 450]);
});
test("狭い窓では縮んで収まる", () => {
  for (const [w, h] of [[360, 640], [200, 900], [320, 180]]) {
    const l = L.layout(12, 96, 5, 5, w, h);
    assert.ok(l.outer * 2 <= Math.min(w, h) && l.x + l.outer <= w && l.y + l.outer <= h && l.x - l.outer >= 0, `${w}x${h}`);
  }
  assert.equal(L.layout(8, 72, 0, 0, 360, 640).item, 72, "スマホの幅でも 8 個なら縮まない");
});
test("設定: 正しいものはそのまま・書き出して読み直しても同じ", () => {
  const raw = JSON.parse(fs.readFileSync("test/fixtures/menus.json", "utf8")), r = C.readConfig(raw);
  const { drawing, ...rest } = r.config; assert.equal(r.skipped, 0); assert.deepEqual(rest, raw); assert.deepEqual(drawing, C.readDrawing(null), "Excalidraw の節が無ければ初期値");
  assert.deepEqual(C.readConfig(JSON.parse(JSON.stringify(r.config))).config, r.config); assert.equal(C.hasDrawing(raw), false); assert.equal(C.hasDrawing(r.config), true);
});
test("Excalidraw の設定: 壊れた値だけ初期値に戻る・分ける前の拡張から受け取る", () => {
  const d = C.readDrawing({ hold: "x", holdTime: 1, buttonEdge: "top", buttonAt: 90, menu: 5 }), z = C.readDrawing(null); assert.deepEqual([d.hold, d.holdTime >= 200, d.buttonEdge, d.buttonAt, d.menu], [z.hold, true, z.buttonEdge, 90, z.menu]);
  const kit = JSON.parse(fs.readFileSync("test/unit/kit-settings.json", "utf8")), k = C.drawingFromKit(kit);
  assert.deepEqual([k.menu, k.hold, k.holdTime, k.holdMove, k.button, k.buttonEdge, k.buttonAt], ["pen", false, 450, 6, false, "right", 60]);
});
test("試験用のメニュー: 32 項目・下位メニューの行き先がある", () => {
  const { menus } = JSON.parse(fs.readFileSync("test/fixtures/menus.json", "utf8")); const items = menus.flatMap((m) => m.items);
  assert.equal(items.length, 32); assert.ok(menus.every((m) => m.items.length === 8));
  for (const i of items) if (i.action.type === "menu") assert.ok(menus.some((m) => m.id === i.action.id));
});
test("壊れた設定: 壊れた所だけ外す・落ちない", () => {
  for (const bad of [null, undefined, 1, "x", [], {}, { menus: 3 }]) assert.equal(C.readConfig(bad), null);
  const ok = { name: "a", action: { type: "command", id: "x:y" } };
  const r = C.readConfig({ size: "大", menus: [null, 5, { id: "だめ" }, { id: "m", items: [ok, null, {}, { name: "b" }, { action: { type: "exec", id: "rm" } }, { action: { type: "key", key: "Ctrl+" } }, { ...ok, color: "url(x)", icon: 3 }] }, { id: "m", items: [ok] }, { id: "n", items: "x" }] });
  assert.deepEqual(r.config.menus.map((m) => [m.id, m.name, m.items.length]), [["m", "m", 2], ["n", "n", 0]]);
  assert.equal(r.config.size, 72); assert.equal(r.skipped, 4 + 5); assert.deepEqual(r.config.menus[0].items[1], ok);
  assert.equal(C.readConfig({ size: 9999, menus: [] }).config.size, 96); assert.equal(C.readConfig({ size: NaN, menus: [] }).config.size, 72);
});
test("足して読み込む: 同じ id は付け替え、下位メニューの行き先も追う", () => {
  const sub = (id) => ({ id, name: id, items: [] }), go = (id) => ({ name: "", action: { type: "menu", id } });
  const r = C.mergeMenus([{ ...sub("a"), items: [go("b")] }, sub("b")], [{ ...sub("a"), items: [go("b")] }, sub("b")]);
  assert.deepEqual(r.map((m) => m.id), ["a", "b", "a-2", "b-2"]); assert.equal(r[0].items[0].action.id, "b"); assert.equal(r[2].items[0].action.id, "b-2");
});
test("新しい id: 日本語の名前でも作れて重ならない", () => {
  assert.equal(C.newId("My Menu!", []), "my-menu"); assert.equal(C.newId("基本", [{ id: "menu" }]), "menu-2");
});
test("キーの読み取り", () => {
  const k = (s, mac) => { const p = C.parseKey(s, mac); return p && [p.key, p.code, +p.ctrlKey, +p.altKey, +p.shiftKey, +p.metaKey]; };
  assert.deepEqual(k("9"), ["9", "Digit9", 0, 0, 0, 0]); assert.deepEqual(k("n"), ["n", "KeyN", 0, 0, 0, 0]);
  assert.deepEqual(k("Ctrl+Shift+L"), ["L", "KeyL", 1, 0, 1, 0]); assert.deepEqual(k("ctrl + z"), ["z", "KeyZ", 1, 0, 0, 0]);
  assert.deepEqual(k("Mod+Z"), ["z", "KeyZ", 1, 0, 0, 0]); assert.deepEqual(k("Mod+Z", true), ["z", "KeyZ", 0, 0, 0, 1]);
  assert.deepEqual(k("F12"), ["F12", "F12", 0, 0, 0, 0]); assert.deepEqual(k("Alt+Up"), ["ArrowUp", "ArrowUp", 0, 1, 0, 0]);
  assert.deepEqual(k("+"), ["+", "", 0, 0, 0, 0]); assert.deepEqual(k("Ctrl++"), ["+", "", 1, 0, 0, 0]); assert.equal(C.parseKey("F5").keyCode, 116);
  for (const bad of ["", "Ctrl", "Ctrl+", "a+b", "Hyper+x", "F25", "abc"]) assert.equal(k(bad), null, bad);
});
test("札の上の文字の色", () => {
  assert.equal(C.inkOn("#000000"), "light"); assert.equal(C.inkOn("#ffff00"), "dark"); assert.equal(C.inkOn("yellow"), "dark"); assert.equal(C.inkOn("blue"), "light");
});
