// 閉じ方と落ち方の切り分け。画面（Xvfb）を先に消したときと、正しく閉じたときを、プラグインあり・なしで比べる
import { spawn, execSync } from "node:child_process"; import { start, wait } from "./app.mjs";
for (const plugin of [false, true]) for (const how of ["画面を先に消す", "正しく閉じる"]) {
  const t = await start({ plugin }); await t.drawing(); const ok = t.alive();
  if (how === "画面を先に消す") { execSync("pkill -x Xvfb"); await wait(1500); }
  console.log(`プラグイン${plugin ? "あり" : "なし"}・${how}: 閉じる前は${ok ? "無事" : "落ちていた"} → ${(await t.close()) ?? "落ちずに終了（終了コード 0）"}`);
}
process.exit(0);
