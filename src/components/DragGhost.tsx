"use client";

import { useEffect, useReducer } from "react";
import { createPortal } from "react-dom";
import { clock } from "@/lib/ui";
import { glideRect, slotRect, targetStart, usePlanDrag } from "./planDrag";
import { useApp } from "./context";

/**
 * What is being dragged. It starts out the size of what was picked up (a planner
 * card, or a block on the calendar) and follows the pointer, held where it was
 * grabbed. Over the calendar it takes the block's real size and keeps gliding
 * with the pointer (it never jumps from time to time), while a dashed outline
 * shows the snapped slot it will land in and its label says that time. On a
 * touch screen it floats above the finger, so the finger doesn't hide it.
 */
export function DragGhost() {
  const drag = usePlanDrag();
  const { ws } = useApp();
  const look = ws.colors.planned === "soft" ? undefined : ws.colors.planned;
  // Scrolling the hours by hand moves the slot under the ghost.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const dragging = Boolean(drag);
  useEffect(() => {
    if (!dragging) return;
    window.addEventListener("scroll", rerender, true);
    return () => window.removeEventListener("scroll", rerender, true);
  }, [dragging]);

  if (!drag || drag.kind === "resize") return null;
  const target = drag.target;
  const slot = target?.kind === "grid" ? slotRect(target) : null;
  // Moving or scheduling: the block follows the pointer; resizing has no ghost.
  const glide = target?.kind === "grid" ? glideRect(drag, target) : null;
  const clip = (r: { clipTop: number; clipBottom: number }) => (r.clipTop || r.clipBottom ? `inset(${r.clipTop}px 0 ${r.clipBottom}px 0 round 7px)` : undefined);

  let style: React.CSSProperties;
  let note: string;
  if (slot && glide && target?.kind === "grid") {
    const start = targetStart(target);
    style = { left: glide.left, top: glide.top, width: glide.width, height: glide.height, clipPath: clip(glide) };
    // A short block has room for its start beside the title, as on the calendar.
    note = slot.height < 40 ? clock(start) : `${clock(start)} – ${clock(new Date(start.getTime() + drag.minutes * 60_000))}`;
  } else {
    const src = drag.source ?? { width: 228, height: 52, grabX: -14, grabY: -10 };
    style = drag.touch
      ? { left: drag.x - src.width / 2, top: drag.y - src.height - 16, width: src.width, height: src.height }
      : { left: drag.x - src.grabX, top: drag.y - src.grabY, width: src.width, height: src.height };
    note = target?.kind === "list" ? "Drop to take it off the calendar" : target?.kind === "date" ? "Drop to put it in that day's free time" : `${drag.minutes} min`;
  }

  return createPortal(
    <>
    {/* Where it will land: the snapped slot, outlined, gliding from time to time. */}
    {slot ? <div className="ss-ghost-slot" style={{ left: slot.left, top: slot.top, width: slot.width, height: slot.height, clipPath: clip(slot) }} aria-hidden /> : null}
    <div
      className="ss-ghost"
      style={{ ...style, "--gc": drag.color } as React.CSSProperties}
      data-slot={slot ? true : undefined}
      data-event={drag.eventId ? true : undefined}
      // Planned work keeps its look (Settings → Appearance) while it's dragged.
      data-look={look}
      data-compact={(slot && slot.height < 40) || undefined}
      data-tiny={(slot && slot.height < 20) || undefined}
      aria-hidden
    >
      <strong>{drag.title}</strong>
      <span>{note}</span>
    </div>
    </>,
    document.body,
  );
}
