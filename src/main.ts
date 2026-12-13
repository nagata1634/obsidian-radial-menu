import { Notice, Plugin } from "obsidian";
import { Config, readConfig, SIZE } from "./config";
import { t } from "./i18n";
import { SettingsTab } from "./settings";
import { RadialView } from "./view";

function starter(): Config {
  const command = (name: string, icon: string, id: string) => ({ name, icon, action: { type: "command" as const, id } });
  return {
    version: 1,
    size: SIZE.normal,
    menus: [
      {
        id: "main",
        name: t("main"),
        items: [
          command(t("palette"), "terminal", "command-palette:open"),
          command(t("switcher"), "file-search", "switcher:open"),
          command(t("create"), "file-plus", "file-explorer:new-file"),
          command(t("search"), "search", "global-search:open"),
          { name: t("redo"), icon: "redo-2", action: { type: "key", key: "Mod+Shift+Z" } },
          { name: t("undo"), icon: "undo-2", action: { type: "key", key: "Mod+Z" } },
          command(t("goBack"), "arrow-left", "app:go-back"),
          command(t("goForward"), "arrow-right", "app:go-forward"),
        ],
      },
    ],
  };
}

export default class PenRadialMenuPlugin extends Plugin {
  config!: Config;
  /** Broken entries left out of the saved settings. */
  skipped = 0;
  private view: RadialView | null = null;
  private commandIds: string[] = [];
  private readonly pointers = new Map<Window, { x: number; y: number }>();

  async onload(): Promise<void> {
    await this.reload();
    this.addSettingTab(new SettingsTab(this.app, this));
    this.follow(window);
    this.registerEvent(this.app.workspace.on("window-open", (_, win) => this.follow(win)));
    this.registerEvent(this.app.workspace.on("window-close", (_, win) => this.pointers.delete(win)));
    // Windows that were already open when the plugin was turned on.
    this.app.workspace.onLayoutReady(() => this.app.workspace.iterateAllLeaves((leaf) => this.follow(leaf.getContainer().win)));
  }

  onunload(): void {
    this.view?.close();
  }

  async onExternalSettingsChange(): Promise<void> {
    await this.reload();
  }

  async save(): Promise<void> {
    this.addCommands();
    await this.saveData(this.config);
    this.skipped = 0;
  }

  private async reload(): Promise<void> {
    let raw: unknown;
    try {
      raw = await this.loadData();
    } catch {
      raw = "unreadable";
    }
    const read = readConfig(raw);
    this.config = read?.config ?? starter();
    // An unreadable file can look the same as no file, so that case is told apart by asking for the file.
    this.skipped = read ? read.skipped : raw || (await this.app.vault.adapter.exists(`${this.manifest.dir ?? ""}/data.json`)) ? 1 : 0;
    this.addCommands();
  }

  private addCommands(): void {
    for (const id of this.commandIds) this.removeCommand(id);
    this.commandIds = this.config.menus.map(({ id, name }) => {
      this.addCommand({ id: `open-${id}`, name: t("open", name), callback: () => this.open(id) });
      return `open-${id}`;
    });
  }

  private follow(win: Window): void {
    if (this.pointers.has(win)) return;
    const last = { x: win.innerWidth / 2, y: win.innerHeight / 2 };
    this.pointers.set(win, last);
    const note = (e: PointerEvent): void => {
      last.x = e.clientX;
      last.y = e.clientY;
    };
    const options = { capture: true, passive: true };
    this.registerDomEvent(win, "pointermove", note, options);
    this.registerDomEvent(win, "pointerdown", note, options);
  }

  private open(id: string): void {
    const previous = this.view?.rootId;
    this.view?.close();
    if (previous === id) return;
    const menu = this.config.menus.find((m) => m.id === id);
    if (!menu) {
      new Notice(t("noMenu", id));
      return;
    }
    const win = activeWindow;
    const { x, y } = this.pointers.get(win) ?? { x: win.innerWidth / 2, y: win.innerHeight / 2 };
    this.view = new RadialView(this.app, this.config, menu, win, x, y, () => (this.view = null));
  }
}
