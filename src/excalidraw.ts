import { ItemView, setIcon } from "obsidian";
import { Drawing } from "./config";
import { t } from "./i18n";

// The entrance to the menu from an Excalidraw drawing: press and hold, and a button at the edge.
// This is the only file that knows about Excalidraw. The menu itself does not.

interface Element {
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  id: string;
  locked: boolean;
  backgroundColor: string;
  points?: readonly (readonly [number, number])[];
}

interface State {
  activeTool: { type: string };
  newElement: Element | null;
  penMode: boolean;
  viewModeEnabled: boolean;
  scrollX: number;
  scrollY: number;
  offsetLeft: number;
  offsetTop: number;
  zoom: { value: number };
  selectedElementIds: Record<string, boolean>;
}

interface Api {
  getAppState(): State;
  getSceneElements(): readonly Element[];
  getSceneElementsIncludingDeleted(): readonly Element[];
  updateScene(scene: { elements?: readonly Element[]; appState?: Record<string, unknown>; forceFlushSync?: boolean }): void;
}

export type DrawingView = ItemView & { excalidrawAPI?: Api };

type Point = readonly [number, number];

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Press {
  id: number;
  type: string;
  tool: string;
  /** Where the pen went down. */
  start: Point;
  since: number;
}

/** Around a thing that can be grabbed, and around a selection with its handles, a long press belongs to Excalidraw. */
const NEAR_ELEMENT = 10;
const NEAR_SELECTION = 40;
const MOVES = ["pointermove", "pointerup", "pointercancel"] as const;

function pointsOf(e: Element): Point[] {
  const points = (e.points ?? []).map((p): Point => [e.x + p[0], e.y + p[1]]);
  return turn(points, e.angle);
}

function boxAround(points: readonly Point[]): Box {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

function turn(points: Point[], angle: number): Point[] {
  if (!angle || !points.length) return points;
  const b = boxAround(points);
  const [cx, cy, c, s] = [(b.left + b.right) / 2, (b.top + b.bottom) / 2, Math.cos(angle), Math.sin(angle)];
  return points.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}

function boxOf(e: Element): Box {
  if (e.points?.length) return boxAround(pointsOf(e));
  const { x, y, width: w, height: h } = e;
  return boxAround(turn([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], e.angle));
}

const distanceToBox = ([x, y]: Point, b: Box): number => Math.hypot(Math.max(0, b.left - x, x - b.right), Math.max(0, b.top - y, y - b.bottom));

function distanceToSegment([x, y]: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const k = length ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length)) : 0;
  return Math.hypot(x - a[0] - dx * k, y - a[1] - dy * k);
}

/** Whether a tool would grab `e` at `p`. Locked things cannot be grabbed, and an unfilled shape only by its outline. */
function isGrabbable(e: Element, p: Point, reach: number): boolean {
  if (e.locked) return false;
  const b = boxOf(e);
  if (distanceToBox(p, b) >= reach) return false;
  if (e.points) {
    const points = pointsOf(e);
    return points.some((a, i) => distanceToSegment(p, a, points[i + 1] ?? a) < reach);
  }
  const hollow = e.type === "frame" || (e.backgroundColor === "transparent" && ["rectangle", "diamond", "ellipse"].includes(e.type));
  return !hollow || Math.min(p[0] - b.left, b.right - p[0], p[1] - b.top, b.bottom - p[1]) < reach;
}

/** One open drawing. It exists only while the drawing is open. */
export class DrawingEntry {
  private readonly api: Api;
  private readonly win: Window;
  private readonly layer: HTMLElement;
  private readonly canvas: HTMLElement | null;
  private readonly observer: MutationObserver;
  private press: Press | null = null;
  private timer = 0;
  private edge: HTMLElement | null = null;
  private readonly controls: MutationObserver;

  constructor(
    private readonly view: DrawingView,
    private readonly settings: () => Drawing,
    private readonly hasMenu: () => boolean,
    private readonly open: () => void,
  ) {
    this.api = view.excalidrawAPI as Api;
    this.win = view.containerEl.win;
    const host = view.contentEl;
    if (this.win.getComputedStyle(host).position === "static") host.addClass("pen-radial-menu-host");
    this.layer = host.createDiv({ cls: "pen-radial-menu-edge-layer" });
    host.addEventListener("pointerdown", this.down, true);
    this.canvas = view.containerEl.querySelector<HTMLElement>(".excalidraw");
    this.observer = new MutationObserver(() => this.tint());
    if (this.canvas) this.observer.observe(this.canvas, { attributes: true, attributeFilter: ["class", "style"] });
    // Excalidraw adds and removes its own controls as the tool, the selection and the size change. No timer is needed for that.
    this.controls = new MutationObserver(() => this.place());
    if (this.canvas) this.controls.observe(this.canvas, { childList: true, subtree: true });
    this.refresh();
  }

  get alive(): boolean {
    return this.layer.isConnected && this.view.excalidrawAPI === this.api;
  }

  destroy(): void {
    this.stop();
    this.observer.disconnect();
    this.controls.disconnect();
    this.view.contentEl.removeEventListener("pointerdown", this.down, true);
    this.view.contentEl.removeClass("pen-radial-menu-host");
    this.layer.remove();
  }

  refresh(): void {
    this.layer.empty();
    this.edge = null;
    const { button, buttonEdge, buttonAt } = this.settings();
    if (!button) return;
    const el = this.layer.createEl("button", { cls: "pen-radial-menu-edge clickable-icon", attr: { type: "button", "aria-label": t("openMenu"), "data-edge": buttonEdge } });
    el.setCssProps({ "--prm-at": `${buttonAt}%` });
    setIcon(el, "circle-dot");
    // The drawing keeps its focus, tool and selection.
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    el.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      e.preventDefault();
    });
    el.addEventListener("click", () => this.open());
    this.edge = el;
    this.tint();
    this.place();
  }

  /** Slides the button along the edge, as little as possible, so that it does not cover the controls of Excalidraw. */
  private place(): void {
    const el = this.edge;
    if (!el || !this.canvas) return;
    const host = this.layer.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    if (!host.height || !own.height) return;
    const gap = 4;
    const want = (host.height * this.settings().buttonAt) / 100;
    const taken = this.canvas
      .findAll(".Island, button")
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width && r.height && r.left < own.right && r.right > own.left)
      .map((r): Point => [r.top - host.top, r.bottom - host.top]);
    const isFree = (y: number): boolean => taken.every(([top, bottom]) => y + own.height <= top || y >= bottom);
    const spots = taken.flatMap(([top, bottom]) => [top - own.height - gap, bottom + gap]).filter((y) => y >= 0 && y + own.height <= host.height && isFree(y));
    spots.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
    el.setCssProps({ "--prm-at": isFree(want) || !spots.length ? `${this.settings().buttonAt}%` : `${Math.round(spots[0]!)}px` });
  }

  private tint(): void {
    if (!this.canvas) return;
    const style = this.win.getComputedStyle(this.canvas);
    this.layer.setCssProps({ "--prm-bg": style.getPropertyValue("--island-bg-color").trim(), "--prm-text": style.getPropertyValue("--text-primary-color").trim() });
  }

  /**
   * Other pen plugins may watch the same stroke. The one that acts on it writes `<pointerId>:<name>` here,
   * and the others leave that stroke alone. The mark is cleared when the same pointer comes down again.
   */
  private get mark(): string {
    return this.view.containerEl.dataset.penStroke ?? "";
  }

  private stop(): void {
    this.press = null;
    this.win.clearTimeout(this.timer);
    for (const type of MOVES) this.win.removeEventListener(type, this.move, true);
  }

  private wait(ms: number): void {
    this.win.clearTimeout(this.timer);
    this.timer = this.win.setTimeout(() => this.check(), ms);
  }

  private readonly down = (e: PointerEvent): void => {
    if (!(e.target as HTMLElement | null)?.closest?.(".excalidraw__canvas")) return;
    if (this.mark.startsWith(`${e.pointerId}:`)) delete this.view.containerEl.dataset.penStroke;
    // A second finger makes it a gesture, not a long press.
    const second = this.press !== null && this.press.id !== e.pointerId;
    this.stop();
    if (second) return;
    const { hold, holdTime } = this.settings();
    const s = this.api.getAppState();
    // Button 5 is the eraser end of a pen.
    const tool = e.button === 5 ? "eraser" : s.activeTool.type;
    if (!hold || s.viewModeEnabled || (e.button !== 0 && e.button !== 5)) return;
    const touch = e.pointerType === "touch";
    if (touch && s.penMode) return;
    const zoom = s.zoom.value;
    if (tool !== "freedraw") {
      // A finger already has a long press of its own in Excalidraw.
      if (!["selection", "lasso", "eraser"].includes(tool) || touch || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
      const p: Point = [(e.clientX - s.offsetLeft) / zoom - s.scrollX, (e.clientY - s.offsetTop) / zoom - s.scrollY];
      const elements = this.api.getSceneElements();
      const picked = tool === "eraser" ? [] : elements.filter((x) => s.selectedElementIds[x.id]).map(boxOf);
      if (picked.length) {
        const all: Box = { left: Math.min(...picked.map((b) => b.left)), top: Math.min(...picked.map((b) => b.top)), right: Math.max(...picked.map((b) => b.right)), bottom: Math.max(...picked.map((b) => b.bottom)) };
        if (distanceToBox(p, all) < NEAR_SELECTION / zoom) return;
      }
      if (elements.some((x) => isGrabbable(x, p, NEAR_ELEMENT / zoom))) return;
    }
    this.press = { id: e.pointerId, type: e.pointerType, tool, start: [e.clientX, e.clientY], since: e.timeStamp };
    for (const type of MOVES) this.win.addEventListener(type, this.move, true);
    this.wait(holdTime);
  };

  private readonly move = (e: PointerEvent): void => {
    const { press } = this;
    if (!press || e.pointerId !== press.id) return;
    const far = this.settings().holdMove;
    // Once the pen has moved, this stroke is a drawing and never opens the menu.
    if (e.type !== "pointermove" || Math.abs(e.clientX - press.start[0]) > far || Math.abs(e.clientY - press.start[1]) > far) this.stop();
  };

  private check(): void {
    const { press } = this;
    if (!press) return;
    if (this.mark.startsWith(`${press.id}:`) || !this.hasMenu() || this.layer.doc.querySelector(".pen-radial-menu")) return this.stop();
    const left = this.settings().holdTime - (this.win.performance.now() - press.since);
    if (left > 4) return this.wait(Math.max(20, left));
    const ink = this.api.getAppState().newElement;
    if (press.tool === "freedraw" && ink?.type !== "freedraw") return this.stop();
    this.view.containerEl.dataset.penStroke = `${press.id}:menu`;
    this.stop();
    if (press.tool === "freedraw") {
      // Take back the dot that the resting pen has left, without a trace in the undo history.
      this.api.updateScene({ elements: this.api.getSceneElementsIncludingDeleted().filter((x) => x.id !== ink?.id), appState: { newElement: null }, forceFlushSync: true });
    } else {
      // Excalidraw is told that the pen was lifted here, so that no selection frame or eraser trail goes on under the menu.
      const [clientX, clientY] = press.start;
      this.win.dispatchEvent(new PointerEvent("pointerup", { pointerId: press.id, pointerType: press.type, clientX, clientY, bubbles: true }));
    }
    this.open();
  }
}
