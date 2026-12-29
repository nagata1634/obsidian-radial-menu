# Pen Radial Menu

Open a round menu where your pen or mouse is, and tap an item to run it. [日本語](README.ja.md)

![The menu over a drawing](docs/img/basic-light.png)

Made for pen tablets: give a pen or tablet button a hotkey, press it, and the menu opens under the pen tip. It also works with a mouse, with touch, and with the keyboard.

## Why it exists

A pen tablet or tablet button can only send a few hotkeys. This plugin turns one button into many commands, opened right under the pen tip.

Design: the menu knows nothing about Excalidraw or any personal setup — an item is just a name, icon, color and an action (run a command, open a menu, send a key). It does nothing while closed. Press and hold in an Excalidraw drawing is only one more way to open it, kept in a file of its own, so the menu works the same without Excalidraw. See [docs/SPEC.md](docs/SPEC.md) (Japanese).

## What it does

- Opens at the pointer, including a pen that only hovers. Near an edge it moves so that nothing is cut off. It works in pop-out windows too.
- Runs **any command**, opens **another menu**, or **sends a key** to the current view for features that have no command.
- Keeps your selection, tool and cursor. Taps on the menu never reach the drawing below it.
- Has one command per menu, so each button can have its own menu.
- Opens by **press and hold in an Excalidraw drawing**, and from a small button at its edge. With the pen tool, press and hold anywhere, and no dot is left. With the selection, lasso or eraser tool, press and hold on an empty spot. You can pick the menu, or turn both off.
- On phones and tablets, a ribbon button opens the menu too, so no hotkey is needed.
- Does nothing while it is closed, apart from that button: no timers, nothing on other pages.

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

Menus can be copied as JSON and loaded on another device. Items whose command does not exist on that device appear gray.

## Install by hand

Copy `main.js`, `manifest.json` and `styles.css` from a release into `<your vault>/.obsidian/plugins/pen-radial-menu/`, then turn the plugin on under **Settings → Community plugins**.

## With other pen plugins

Plugins for the pen may watch the same stroke, for example [Excalidraw Stroke Straightener](https://github.com/nagata1634/excalidraw-stroke-straightener). Only one of them acts on it: when the menu opens, the others leave that stroke alone.

Press and hold used to be part of Excalidraw Handwriting Kit. While that plugin is on, this one leaves press and hold to it. When you turn it off and reopen the drawing, this plugin takes over, with the same settings; the old settings file is only read.

## Limits

Tested in the real app on Linux, with pen and touch input sent by a test program, and in Obsidian's mobile emulation. On Android it was tried with touch in the real app, in an emulated device. Not yet tested on a real iPad, iPhone or Android device.

## Privacy

No network use, no telemetry, and no access to your notes. The plugin reads and writes only its own settings. In a drawing, the only change it makes is to take back the dot of the press that opened the menu.

It uses `app.commands`, which is not part of the public API, to list and run commands. If that ever goes away, the items turn gray. Press and hold uses parts of Excalidraw that are not a public API for plugins.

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
