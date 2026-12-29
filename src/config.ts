// The settings data and its checks. No DOM and no Obsidian here.

export type Action = { type: "command"; id: string } | { type: "menu"; id: string } | { type: "key"; key: string };

export interface Item {
  name: string;
  icon?: string;
  color?: string;
  action: Action;
}

export interface Menu {
  /** Never changes after creation: hotkeys are bound to the command `open-<id>`. */
  id: string;
  name: string;
  items: Item[];
}

/** How menus open from inside an Excalidraw drawing. Unused while no drawing is open. */
export interface Drawing {
  /** Id of the menu to open. An empty id means the first menu. */
  menu: string;
  hold: boolean;
  holdTime: number;
  /** How far a pen may drift and still count as resting. */
  holdMove: number;
  button: boolean;
  buttonEdge: "left" | "right";
  /** Height of the button, in percent. */
  buttonAt: number;
}

export interface Config {
  version: 1;
  size: number;
  menus: Menu[];
  drawing: Drawing;
}

export const COLORS = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink"];
export const SIZE = { min: 48, max: 96, normal: 72 };

export const HOLD_TIME = { min: 200, max: 2000, normal: 400 };
export const HOLD_MOVE = { min: 2, max: 20, normal: 5 };
export const BUTTON_AT = { min: 5, max: 95, normal: 50 };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export const isColor = (v: string): boolean => COLORS.includes(v) || /^#[0-9a-f]{6}$/i.test(v);

function readAction(raw: unknown): Action | null {
  if (!isObject(raw)) return null;
  if (raw.type === "key") return parseKey(text(raw.key)) ? { type: "key", key: text(raw.key) } : null;
  const id = text(raw.id);
  return id && (raw.type === "command" || raw.type === "menu") ? { type: raw.type, id } : null;
}

type Range = { min: number; max: number; normal: number };
const within = (v: unknown, r: Range): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(r.min, Math.min(r.max, v)) : r.normal);
const flag = (v: unknown): boolean => (typeof v === "boolean" ? v : true);

/** Read the drawing settings. A broken value becomes its default; the rest is kept. */
export function readDrawing(raw: unknown): Drawing {
  const r = isObject(raw) ? raw : {};
  return {
    menu: text(r.menu),
    hold: flag(r.hold),
    holdTime: within(r.holdTime, HOLD_TIME),
    holdMove: within(r.holdMove, HOLD_MOVE),
    button: flag(r.button),
    buttonEdge: r.buttonEdge === "right" ? "right" : "left",
    buttonAt: within(r.buttonAt, BUTTON_AT),
  };
}

/** The same settings as Excalidraw Handwriting Kit stored them, before this plugin took them over. */
export function drawingFromKit(raw: unknown): Drawing {
  const r = isObject(raw) ? raw : {};
  const command = /^pen-radial-menu:open-(.+)$/.exec(text(r.menuCommand));
  return readDrawing({
    menu: command?.[1] ?? "",
    hold: r.holdMenu,
    holdTime: r.menuHold,
    holdMove: r.holdMove,
    button: r.menuButton,
    buttonEdge: r.menuEdge,
    buttonAt: r.menuAt,
  });
}

/** Whether the data already has drawing settings of its own. */
export const hasDrawing = (raw: unknown): boolean => isObject(raw) && isObject(raw.drawing);

/** Read settings from anywhere. Broken parts are left out and counted; the rest is kept. Returns null if nothing is usable. */
export function readConfig(raw: unknown): { config: Config; skipped: number } | null {
  if (!isObject(raw) || !Array.isArray(raw.menus)) return null;
  let skipped = 0;
  const menus: Menu[] = [];
  for (const m of raw.menus as unknown[]) {
    const id = isObject(m) ? text(m.id) : "";
    if (!isObject(m) || !/^[a-z0-9][a-z0-9-]*$/.test(id) || menus.some((o) => o.id === id)) {
      skipped++;
      continue;
    }
    const items: Item[] = [];
    for (const i of Array.isArray(m.items) ? (m.items as unknown[]) : []) {
      const action = isObject(i) ? readAction(i.action) : null;
      if (!isObject(i) || !action) {
        skipped++;
        continue;
      }
      const item: Item = { name: text(i.name), action };
      if (text(i.icon)) item.icon = text(i.icon);
      if (isColor(text(i.color))) item.color = text(i.color);
      items.push(item);
    }
    menus.push({ id, name: text(m.name) || id, items });
  }
  return { config: { version: 1, size: within(raw.size, SIZE), menus, drawing: readDrawing(raw.drawing) }, skipped };
}

/** An id that is free in `menus`. Taken from the name when it is plain ASCII, so that commands are readable. */
export function newId(name: string, menus: Menu[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "menu";
  let id = base;
  for (let n = 2; menus.some((m) => m.id === id); n++) id = `${base}-${n}`;
  return id;
}

/** Add imported menus to the current ones. An id that is already in use gets a new one, and links follow it. */
export function mergeMenus(current: Menu[], added: Menu[]): Menu[] {
  const all = [...current];
  const ids = new Map<string, string>();
  for (const m of added) {
    const id = newId(m.id, all);
    ids.set(m.id, id);
    all.push({ ...m, id });
  }
  return all.map((m, n) =>
    n < current.length
      ? m
      : { ...m, items: m.items.map((i) => (i.action.type === "menu" ? { ...i, action: { type: "menu", id: ids.get(i.action.id) ?? i.action.id } } : i)) },
  );
}

export interface KeyPress {
  key: string;
  code: string;
  keyCode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

const NAMED: Record<string, [key: string, code: string, keyCode: number]> = {
  space: [" ", "Space", 32],
  enter: ["Enter", "Enter", 13],
  tab: ["Tab", "Tab", 9],
  escape: ["Escape", "Escape", 27],
  backspace: ["Backspace", "Backspace", 8],
  delete: ["Delete", "Delete", 46],
  home: ["Home", "Home", 36],
  end: ["End", "End", 35],
  pageup: ["PageUp", "PageUp", 33],
  pagedown: ["PageDown", "PageDown", 34],
  left: ["ArrowLeft", "ArrowLeft", 37],
  up: ["ArrowUp", "ArrowUp", 38],
  right: ["ArrowRight", "ArrowRight", 39],
  down: ["ArrowDown", "ArrowDown", 40],
};
const MODIFIERS: Record<string, "ctrlKey" | "altKey" | "shiftKey" | "metaKey"> = {
  ctrl: "ctrlKey",
  alt: "altKey",
  shift: "shiftKey",
  meta: "metaKey",
  cmd: "metaKey",
};

/** "Ctrl+Shift+L" → the fields of a keyboard event. Returns null if it is not a single key press. */
export function parseKey(value: string, mac = false): KeyPress | null {
  const parts = value === "+" ? ["+"] : value.endsWith("++") ? [...value.slice(0, -2).split("+"), "+"] : value.split("+");
  const main = (parts.pop() ?? "").trim();
  const press: KeyPress = { key: "", code: "", keyCode: 0, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
  for (const p of parts) {
    const name = p.trim().toLowerCase();
    const field = name === "mod" ? (mac ? "metaKey" : "ctrlKey") : MODIFIERS[name];
    if (!field) return null;
    press[field] = true;
  }
  const low = main.toLowerCase();
  const named = NAMED[low.replace(/^arrow/, "")];
  if (named) [press.key, press.code, press.keyCode] = named;
  else if (/^f([1-9]|1\d|2[0-4])$/.test(low)) {
    press.key = press.code = main.toUpperCase();
    press.keyCode = 111 + Number(low.slice(1));
  } else if (/^[a-z]$/.test(low)) {
    press.key = press.shiftKey ? main.toUpperCase() : low;
    press.code = "Key" + main.toUpperCase();
    press.keyCode = low.charCodeAt(0) - 32;
  } else if (/^\d$/.test(main)) {
    press.key = main;
    press.code = "Digit" + main;
    press.keyCode = main.charCodeAt(0);
  } else if ([...main].length === 1) press.key = main;
  else return null;
  return press;
}

/** Which ink is easier to see on the colour. */
export function inkOn(color: string): "light" | "dark" {
  if (!color.startsWith("#")) return ["orange", "yellow", "green", "cyan"].includes(color) ? "dark" : "light";
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "dark" : "light";
}
