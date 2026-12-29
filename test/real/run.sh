#!/bin/bash
# 本物の Obsidian＋Excalidraw での試験。ホストには何も入れない。使い方: test/real/run.sh [試験のファイル…]
#   OBSIDIAN   Obsidian の実行ファイルのある場所（既定は Flatpak 版）
#   ASAR       別の版の Obsidian で試すときの obsidian.asar（公式のリリースの obsidian-x.y.z.asar.gz を展開した物）
#   EXCALIDRAW Excalidraw プラグインの main.js・manifest.json・styles.css のある場所（読むだけ）
#   SCRIPTS    Excalidraw のスクリプト（読むだけ。既定は試験用のメニュー test/fixtures/menus.json が呼ぶ test/fixtures/scripts）
#   ME         試す main.js などの場所（既定はこのリポジトリ）   OUT 画面写真と結果の置き場所   ONLY 名前で絞る   STARTUP Excalidraw の起動スクリプト（Scripts/… の形）
cd "$(dirname "$0")/../.." || exit 1
F=app/md.obsidian.Obsidian/current/active/files; for d in /var/lib/flatpak "$HOME/.local/share/flatpak"; do [ -z "$OBSIDIAN" ] && [ -d "$d/$F" ] && OBSIDIAN=$d/$F; done
: "${OBSIDIAN:?Obsidian の実行ファイルの場所を OBSIDIAN に指定してください}" "${ME:=$PWD}" "${SCRIPTS:=$PWD/test/fixtures/scripts}" "${OUT:=/tmp/radial-out}"
: "${EXCALIDRAW:?Excalidraw プラグインの場所を EXCALIDRAW に指定してください}"
podman image exists localhost/radial-lab || podman build -q -t localhost/radial-lab test/real || exit 1
mkdir -p "$OUT"; bad=0
# --ulimit core=1:1: 中で何かが落ちても、ホストの coredump と KDE の通知に出さない（0 では出る）。落ちたことは app.mjs が終了の合図で気づいて失敗にする
for f in "${@:-all.mjs}"; do
  podman run --rm --network none --name "radial-test-$$" --security-opt label=disable --shm-size 1g --ulimit core=1:1 -e ONLY -e STARTUP -e ROUNDS \
    -v "$OBSIDIAN:/app:ro" -v "$EXCALIDRAW:/excalidraw:ro" ${ASAR:+-v "$ASAR:/app/resources/obsidian.asar:ro"} -v "$SCRIPTS:/scripts:ro" -v "$ME:/me:ro" -v "$PWD/test/real:/t:ro" -v "$PWD/test/fixtures:/fixtures:ro" -v "$OUT:/out" \
    localhost/radial-lab timeout "${T:-400}" node "/t/$f" || bad=1
done
exit $bad
