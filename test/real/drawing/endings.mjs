// 終わりの試験: 保存・設定の画面・入れ直し・片付け・ふだんの静かさ。どの拡張でも同じ
import fs from "node:fs"; import { wait } from "./app.mjs"; import { eq, line, V, yes } from "./kit.mjs";
/** 拡張が画面に足す物 */
const PARTS = "[class*='hk-'], .excalidraw-pen-shelf, .excalidraw-stroke-straightener, .excalidraw-cards-and-covers, .pen-radial-menu-edge-layer, .pen-radial-menu";
export const endings = async (h) => {
  const { t, page, test, x, y, clear } = h, parts = () => page.evaluate((q) => [document.querySelectorAll(q).length, !!window.excalidrawPenTools], PARTS), set = (on) => page.evaluate(async ([ids, on]) => { for (const id of ids) await app.plugins[on ? "enablePlugin" : "disablePlugin"](id); }, [t.names, on]);
  await test("ファイルに保存され、読み直しても同じ", async () => { await clear(); await t.stroke(line([x, y], [x + 100, y + 3])); await t.stroke(V(x, y + 60)); const saved = await page.evaluate(async () => { const v = app.workspace.activeLeaf.view; await v.save(false, true); const s = await ExcalidrawAutomate.getSceneFromFile(v.file); return s.elements.filter((e) => !e.isDeleted).map((e) => e.type); }); eq(saved, ["freedraw", "freedraw"]); });
  for (const id of t.names) await test(`設定の画面が日本語で開き、切り替えがファイルに残る: ${id}`, async () => {
    const file = `${t.vault}/.obsidian/plugins/${id}/data.json`, read = () => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""); await page.evaluate((id) => { app.setting.open(); app.setting.openTabById(id); }, id); await wait(700);
    const flip = () => page.evaluate(() => app.setting.activeTab.containerEl.querySelector(".checkbox-container").click()), text = await page.evaluate(() => app.setting.activeTab.containerEl.innerText); yes(/[ぁ-ん]/.test(text), "日本語"); for (const p of t.ctx.pages()) if (await p.locator(".vertical-tab-content-container").count()) await p.screenshot({ path: `/out/設定-${id}.png` });
    await flip(); await wait(600); const a = read(); await flip(); await wait(600); yes(a && a !== read(), "ファイルに残る"); await page.evaluate(() => app.setting.close()); await wait(300);
  });
  await test("絵を開いたまま切ると全部消え、入れ直すと同じ数だけ戻る", async () => { await clear(); await wait(300); const before = await parts(); await set(false); await wait(300); eq(await parts(), [0, false]); await t.stroke(V(x, y)); await set(true); await wait(900); eq((await parts())[1], before[1]); yes((await parts())[0] > 0 === before[0] > 0, "戻る " + JSON.stringify([before, await parts()])); eq(await page.evaluate(() => Math.max(0, ...[".excalidraw-pen-shelf", ".excalidraw-stroke-straightener", ".excalidraw-cards-and-covers", ".pen-radial-menu-edge-layer"].map((q) => document.querySelectorAll(q).length))) <= 1, true, "二重にならない"); });
  await test("描画を閉じると、部品も窓の入口も残らない", async () => { await page.evaluate(async () => { await app.workspace.getLeaf("tab").openFile(app.vault.getAbstractFileByPath("メモ.md")); for (const l of app.workspace.getLeavesOfType("excalidraw")) l.detach(); }); await wait(400); eq(await parts(), [0, false]); });
};
