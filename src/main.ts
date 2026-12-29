import { Notice, Platform, Plugin } from "obsidian";
import { Config, drawingFromKit, hasDrawing, readConfig, readDrawing, SIZE } from "./config";
import { DrawingEntry, DrawingView } from "./excalidraw";
import { t } from "./i18n";
import { SettingsTab } from "./settings";
import { RadialView } from "./view";

function starter(): Config {
  const command = (name: string, icon: string, id: string) => ({ name, icon, action: { type: "command" as const, id } });
  return {
    version: 1,
    size: SIZE.normal,
    drawing: readDrawing(null),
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

/** The plugin that opened this menu from drawings before. While it is on, it still does, so this one leaves drawings alone. */
const KIT = "excalidraw-handwriting-kit";

export default class PenRadialMenuPlugin extends Plugin {
  config!: Config;
  /** Broken entries left out of the saved settings. */
  skipped = 0;
  private view: RadialView | null = null;
  private commandIds: string[] = [];
  private retry = 0;
  private readonly entries = new Map<DrawingView, DrawingEntry>();
  private readonly pointers = new Map<Window, { x: number; y: number }>();

  async onload(): Promise<void> {
    await this.reload();
    this.addSettingTab(new SettingsTab(this.app, this));
    // Phones and tablets often have no keyboard for a hotkey, so outside drawings the menu opens from the ribbon.
    if (Platform.isMobile) this.addRibbonIcon("circle-dot", t("openMenu"), () => this.openInDrawing());
    this.follow(window);
    this.registerEvent(this.app.workspace.on("window-open", (_, win) => this.follow(win)));
    this.registerEvent(this.app.workspace.on("window-close", (_, win) => this.pointers.delete(win)));
    const scan = (): void => this.scan();
    this.registerEvent(this.app.workspace.on("layout-change", scan));
    this.registerEvent(this.app.workspace.on("active-leaf-change", scan));
    this.app.workspace.onLayoutReady(scan);
    // Windows that were already open when the plugin was turned on.
    this.app.workspace.onLayoutReady(() => this.app.workspace.iterateAllLeaves((leaf) => this.follow(leaf.getContainer().win)));
  }

  onunload(): void {
    this.view?.close();
    window.clearTimeout(this.retry);
    for (const entry of this.entries.values()) entry.destroy();
    this.entries.clear();
  }

  async onExternalSettingsChange(): Promise<void> {
    await this.reload();
  }

  async save(): Promise<void> {
    this.addCommands();
    await this.saveData(this.config);
    this.skipped = 0;
  }

  /** Show changed drawing settings in the drawings that are open. */
  refresh(): void {
    for (const entry of this.entries.values()) entry.refresh();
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
    // Until the drawing settings are saved here once, they come from the kit. Its file is only read.
    if (!hasDrawing(raw)) {
      const kit = await this.kitSettings();
      if (kit) {
        this.config.drawing = drawingFromKit(kit);
        if (!this.skipped) await this.saveData(this.config);
      }
    }
    this.addCommands();
    this.refresh();
  }

  private async kitSettings(): Promise<unknown> {
    const { adapter, configDir } = this.app.vault;
    const path = `${configDir}/plugins/${KIT}/data.json`;
    try {
      return (await adapter.exists(path)) ? (JSON.parse(await adapter.read(path)) as unknown) : null;
    } catch {
      return null;
    }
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

  /** Attach to every open Excalidraw drawing, and let go of the closed ones. */
  private scan(tries = 60): void {
    const { plugins } = (this.app as unknown as { plugins: { plugins: Record<string, unknown> } }).plugins;
    const open = new Set<DrawingView>();
    let waiting = false;
    for (const leaf of KIT in plugins ? [] : this.app.workspace.getLeavesOfType("excalidraw")) {
      const view = leaf.view as DrawingView;
      if (typeof view.excalidrawAPI?.getAppState !== "function") {
        waiting ||= !leaf.isDeferred;
        continue;
      }
      open.add(view);
      const entry = this.entries.get(view);
      if (entry?.alive) continue;
      entry?.destroy();
      this.entries.set(view, new DrawingEntry(view, () => this.config.drawing, () => this.drawingMenu !== null, () => this.openInDrawing()));
    }
    for (const [view, entry] of this.entries) {
      if (open.has(view)) continue;
      entry.destroy();
      this.entries.delete(view);
    }
    window.clearTimeout(this.retry);
    // The drawing library loads a moment after its view appears.
    if (waiting && tries > 0) this.retry = window.setTimeout(() => this.scan(tries - 1), 150);
  }

  private get drawingMenu(): string | null {
    const { drawing, menus } = this.config;
    const menu = drawing.menu ? menus.find((m) => m.id === drawing.menu) : menus[0];
    return menu?.id ?? null;
  }

  private openInDrawing(): void {
    const id = this.drawingMenu;
    if (id !== null && !this.view) this.open(id);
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
