import { App, Notice, Platform, View } from "obsidian";
import { Action, KeyPress, Menu, parseKey } from "./config";
import { t } from "./i18n";

interface AppCommand {
  id: string;
  name: string;
  checkCallback?: (checking: boolean) => boolean | void;
}

/** The command registry is not in the public typings. Every use goes through here and copes with it being absent. */
interface Registry {
  commands?: Record<string, AppCommand>;
  executeCommandById?: (id: string) => boolean;
}

const registry = (app: App): Registry => (app as App & { commands?: Registry }).commands ?? {};

export const listCommands = (app: App): AppCommand[] => Object.values(registry(app).commands ?? {});

/** Why an action cannot run right now, or null if it can. */
export function whyNot(app: App, menus: Menu[], action: Action): string | null {
  if (action.type === "menu") return menus.some((m) => m.id === action.id) ? null : t("noMenu", action.id);
  if (action.type === "key") return null;
  const command = registry(app).commands?.[action.id];
  if (!command) return t("missing", action.id);
  try {
    return !command.checkCallback || command.checkCallback(true) ? null : t("unavailable", command.name);
  } catch {
    return t("unavailable", command.name);
  }
}

export function run(app: App, action: Action, win: Window): void {
  if (action.type === "command") registry(app).executeCommandById?.(action.id);
  else if (action.type === "key") {
    const press = parseKey(action.key, Platform.isMacOS || Platform.isIosApp);
    if (press) sendKey(app, press, win);
  }
}

const FOCUSABLE = '[tabindex]:not([tabindex="-1"]), [contenteditable="true"], textarea, input';

function sendKey(app: App, press: KeyPress, win: Window): void {
  const root = app.workspace.getActiveViewOfType(View)?.containerEl;
  if (!root) {
    new Notice(t("noView"));
    return;
  }
  const focused = win.document.activeElement;
  const target = focused && root.contains(focused) ? focused : (root.querySelector(FOCUSABLE) ?? root);
  // Each window has its own event classes.
  const { KeyboardEvent: Event } = target.ownerDocument.defaultView as Window & typeof globalThis;
  const init: KeyboardEventInit & KeyPress = { ...press, bubbles: true, cancelable: true, composed: true };
  for (const type of ["keydown", "keyup"]) target.dispatchEvent(new Event(type, init));
}
