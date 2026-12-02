"use client";

import { useSyncExternalStore } from "react";
import { MIN_BLOCK_MINUTES, RESIZE_SNAP_MINUTES, snapMinutes } from "@/lib/blocks";
import { pinching } from "./pinchZoom";
import { haptic } from "./haptics";

/**
 * Dragging work onto the calendar, moving it, and resizing it: with a mouse, a
 * finger or a pen, through one set of pointer events.
 *
 * A mouse starts a drag once it moves a few pixels, so a plain click still opens
 * things. A finger has to hold still for a moment first (a long press, as in
 * Google Calendar's app), so swiping still scrolls the list and the page. Resize
 * handles start straight away, since they never scroll anything.
 *
 * While a drag is under way it lives here, where any part of the screen can read
 * it: the calendar draws where the block would land, free gaps light up, the
 * to-do list shows it can take scheduled work back, and the phone's to-do sheet
 * gets out of the way.
 *
 * The calendar's day columns describe themselves with data attributes, so this
 * file can work out the time under the pointer without knowing how they are drawn:
 * data-drop-day (the day's midnight, in ms), data-drop-min and data-drop-max (the
 * first and last minute shown), data-drop-top (px above the first minute) and
 * data-drop-ppm (px per minute). The to-do list marks itself data-drop-list, and a
 * day in the month view data-drop-date (its midnight, in ms): work dropped there
 * goes into that day's first free time.
 */

export type DragKind = "new" | "move" | "resize";

export interface DragPayload {
  /** new: a task from the list. move / resize: a block already on the calendar, or an event. */
  kind: DragKind;
  taskId: string | null;
  blockId: string | null;
  /** Set when an event from a calendar (or a weekly time) is being moved rather than scheduled work. */
  eventId?: string;
  title: string;
  /** How long the block is (or will be). */
  minutes: number;
  /** Minutes between the top of the block and where it was grabbed, so it doesn't jump. */
  grab: number;
  /** When the block starts (ms), for resizing. */
  start?: number;
  color: string;
  /** The size of what was picked up, and where on it (px), so the ghost starts out the same. */
  source?: { width: number; height: number; grabX: number; grabY: number };
}

/** Where a drag would land. Minutes count from the day's midnight. */
export type DropTarget =
  | { kind: "grid"; dayStart: number; startMinute: number; endMinute: number }
  | { kind: "date"; dayStart: number }
  | { kind: "list" };

export interface PlanDrag extends DragPayload {
  x: number;
  y: number;
  target: DropTarget | null;
  touch: boolean;
  /**
   * Whether it has been carried out of the list it was picked up from (and it
   * stays true): the phone's planner across the top folds away then, so the
   * whole day shows (PlannerPanel).
   */
  away: boolean;
  /** Whether the pointer is over the to-do list (the planner), where a new task would go back. */
  overList: boolean;
}

/**
 * Phones: holding a dragged item this close to the left or right edge of the
 * screen turns the calendar to the previous or next day (CalendarView listens
 * for this event), first after a short hold, then again while it's held.
 */
export const PLAN_DRAG_EDGE_EVENT = "plan-drag-edge";
const EDGE_PX = 28;
const EDGE_FIRST_MS = 550;
const EDGE_AGAIN_MS = 900;

/** How far a mouse moves before a press becomes a drag. */
const MOUSE_SLOP = 5;
/** How long a finger holds still before a press becomes a drag, and how far it may wander meanwhile. */
const LONG_PRESS_MS = 350;
/** Resizing from an event's bottom edge takes a longer, deliberate hold on a phone, so a swipe or scroll that starts there never catches it. */
export const RESIZE_HOLD_MS = 600;
const TOUCH_SLOP = 10;

let current: PlanDrag | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Whether something is being dragged right now, for code outside React. */
export function planDragActive(): boolean {
  return current !== null;
}

export function usePlanDrag(): PlanDrag | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}

/**
 * Where the pointer would drop the payload, if anywhere. It looks through anything
 * floating on top (a message, a badge) to the calendar or list underneath.
 */
function targetAt(x: number, y: number, d: DragPayload): DropTarget | null {
  let hit: HTMLElement | null = null;
  for (const el of document.elementsFromPoint(x, y)) {
    hit = el.closest<HTMLElement>("[data-drop-day],[data-drop-date],[data-drop-list]");
    if (hit) break;
  }
  // Resizing only ever changes the block's own day.
  const col =
    d.kind === "resize" && d.start !== undefined
      ? document.querySelector<HTMLElement>(`[data-drop-day="${new Date(d.start).setHours(0, 0, 0, 0)}"]`)
      : hit?.dataset.dropDay !== undefined
        ? hit
        : null;
  if (!col) {
    if (hit?.dataset.dropDate !== undefined && d.kind !== "resize") return { kind: "date", dayStart: Number(hit.dataset.dropDate) };
    // Only scheduled work can go back on the to-do list; an event has nowhere to go there.
    return hit?.dataset.dropList !== undefined && d.kind === "move" && d.blockId ? { kind: "list" } : null;
  }

  const dayStart = Number(col.dataset.dropDay);
  const min = Number(col.dataset.dropMin);
  const max = Number(col.dataset.dropMax);
  const top = Number(col.dataset.dropTop);
  const ppm = Number(col.dataset.dropPpm);
  const minute = min + (y - col.getBoundingClientRect().top - top) / ppm;

  if (d.kind === "resize" && d.start !== undefined) {
    const startMinute = Math.round((d.start - dayStart) / 60_000);
    // The end moves as far as the pointer does, wherever on the edge it was grabbed, in
    // five-minute steps, down to the shortest block.
    const endMinute = Math.min(24 * 60, Math.max(startMinute + MIN_BLOCK_MINUTES, snapMinutes(minute - d.grab + d.minutes, RESIZE_SNAP_MINUTES)));
    return { kind: "grid", dayStart, startMinute, endMinute };
  }
  const latest = Math.max(min, max - Math.min(d.minutes, 60));
  const startMinute = Math.min(latest, Math.max(min, snapMinutes(minute - d.grab)));
  return { kind: "grid", dayStart, startMinute, endMinute: startMinute + d.minutes };
}

/**
 * Pages scroll by themselves when a drag nears the top or bottom of the screen.
 * `minY` and `maxY` are as far up and down as the pointer has been: a drag that
 * starts near an edge (a block's bottom edge just above the to-do sheet, say)
 * only scrolls once it heads further toward that edge.
 */
function edgeSpeed(y: number, minY: number, maxY: number): number {
  const headroom = 16;
  // Below the sticky header.
  const top = Math.min(88, maxY - headroom);
  // Phones and tablets keep the to-do sheet and the bottom bar down there.
  const from = Math.max(window.innerHeight - (window.innerWidth < 1024 ? 170 : 72), minY + headroom);
  if (y < top) return -Math.ceil(((top - y) / top) * 18);
  if (y > from) return Math.ceil(((y - from) / (window.innerHeight - from)) * 18);
  return 0;
}

/** A box that scrolls by itself under a drag (the calendar's hours: data-drag-scroll), if the pointer is over it. */
function scrollerAt(x: number, y: number): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>("[data-drag-scroll]")) {
    const r = el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top - 80 && y <= r.bottom + 80) return el;
  }
  return null;
}

/** How fast to scroll a box: faster the closer the pointer gets to (or past) its top or bottom edge. */
function boxSpeed(y: number, top: number, bottom: number, minY: number, maxY: number): number {
  const zone = 56;
  const headroom = 16;
  // As with the page: a drag that starts near an edge scrolls only once it heads that way.
  const upper = Math.min(top + zone, maxY - headroom);
  const lower = Math.max(bottom - zone, minY + headroom);
  if (y < upper) return -Math.min(22, Math.ceil(((upper - y) / zone) * 14));
  if (y > lower) return Math.min(22, Math.ceil(((y - lower) / zone) * 14));
  return 0;
}

/**
 * Touch scrolling can only be stopped by a touchmove listener that isn't passive,
 * and only one that was there when the finger came down. Every drag source gets
 * one through this ref. It does nothing until a drag has started.
 */
function stopScroll(e: TouchEvent) {
  if (current) e.preventDefault();
}
export function dragSourceRef(el: HTMLElement | null) {
  if (!el) return;
  el.addEventListener("touchmove", stopScroll, { passive: false });
  return () => el.removeEventListener("touchmove", stopScroll);
}

/**
 * Start watching a press that may become a drag. `onDrop` runs if it is dropped
 * somewhere it can land; a press that never becomes a drag is left to act as a
 * click.
 */
export function beginPlanDrag(
  e: React.PointerEvent<HTMLElement>,
  payload: DragPayload,
  onDrop: (target: DropTarget) => void,
  opts: {
    /** Start on the first move, without the long press, even by touch. */
    immediate?: boolean;
    /** How long a finger holds still before it picks the item up. */
    holdMs?: number;
    /**
     * By touch, a move that's mostly sideways picks it up at once, no hold
     * needed: for the planner's cards, whose list only scrolls up and down, with
     * the calendar beside it. Up and down still scrolls. (Pair with
     * `touch-action: pan-y` on the element, so the browser leaves sideways moves alone.)
     */
    sideways?: boolean;
  } = {},
) {
  if (current || (e.pointerType === "mouse" && e.button !== 0)) return;
  const touch = e.pointerType !== "mouse";
  // While a finger holds it, before it's picked up, the item can show it's being pressed.
  const pressed = touch && !opts.immediate ? e.currentTarget : null;
  // The list it came from, to tell when it has been carried out of it.
  const fromList = e.currentTarget.closest<HTMLElement>("[data-drop-list]");
  let listBox: DOMRect | null = null;
  // Holding near the screen's side edge: which side, since when, and when it last turned the day.
  let edgeSide = 0;
  let edgeSince = 0;
  let edgeTurned = 0;
  pressed?.setAttribute("data-pressing", "");
  const pointerId = e.pointerId;
  const startX = e.clientX;
  const startY = e.clientY;
  let x = startX;
  let y = startY;
  let minY = startY;
  let maxY = startY;
  let active = false;
  let frame = 0;
  let pressTimer: ReturnType<typeof setTimeout> | null = null;

  const update = () => {
    if (!current) return;
    const away =
      current.away ||
      (listBox !== null && (y > listBox.bottom + 12 || y < listBox.top - 12 || x < listBox.left - 12 || x > listBox.right + 12));
    const overList = document.elementsFromPoint(x, y).some((el) => el.closest("[data-drop-list]"));
    current = { ...current, x, y, away, overList, target: targetAt(x, y, current) };
    emit();
  };

  // Phones: held at the screen's side edge over the calendar, turn the day (and keep turning while held).
  const edgeHold = (overCalendar: boolean) => {
    const side = overCalendar && window.innerWidth <= 820 && current?.kind !== "resize" ? (x < EDGE_PX ? -1 : x > window.innerWidth - EDGE_PX ? 1 : 0) : 0;
    if (side !== edgeSide) {
      edgeSide = side;
      edgeSince = performance.now();
      edgeTurned = 0;
      if (side) document.documentElement.dataset.planEdge = side < 0 ? "left" : "right";
      else delete document.documentElement.dataset.planEdge;
      return;
    }
    if (!side) return;
    const now = performance.now();
    if (edgeTurned ? now - edgeTurned >= EDGE_AGAIN_MS : now - edgeSince >= EDGE_FIRST_MS) {
      edgeTurned = now;
      window.dispatchEvent(new CustomEvent<number>(PLAN_DRAG_EDGE_EVENT, { detail: side }));
      if (touch) haptic(8);
    }
    // The day under the pointer may have just changed.
    update();
  };

  // While dragging near an edge, scroll (the calendar's hours, or the page) and keep
  // the drop time under the pointer.
  const tick = () => {
    if (!active) return;
    const box = scrollerAt(x, y);
    edgeHold(box !== null);
    if (box) {
      const r = box.getBoundingClientRect();
      const speed = boxSpeed(y, r.top, r.bottom, minY, maxY);
      if (speed) {
        box.scrollTop += speed;
        update();
      }
    } else {
      const speed = edgeSpeed(y, minY, maxY);
      if (speed) {
        window.scrollBy(0, speed);
        update();
      }
    }
    frame = requestAnimationFrame(tick);
  };

  const activate = () => {
    pressed?.removeAttribute("data-pressing");
    active = true;
    listBox = fromList?.getBoundingClientRect() ?? null;
    current = { ...payload, x, y, target: null, touch, away: false, overList: true };
    current = { ...current, target: targetAt(x, y, current) };
    document.documentElement.classList.add("plan-dragging");
    // Felt as well as seen: a buzz on Android, a tick on iPhone (haptics.ts).
    if (touch) haptic(12);
    emit();
    frame = requestAnimationFrame(tick);
  };

  // A second finger before the long press completes makes it a pinch (pinchZoom.ts), not a drag.
  const onOtherDown = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId && !active) finish(false);
  };
  const finish = (drop: boolean) => {
    pressed?.removeAttribute("data-pressing");
    if (pressTimer) clearTimeout(pressTimer);
    window.removeEventListener("pointerdown", onOtherDown, true);
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("contextmenu", onContextMenu, true);
    if (!active) return;
    const target = current?.target ?? null;
    current = null;
    document.documentElement.classList.remove("plan-dragging");
    delete document.documentElement.dataset.planEdge;
    emit();
    // The release that ended a drag shouldn't also open whatever it ended on. That
    // click, when there is one, comes straight after the release; a later click is
    // a real one (Undo, say), so only the next moment is covered.
    const swallow = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 50);
    if (drop && target) onDrop(target);
  };

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    x = ev.clientX;
    y = ev.clientY;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    const moved = Math.hypot(x - startX, y - startY);
    if (!active) {
      if (touch && !opts.immediate) {
        const dx = Math.abs(x - startX);
        const dy = Math.abs(y - startY);
        // Sideways, toward the calendar (anything flatter than about 45°): pick it up now.
        if (opts.sideways && dx > TOUCH_SLOP && dx >= dy) {
          activate();
          update();
          return;
        }
        // Moving before the long press completes means the finger is scrolling.
        if (moved > TOUCH_SLOP) finish(false);
        return;
      }
      if (moved > (touch ? 2 : MOUSE_SLOP)) activate();
      return;
    }
    update();
  };
  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) finish(true);
  };
  const onCancel = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) finish(false);
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") finish(false);
  };
  // A long press would otherwise open the phone's own menu.
  const onContextMenu = (ev: Event) => {
    if (touch) ev.preventDefault();
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey);
  window.addEventListener("contextmenu", onContextMenu, true);
  if (touch && !opts.immediate) {
    window.addEventListener("pointerdown", onOtherDown, true);
    pressTimer = setTimeout(() => {
      if (pinching()) finish(false);
      else activate();
    }, opts.holdMs ?? LONG_PRESS_MS);
  }
}

/**
 * How a block is drawn on the hours, as in Google Calendar: exactly as tall as
 * its time, less a slim gap so back-to-back blocks stay apart, and never shorter
 * than one line of small text.
 */
export const BLOCK_TOP_GAP_PX = 1;
export const BLOCK_BOTTOM_GAP_PX = 1;
export const MIN_BLOCK_PX = 12;

/** Where a block starting `topPx` down the day and `spanPx` long is drawn. */
export function blockBox(topPx: number, spanPx: number): { top: number; height: number } {
  return { top: topPx + BLOCK_TOP_GAP_PX, height: Math.max(MIN_BLOCK_PX, spanPx - BLOCK_TOP_GAP_PX - BLOCK_BOTTOM_GAP_PX) };
}

/** How long, in ms, a block looks on the hours: a short one takes up its minimum height. */
export function drawnMs(ms: number, ppm: number): number {
  return Math.max(ms, ((MIN_BLOCK_PX + BLOCK_TOP_GAP_PX + BLOCK_BOTTOM_GAP_PX) / ppm) * 60_000);
}

/** The time a drop target starts, as a date. */
/** Where a time slot is on screen right now, as the calendar would draw a block there. */
export function slotRect(t: Extract<DropTarget, { kind: "grid" }>): { left: number; top: number; width: number; height: number; clipTop: number; clipBottom: number } | null {
  const col = document.querySelector<HTMLElement>(`[data-drop-day="${t.dayStart}"]`);
  if (!col) return null;
  const r = col.getBoundingClientRect();
  const min = Number(col.dataset.dropMin);
  const ppm = Number(col.dataset.dropPpm);
  // Blocks sit inside the column's border, 5px from each side, drawn as on the calendar (blockBox).
  const box = blockBox((t.startMinute - min) * ppm, (t.endMinute - t.startMinute) * ppm);
  const top = r.top + col.clientTop + Number(col.dataset.dropTop) + box.top;
  const height = box.height;
  // The hours scroll inside a frame; the part of the block outside it is hidden, as on the calendar.
  const frame = col.closest<HTMLElement>("[data-drag-scroll]")?.getBoundingClientRect();
  return {
    left: r.left + col.clientLeft + 5,
    top,
    width: col.clientWidth - 10,
    height,
    clipTop: frame ? Math.max(0, frame.top - top) : 0,
    clipBottom: frame ? Math.max(0, top + height - frame.bottom) : 0,
  };
}

/**
 * Where the dragged block is drawn while it's over the calendar: in the drop
 * column, its real size, but following the pointer smoothly rather than jumping
 * from one snapped time to the next (as in Google Calendar). The snapped slot it
 * will land in is shown separately (slotRect).
 */
export function glideRect(d: PlanDrag, t: Extract<DropTarget, { kind: "grid" }>): ReturnType<typeof slotRect> {
  const slot = slotRect(t);
  const col = document.querySelector<HTMLElement>(`[data-drop-day="${t.dayStart}"]`);
  if (!slot || !col || d.kind === "resize") return slot;
  const r = col.getBoundingClientRect();
  const min = Number(col.dataset.dropMin);
  const max = Number(col.dataset.dropMax);
  const ppm = Number(col.dataset.dropPpm);
  const origin = r.top + col.clientTop + Number(col.dataset.dropTop);
  // The same bounds the drop itself keeps to (targetAt), without the snapping.
  const latest = Math.max(min, max - Math.min(d.minutes, 60));
  const start = Math.min(latest, Math.max(min, min + (d.y - origin) / ppm - d.grab));
  const box = blockBox((start - min) * ppm, (t.endMinute - t.startMinute) * ppm);
  const top = origin + box.top;
  const frame = col.closest<HTMLElement>("[data-drag-scroll]")?.getBoundingClientRect();
  return {
    ...slot,
    top,
    clipTop: frame ? Math.max(0, frame.top - top) : 0,
    clipBottom: frame ? Math.max(0, top + slot.height - frame.bottom) : 0,
  };
}

export function targetStart(t: Extract<DropTarget, { kind: "grid" }>): Date {
  const d = new Date(t.dayStart);
  d.setMinutes(t.startMinute);
  return d;
}

/** The time a drop target ends, as a date. */
export function targetEnd(t: Extract<DropTarget, { kind: "grid" }>): Date {
  const d = new Date(t.dayStart);
  d.setMinutes(t.endMinute);
  return d;
}

