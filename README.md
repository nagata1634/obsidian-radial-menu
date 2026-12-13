# Pen Radial Menu

Open a round menu where your pen or mouse is, and tap an item to run it. [日本語](README.ja.md)

![The menu over a drawing](docs/img/basic-light.png)

Made for pen tablets: give a pen or tablet button a hotkey, press it, and the menu opens under the pen tip. It also works with a mouse, with touch, and with the keyboard.

## What it does

- Opens at the pointer, including a pen that only hovers. Near an edge it moves so that nothing is cut off. It works in pop-out windows too.
- Runs **any command**, opens **another menu**, or **sends a key** to the current view for features that have no command.
- Keeps your selection, tool and cursor. Taps on the menu never reach the drawing below it.
- Has one command per menu, so each button can have its own menu.
- Does nothing while it is closed: no elements on the page, no timers.

It works with every view. It was tested most with [Excalidraw](https://github.com/zsviczian/obsidian-excalidraw-plugin).

## Use

1. Open **Settings → Pen Radial Menu** and edit the menus.
2. Open **Settings → Hotkeys**, search for `Pen Radial Menu`, and assign a key. No key is assigned by default.
3. In the settings of your tablet, make a button send that key.

| Input | Result |
| --- | --- |
| The same hotkey again, Esc, or a tap outside | Close |
| Tap the center | Go back one menu, or close the first one |
| Arrow keys and Enter | Choose without a pen |
| Backspace | Go back one menu |

Gray items cannot run right now, for example because the command belongs to another view or to a plugin that is turned off. Tap one to see why.

### Sending keys

Write a key as `9`, `Ctrl+Shift+L` or `Mod+Z`. `Mod` is Command on Mac and Ctrl elsewhere. The key goes to the view you are working in. It does not type text, and it works only if the view listens for that key.

### Import and export

Menus can be copied as JSON and loaded on another device. [presets/excalidraw-ja.json](presets/excalidraw-ja.json) is an example with four menus. Most of its items run Excalidraw scripts with Japanese names; items whose script you do not have appear gray.

## Install by hand

Copy `main.js`, `manifest.json` and `styles.css` from a release into `<your vault>/.obsidian/plugins/pen-radial-menu/`, then turn the plugin on under **Settings → Community plugins**.

## Privacy

No network use, no telemetry, and no access to your notes. The plugin reads and writes only its own settings.

It uses `app.commands`, which is not part of the public API, to list and run commands. If that ever goes away, the items turn gray.

## Development

```
npm ci
npm run build
npm test
npm run lint
```

`test/real/run.sh` drives the real app in a container. See [docs/SPEC.md](docs/SPEC.md) for how it should behave and why (in Japanese).

## License

[MIT](LICENSE)
