import { App, Notice, Scope, setIcon } from "obsidian";
import { run, whyNot } from "./actions";
import { Config, inkOn, Item, Menu } from "./config";
import { t } from "./i18n";
import { hit, HUB, itemOffset, Layout, layout, NOTHING, OUTSIDE } from "./layout";

/** How far a pen may slip between touching and lifting and still count as a tap. */
const SLIP = 10;
/** Used only where a `click` never follows `pointerup`. */
const CLICK_WAIT = 80;

const SWALLOW = ["pointerdown", "pointermove", "pointerup", "pointercancel", "mousedown", "mousemove", "mouseup", "click", "dblclick", "auxclick", "contextmenu", "touchstart", "touchmove", "touchend", "wheel"];

/** One open menu. It exists only while it is on screen. */
export class RadialView {
  private readonly overlay: HTMLElement;
  private readonly scope: Scope;
  private readonly path: Menu[];
  private readonly resize = (): void => this.draw();
  private disc!: HTMLElement;
  private parts: HTMLElement[] = [];
  private blocked: (string | null)[] = [];
  private box!: Layout;
  private marked = NOTHING;
  private press: { id: number; x: number; y: number; at: number } | null = null;
  private chosen = NOTHING;
  /** Whether a press has started on the overlay. Until then, a press in progress belongs to the view below. */
  private touched = false;
  private timer = 0;

  constructor(
    private readonly app: App,
    private readonly config: Config,
    menu: Menu,
    private readonly win: Window,
    private readonly x: number,
    private readonly y: number,
    private readonly closed: () => void,
  ) {
    this.path = [menu];
    this.overlay = win.document.body.createDiv({ cls: "pen-radial-menu" });
    for (const type of SWALLOW) this.overlay.addEventListener(type, this.handle, { passive: false });
    this.draw();

    this.scope = new Scope(app.scope);
    const key = (name: string, act: () => void): void => {
      this.scope.register([], name, () => {
        act();
        return false;
      });
    };
    key("Escape", () => this.close());
    key("Backspace", () => this.back());
    key("Enter", () => this.marked !== NOTHING && this.choose(this.marked));
    for (const name of ["ArrowRight", "ArrowDown"]) key(name, () => this.step(1));
    for (const name of ["ArrowLeft", "ArrowUp"]) key(name, () => this.step(-1));
    app.keymap.pushScope(this.scope);
    win.addEventListener("resize", this.resize);
  }

  get rootId(): string {
    return this.path[0]?.id ?? "";
  }

  close(): void {
    if (!this.overlay.isConnected) return;
    this.win.clearTimeout(this.timer);
    this.win.removeEventListener("resize", this.resize);
    this.app.keymap.popScope(this.scope);
    this.overlay.remove();
    this.closed();
  }

  private get menu(): Menu {
    return this.path[this.path.length - 1] as Menu;
  }

  private draw(): void {
    const { items } = this.menu;
    const { win } = this;
    const l = (this.box = layout(items.length, this.config.size, this.x, this.y, win.innerWidth, win.innerHeight));
    const px = (v: number): string => `${Math.round(v * 10) / 10}px`;
    this.disc?.remove();
    const disc = (this.disc = this.overlay.createDiv({ cls: "pen-radial-menu-disc", attr: { role: "menu", "aria-label": this.menu.name } }));
    disc.setCssProps({ "--prm-item": px(l.item), "--prm-hub": px(l.hub * 2), "--prm-outer": px(l.outer * 2) });
    disc.setCssStyles({ left: px(l.x), top: px(l.y) });

    const hub = disc.createDiv({ cls: "pen-radial-menu-hub", attr: { role: "menuitem", "aria-label": t(this.path.length > 1 ? "back" : "close") } });
    setIcon(hub, this.path.length > 1 ? "arrow-left" : "x");

    this.blocked = items.map((i) => whyNot(this.app, this.config.menus, i.action));
    this.parts = items.map((item, n) => this.drawItem(disc, item, itemOffset(n, items.length, l.ring), this.blocked[n] !== null, px));
    this.marked = NOTHING;
  }

  private drawItem(disc: HTMLElement, item: Item, [x, y]: [number, number], blocked: boolean, px: (v: number) => string): HTMLElement {
    const el = disc.createDiv({ cls: "pen-radial-menu-item", attr: { role: "menuitem" } });
    el.setCssStyles({ left: px(x), top: px(y) });
    if (blocked) {
      el.addClass("is-blocked");
      el.setAttr("aria-disabled", "true");
    }
    if (item.action.type === "menu") el.addClass("has-menu");
    if (item.icon || item.color) {
      const icon = el.createDiv({ cls: "pen-radial-menu-icon" });
      if (item.color) {
        icon.addClass("has-color", `is-${inkOn(item.color)}`);
        icon.setCssProps({ "--prm-color": item.color.startsWith("#") ? item.color : `var(--color-${item.color})` });
      }
      if (item.icon) setIcon(icon, item.icon);
    }
    el.createDiv({ cls: "pen-radial-menu-name", text: item.name });
    return el;
  }

  private mark(n: number): void {
    if (n === this.marked) return;
    this.parts[this.marked]?.removeClass("is-marked");
    this.parts[n]?.addClass("is-marked");
    this.marked = n;
  }

  private step(by: number): void {
    const count = this.parts.length;
    if (count) this.mark(this.marked < 0 ? (by > 0 ? 0 : count - 1) : (this.marked + by + count) % count);
  }

  private back(): void {
    if (this.path.length < 2) return this.close();
    this.path.pop();
    this.draw();
  }

  private at(e: MouseEvent): number {
    return hit(e.clientX - this.box.x, e.clientY - this.box.y, this.parts.length, this.box);
  }

  private choose(n: number): void {
    if (n === OUTSIDE) return this.close();
    if (n === HUB) return this.back();
    const action = this.menu.items[n]?.action;
    if (!action) return;
    const reason = this.blocked[n];
    if (reason) {
      new Notice(reason);
      return;
    }
    const next = action.type === "menu" ? this.config.menus.find((m) => m.id === action.id) : undefined;
    if (next) {
      this.path.push(next);
      this.draw();
      return;
    }
    // The menu goes first, so that the action finds the view as it was before the menu opened.
    this.close();
    run(this.app, action, this.win);
  }

  private settle(): void {
    this.win.clearTimeout(this.timer);
    const n = this.chosen;
    this.chosen = NOTHING;
    if (n !== NOTHING) this.choose(n);
  }

  /** Takes everything that starts on the overlay, and lets through a stroke that was already being drawn below. */
  private readonly handle = (e: Event): void => {
    const pointer = e as PointerEvent;
    if (e.type === "pointerdown") this.touched = true;
    if (!this.touched && (pointer.buttons || /up$|cancel$/.test(e.type))) return;
    e.stopPropagation();
    // Keeps the focus, and with it the selection, where it was.
    if (e.type === "mousedown" || e.type === "contextmenu" || e.type === "wheel") e.preventDefault();
    switch (e.type) {
      case "pointerdown":
        this.settle();
        if (!this.overlay.isConnected) return;
        this.press = { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY, at: this.at(pointer) };
        this.mark(this.press.at);
        break;
      case "pointermove":
        if (!this.press) this.mark(this.at(pointer));
        break;
      case "pointercancel":
        this.press = null;
        break;
      case "pointerup": {
        const { press } = this;
        if (!press || press.id !== pointer.pointerId) return;
        this.press = null;
        const near = Math.hypot(pointer.clientX - press.x, pointer.clientY - press.y) <= SLIP;
        if (!near && this.at(pointer) !== press.at) return;
        this.chosen = press.at;
        this.timer = this.win.setTimeout(() => this.settle(), CLICK_WAIT);
        break;
      }
      case "click":
        this.settle();
        break;
    }
  };
}
