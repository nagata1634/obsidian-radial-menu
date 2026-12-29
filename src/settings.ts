import { App, ButtonComponent, FuzzySuggestModal, getIconIds, Modal, Notice, Platform, PluginSettingTab, setIcon, Setting } from "obsidian";
import { listCommands } from "./actions";
import { Action, BUTTON_AT, COLORS, Config, hasDrawing, HOLD_MOVE, HOLD_TIME, Item, Menu, mergeMenus, newId, parseKey, readConfig, SIZE } from "./config";
import { t, Text } from "./i18n";
import type PenRadialMenuPlugin from "./main";

/** Swap entry `n` with its neighbour. */
function move<T>(list: T[], n: number, by: 1 | -1): void {
  const [a, b] = [list[n], list[n + by]];
  if (a !== undefined && b !== undefined) [list[n], list[n + by]] = [b, a];
}

export class SettingsTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: PenRadialMenuPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl, plugin } = this;
    const { config } = plugin;
    const top = containerEl.scrollTop;
    containerEl.empty();
    if (plugin.skipped) containerEl.createEl("p", { cls: "mod-warning", text: t("skipped", plugin.skipped) });

    new Setting(containerEl)
      .setName(t("size"))
      .setDesc(t("sizeDesc"))
      .addSlider((s) =>
        s
          .setLimits(SIZE.min, SIZE.max, 4)
          .setValue(config.size)
          .onChange((v) => {
            config.size = v;
            void plugin.save();
          }),
      );
    new Setting(containerEl)
      .setName(t("share"))
      .setDesc(t("shareDesc"))
      .addButton((b) => b.setButtonText(t("export")).onClick(() => new ExportModal(this.app, config).open()))
      .addButton((b) => b.setButtonText(t("import")).onClick(() => new ImportModal(this.app, config, (c) => this.replace(c)).open()));
    new Setting(containerEl)
      .setName(t("menus"))
      .setDesc(t("menusDesc"))
      .setHeading()
      .addButton((b) =>
        b.setButtonText(t("addMenu")).onClick(() => {
          config.menus.push({ id: newId("menu", config.menus), name: t("newMenu"), items: [] });
          this.changed();
        }),
      );
    for (const menu of config.menus) this.showMenu(containerEl, menu);
    this.showDrawing(containerEl);
    containerEl.scrollTop = top;
  }

  private showDrawing(el: HTMLElement): void {
    const { plugin } = this;
    const { drawing, menus } = plugin.config;
    const done = (): void => {
      void plugin.save();
      plugin.refresh();
    };
    const slider = (name: Text, key: "holdTime" | "holdMove" | "buttonAt", range: { min: number; max: number }, step: number): void => {
      new Setting(el).setName(t(name)).addSlider((s) =>
        s
          .setLimits(range.min, range.max, step)
          .setValue(drawing[key])
          .onChange((v) => {
            drawing[key] = v;
            done();
          }),
      );
    };
    new Setting(el).setName(t("drawing")).setDesc(t("drawingDesc")).setHeading();
    new Setting(el).setName(t("drawingMenu")).addDropdown((d) => {
      d.addOption("", t("drawingFirst"));
      for (const m of menus) d.addOption(m.id, m.name);
      d.setValue(menus.some((m) => m.id === drawing.menu) ? drawing.menu : "").onChange((v) => {
        drawing.menu = v;
        done();
      });
    });
    new Setting(el)
      .setName(t("hold"))
      .setDesc(t("holdDesc"))
      .addToggle((x) =>
        x.setValue(drawing.hold).onChange((v) => {
          drawing.hold = v;
          done();
        }),
      );
    slider("holdTime", "holdTime", HOLD_TIME, 50);
    slider("holdMove", "holdMove", HOLD_MOVE, 1);
    new Setting(el).setName(t("button")).addToggle((x) =>
      x.setValue(drawing.button).onChange((v) => {
        drawing.button = v;
        done();
      }),
    );
    new Setting(el).setName(t("buttonEdge")).addDropdown((d) =>
      d
        .addOptions({ left: t("left"), right: t("right") })
        .setValue(drawing.buttonEdge)
        .onChange((v) => {
          drawing.buttonEdge = v === "right" ? "right" : "left";
          done();
        }),
    );
    slider("buttonAt", "buttonAt", BUTTON_AT, 1);
  }

  private changed(): void {
    void this.plugin.save();
    this.display();
  }

  private replace(config: Config): void {
    this.plugin.config = config;
    this.changed();
  }

  private showMenu(el: HTMLElement, menu: Menu): void {
    const { config } = this.plugin;
    const n = config.menus.indexOf(menu);
    new Setting(el)
      .setName(menu.name)
      .setHeading()
      .addText((x) =>
        x.setValue(menu.name).onChange((v) => {
          menu.name = v.trim() || menu.id;
          void this.plugin.save();
        }).inputEl.setAttr("aria-label", t("menuName")),
      )
      .addExtraButton((b) => b.setIcon("arrow-up").setTooltip(t("up")).setDisabled(n === 0).onClick(() => this.shift(config.menus, n, -1)))
      .addExtraButton((b) => b.setIcon("arrow-down").setTooltip(t("down")).setDisabled(n === config.menus.length - 1).onClick(() => this.shift(config.menus, n, 1)))
      .addExtraButton((b) =>
        b.setIcon("trash-2").setTooltip(t("deleteMenu")).onClick(() => {
          const remove = (): void => {
            config.menus.splice(config.menus.indexOf(menu), 1);
            this.changed();
          };
          if (menu.items.length) new ConfirmModal(this.app, t("deleteMenuAsk", menu.name, menu.items.length), remove).open();
          else remove();
        }),
      );
    menu.items.forEach((item, i) => {
      const row = new Setting(el).setName(item.name).setDesc(this.describe(item.action));
      row.nameEl.prepend(
        createSpan({ cls: "pen-radial-menu-row-icon" }, (s) => {
          if (item.icon) setIcon(s, item.icon);
        }),
      );
      row
        .addExtraButton((b) => b.setIcon("pencil").setTooltip(t("editItem")).onClick(() => this.edit(menu, i)))
        .addExtraButton((b) => b.setIcon("arrow-up").setTooltip(t("up")).setDisabled(i === 0).onClick(() => this.shift(menu.items, i, -1)))
        .addExtraButton((b) => b.setIcon("arrow-down").setTooltip(t("down")).setDisabled(i === menu.items.length - 1).onClick(() => this.shift(menu.items, i, 1)))
        .addExtraButton((b) =>
          b.setIcon("trash-2").setTooltip(t("deleteItem")).onClick(() => {
            menu.items.splice(i, 1);
            this.changed();
          }),
        );
    });
    new Setting(el).addButton((b) => b.setButtonText(t("addItem")).onClick(() => this.edit(menu, menu.items.length)));
  }

  private shift<T>(list: T[], n: number, by: 1 | -1): void {
    move(list, n, by);
    this.changed();
  }

  private edit(menu: Menu, n: number): void {
    const item = menu.items[n] ?? { name: t("newItem"), action: { type: "command", id: "command-palette:open" } };
    new ItemModal(this.app, this.plugin.config.menus, item, (done) => {
      menu.items[n] = done;
      this.changed();
    }).open();
  }

  private describe(action: Action): string {
    if (action.type === "key") return `${t("key")}: ${action.key}`;
    if (action.type === "menu") return `${t("menu")}: ${this.plugin.config.menus.find((m) => m.id === action.id)?.name ?? t("noMenu", action.id)}`;
    return listCommands(this.app).find((c) => c.id === action.id)?.name ?? t("missing", action.id);
  }
}

/** Edits a copy of an item. Nothing changes until “Done”. */
class ItemModal extends Modal {
  private item: Item;

  constructor(
    app: App,
    private readonly menus: Menu[],
    item: Item,
    private readonly done: (item: Item) => void,
  ) {
    super(app);
    this.item = { ...item, action: { ...item.action } };
  }

  onOpen(): void {
    const { contentEl, item } = this;
    this.setTitle(t("editItem"));
    contentEl.empty();
    new Setting(contentEl).setName(t("name")).addText((x) => x.setValue(item.name).onChange((v) => (item.name = v.trim())));
    new Setting(contentEl)
      .setName(t("icon"))
      .setDesc(item.icon ?? t("iconDesc"))
      .addButton((b) => {
        if (item.icon) b.setIcon(item.icon).setTooltip(t("choose"));
        else b.setButtonText(t("choose"));
        b.onClick(() =>
          new Picker(this.app, getIconIds(), (id) => id.replace(/^lucide-/, ""), t("pickIcon"), true, (id) => {
            item.icon = id;
            this.onOpen();
          }).open(),
        );
      })
      .addExtraButton((b) =>
        b.setIcon("x").setTooltip(t("none")).onClick(() => {
          delete item.icon;
          this.onOpen();
        }),
      );
    const custom = item.color?.startsWith("#") ?? false;
    const color = new Setting(contentEl).setName(t("color")).setDesc(t("colorDesc"));
    color.addDropdown((d) => {
      d.addOption("", t("none"));
      for (const c of COLORS) d.addOption(c, t(c as Text));
      d.addOption("#", t("custom"));
      d.setValue(custom ? "#" : (item.color ?? "")).onChange((v) => {
        if (v) item.color = v === "#" ? "#808080" : v;
        else delete item.color;
        this.onOpen();
      });
    });
    if (custom) color.addColorPicker((c) => c.setValue(item.color ?? "").onChange((v) => (item.color = v)));

    const { action } = item;
    const target = new Setting(contentEl).setName(t("action")).addDropdown((d) =>
      d
        .addOptions({ command: t("command"), menu: t("menu"), key: t("key") })
        .setValue(action.type)
        .onChange((v) => {
          item.action = v === "key" ? { type: "key", key: "" } : v === "menu" ? { type: "menu", id: this.menus[0]?.id ?? "" } : { type: "command", id: "" };
          this.onOpen();
        }),
    );
    let ok: ButtonComponent | undefined;
    const check = (): void => {
      const good = action.type === "key" ? parseKey(action.key) !== null : action.id !== "";
      ok?.setDisabled(!good);
      if (action.type === "key") target.setDesc(good || !action.key ? t("keyDesc") : t("badKey"));
    };
    if (action.type === "key")
      target.addText((x) =>
        x
          .setPlaceholder("Ctrl+Shift+L")
          .setValue(action.key)
          .onChange((v) => {
            action.key = v.trim();
            check();
          }),
      );
    else if (action.type === "menu")
      target.addDropdown((d) => {
        for (const m of this.menus) d.addOption(m.id, m.name);
        d.setValue(action.id).onChange((v) => (action.id = v));
      });
    else
      target.setDesc(listCommands(this.app).find((c) => c.id === action.id)?.name ?? action.id).addButton((b) =>
        b.setButtonText(t("choose")).onClick(() =>
          new Picker(this.app, listCommands(this.app), (c) => c.name, t("pickCommand"), false, (c) => {
            if (!item.name || item.name === t("newItem")) item.name = c.name;
            action.id = c.id;
            this.onOpen();
          }).open(),
        ),
      );
    new Setting(contentEl)
      .addButton((b) => b.setButtonText(t("cancel")).onClick(() => this.close()))
      .addButton((b) => {
        ok = b.setButtonText(t("done")).setCta();
        b.onClick(() => {
          this.close();
          this.done(this.item);
        });
      });
    check();
  }
}

class Picker<T> extends FuzzySuggestModal<T> {
  constructor(
    app: App,
    private readonly entries: T[],
    private readonly label: (entry: T) => string,
    placeholder: string,
    private readonly icons: boolean,
    private readonly picked: (entry: T) => void,
  ) {
    super(app);
    this.setPlaceholder(placeholder);
  }

  getItems(): T[] {
    return this.entries;
  }

  getItemText(entry: T): string {
    return this.label(entry);
  }

  renderSuggestion(match: Parameters<FuzzySuggestModal<T>["renderSuggestion"]>[0], el: HTMLElement): void {
    super.renderSuggestion(match, el);
    if (this.icons && typeof match.item === "string") setIcon(el.createSpan({ cls: "pen-radial-menu-row-icon", prepend: true }), match.item);
  }

  onChooseItem(entry: T): void {
    this.picked(entry);
  }
}

class ConfirmModal extends Modal {
  constructor(
    app: App,
    private readonly question: string,
    private readonly yes: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(t("deleteMenu"));
    this.contentEl.createEl("p", { text: this.question });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText(t("cancel")).onClick(() => this.close()))
      .addButton((b) =>
        b.setButtonText(t("delete")).setClass("mod-warning").onClick(() => {
          this.close();
          this.yes();
        }),
      );
  }
}

class ExportModal extends Modal {
  constructor(
    app: App,
    private readonly config: Config,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(t("export"));
    const json = JSON.stringify(this.config, null, 2);
    const area = this.contentEl.createEl("textarea", { cls: "pen-radial-menu-json", attr: { readonly: "", "aria-label": "JSON" } });
    area.value = json;
    new Setting(this.contentEl).addButton((b) =>
      b
        .setButtonText(t("copy"))
        .setCta()
        .onClick(async () => {
          await navigator.clipboard.writeText(json);
          new Notice(t("copied"));
        }),
    );
  }
}

class ImportModal extends Modal {
  constructor(
    app: App,
    private readonly current: Config,
    private readonly use: (config: Config) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    this.setTitle(t("import"));
    contentEl.createEl("p", { text: t("importDesc") });
    const area = contentEl.createEl("textarea", { cls: "pen-radial-menu-json", attr: { "aria-label": "JSON" } });
    // On phones some file pickers grey out .json when it is named as the only type.
    const picker = contentEl.createEl("input", { type: "file", attr: Platform.isMobile ? {} : { accept: ".json" } });
    picker.hide();
    picker.addEventListener("change", () => {
      void picker.files?.[0]?.text().then((s) => (area.value = s));
    });
    const take = (add: boolean): void => {
      let raw: unknown;
      try {
        raw = JSON.parse(area.value);
      } catch {
        raw = null;
      }
      const read = readConfig(raw);
      if (!read) {
        new Notice(t("badJson"));
        return;
      }
      this.close();
      this.use(add ? { ...this.current, menus: mergeMenus(this.current.menus, read.config.menus) } : hasDrawing(raw) ? read.config : { ...read.config, drawing: this.current.drawing });
      new Notice(t("imported", read.config.menus.length, read.skipped));
    };
    new Setting(contentEl)
      .addButton((b) => b.setButtonText(t("file")).onClick(() => picker.click()))
      .addButton((b) => b.setButtonText(t("replace")).setClass("mod-warning").onClick(() => take(false)))
      .addButton((b) => b.setButtonText(t("add")).setCta().onClick(() => take(true)));
  }
}
