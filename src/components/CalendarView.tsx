"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { seriesKey } from "@/lib/eventColors";
import { deepColor, inkFor } from "@/lib/themes";
import { layoutStack } from "@/lib/layout";
import type { CalEvent, FeedConfig, ScheduledBlock, Task } from "@/lib/types";
import { clock, dayKey } from "@/lib/ui";
import { useApp, useIsPhone } from "./context";
import { useDaySwipe } from "./daySwipe";
import { readHourPx, usePinchZoom } from "./pinchZoom";
import { DragGhost } from "./DragGhost";
import { OpenPlannerButton, PlannerPanel } from "./PlannerPanel";
import { beginPlanDrag, blockBox, dragSourceRef, drawnMs, RESIZE_HOLD_MS, targetStart, usePlanDrag, type DropTarget, PLAN_DRAG_EDGE_EVENT } from "./planDrag";
import { SsIcon } from "./SsIcon";

/** The calendar's week starts on Sunday, the day for planning the week ahead. */
const WEEK = { weekStartsOn: 0 } as const;
const MIN = 60_000;
/** Phones and narrow windows get the prototype's phone layout below this width. */
const PHONE_QUERY = "(max-width: 820px)";

/** Time the student set aside, ready to draw. */
export interface CalBlock {
  id: string;
  block: ScheduledBlock;
  /** The work it is for. Null for set-aside time that isn't for a task. */
  task: Task | null;
  title: string;
  start: Date;
  end: Date;
  minutes: number;
}

/** The prototype's three kinds of event, each with its own colour, plus work you scheduled. */
type Kind = "work" | "school" | "personal";

const WORKISH = /\b(work|shift|job|office|meeting|stand-?up|client|sync|interview)\b/i;

/**
 * Which kind an event is: anything from a class or a school calendar is School;
 * weekly busy times (a job, practice) are Work; events on a personal calendar
 * are Personal, unless they read like work ("Work", "Shift at the bookstore").
 */
function eventKind(e: CalEvent, feedById: Map<string, FeedConfig>): Kind {
  if (e.courseId || e.kind === "class" || e.kind === "exam") return "school";
  if (e.source === "weekly") return "work";
  const feed = e.feedId ? feedById.get(e.feedId) : undefined;
  if (feed?.role === "school") return "school";
  return WORKISH.test(e.title) || (feed && WORKISH.test(feed.name)) ? "work" : "personal";
}

/** Clicking empty time on the calendar starts something on the half hour, as Google Calendar does. */
const SLOT_MIN = 30;

/** "9:00 – 10:00", the prototype's way of writing a time range. */
function shortRange(start: Date, end: Date): string {
  return `${format(start, "h:mm")} – ${format(end, "h:mm")}`;
}

/** Events, set-aside time and what's due, grouped for quick lookup by day. */
function useCalendarData() {
  const { model, ws } = useApp();
  return useMemo(() => {
    const byId = new Map(model.tasks.map((t) => [t.id, t]));
    const blocksByDay = new Map<string, CalBlock[]>();
    for (const block of ws.blocks) {
      const task = block.taskId ? (byId.get(block.taskId) ?? null) : null;
      // Time for work that has gone (its calendar removed, its class hidden) isn't shown.
      if (block.taskId && !task) continue;
      const start = new Date(block.start);
      const end = new Date(block.end);
      const item: CalBlock = { id: block.id, block, task, title: task?.title ?? block.title, start, end, minutes: Math.round((end.getTime() - start.getTime()) / MIN) };
      const k = dayKey(start);
      blocksByDay.set(k, [...(blocksByDay.get(k) ?? []), item]);
    }
    return { events: model.events, blocksByDay, byId };
  }, [model, ws.blocks]);
}
type CalData = ReturnType<typeof useCalendarData>;

/** The calendar page: the planner on the left, the calendar on the right. */
export function CalendarView() {
  const { calMode, setCalMode, calCursor, setCalCursor, calSidebar: panelOpen, setCalSidebar: setPanelOpen, setSettingsPanel, plannerPhone } = useApp();
  const phone = useNarrow();
  const tiny = useTiny();
  const data = useCalendarData();
  const today = new Date();

  // Phones: the open planner drops down across the top (the calendar keeps the full width
  // below it) or, if chosen in Settings → Appearance, sits down the left beside one day.
  const beside = phone && panelOpen && plannerPhone === "left";
  // Phones: the week shows three days at a time, or one beside the planner.
  const days = useMemo(() => {
    if (calMode === "day") return [startOfDay(calCursor)];
    if (phone) return Array.from({ length: beside ? 1 : 3 }, (_, i) => addDays(startOfDay(calCursor), i));
    // The whole week, Sunday to Saturday.
    return eachDayOfInterval({ start: startOfWeek(calCursor, WEEK), end: endOfWeek(calCursor, WEEK) });
  }, [calMode, calCursor, phone, beside]);

  const step = (dir: number) => {
    if (calMode === "month") setCalCursor(addMonths(calCursor, dir));
    else if (calMode === "week" && !phone) setCalCursor(addWeeks(calCursor, dir));
    else setCalCursor(addDays(calCursor, dir));
  };
  const unit = calMode === "month" ? "month" : calMode === "week" && !phone ? "week" : "day";
  // Phones: swiping turns to the next or previous days, as many as are showing (as in Google Calendar's app).
  const swipe = (n: number) => setCalCursor(addDays(calCursor, n));
  // Phones: holding dragged work at the screen's edge turns the day (planDrag.ts), so it can be planned on another day.
  useEffect(() => {
    if (!phone || calMode === "month") return;
    const onEdge = (e: Event) => setCalCursor(addDays(calCursor, (e as CustomEvent<number>).detail));
    window.addEventListener(PLAN_DRAG_EDGE_EVENT, onEdge);
    return () => window.removeEventListener(PLAN_DRAG_EDGE_EVENT, onEdge);
  }, [phone, calMode, calCursor, setCalCursor]);

  // Phones: just the month (never the year), as Google Calendar's app does, and its short
  // name ("Nov") beside the open planner or on the narrowest phones. The dates already
  // show along the top.
  const month = tiny || beside ? "MMM" : "MMMM";
  const monthOnly = format(days[0], month);
  const fullTitle =
    calMode === "month"
      ? format(calCursor, "MMMM")
      : calMode === "day"
        ? format(calCursor, "EEE, MMMM d")
        : phone
          ? `${format(days[0], "MMMM d")}–${format(days[days.length - 1], "d")}`
          : `Week of ${format(startOfWeek(calCursor, WEEK), "MMMM d")}`;
  const title = phone ? monthOnly : fullTitle;

  return (
    <div className={`ss-calendar-page ${panelOpen ? "" : "ss-panel-closed"}`} data-planner={plannerPhone}>
      {panelOpen ? (
        <PlannerPanel
          onClose={() => {
            setPanelOpen(false);
          }}
        />
      ) : null}
      <section className="ss-calendar-area" aria-label="Calendar">
        <div className="ss-toolbar">
          <div className="ss-date-title">
            {!panelOpen ? (
              <OpenPlannerButton
                onClick={() => {
                  setPanelOpen(true);
                  if (phone) setCalMode("day");
                }}
              />
            ) : null}
            <div className="min-w-0">
              <h1 aria-live="polite" aria-label={fullTitle}>
                {title}
              </h1>
            </div>
          </div>
          {/* The key opens the colour settings, where the theme and each calendar's colour are chosen. */}
          <button type="button" className="ss-key" onClick={() => setSettingsPanel("colors")} title="Change colours" aria-label="Colour key: Work, School, Personal. Change colours">
            <span>
              <i className="ss-key-work" />
              Work
            </span>
            <span>
              <i className="ss-key-school" />
              School
            </span>
            <span>
              <i className="ss-key-personal" />
              Personal
            </span>
          </button>
          <div className="ss-controls">
            <button className="ss-today" onClick={() => setCalCursor(new Date())} aria-current={isSameDay(calCursor, today) ? "date" : undefined}>
              Today
            </button>
            {/* Phones: Google Calendar's small calendar with today's date, instead of the Today button. */}
            <button
              className="ss-today-mini"
              onClick={() => setCalCursor(new Date())}
              aria-label={`Go to today, ${format(today, "EEEE, MMMM d")}`}
              title="Today"
            >
              <span aria-hidden>{format(today, "d")}</span>
            </button>
            <div className="ss-arrows">
              <button aria-label={`Previous ${unit}`} onClick={() => step(-1)}>
                <SsIcon name="chevronLeft" />
              </button>
              <button aria-label={`Next ${unit}`} onClick={() => step(1)}>
                <SsIcon name="chevronRight" />
              </button>
            </div>
            <select
              aria-label="Calendar view"
              value={calMode}
              onChange={(e) => {
                const mode = e.target.value as typeof calMode;
                setCalMode(mode);
                if (mode === "month" && phone) setPanelOpen(false);
              }}
            >
              <option value="day">Day</option>
              <option value="week">Week</option>
              <option value="month">Month</option>
            </select>
          </div>
        </div>
        {calMode === "month" ? <MonthGrid data={data} /> : <TimeGrid days={days} data={data} dayView={calMode === "day"} onSwipe={phone ? swipe : null} />}
      </section>
      <DragGhost />
    </div>
  );
}

/** The narrowest phones (an iPhone SE's 320px), where even a month's full name is a squeeze. */
function useTiny(): boolean {
  const [tiny, setTiny] = useState(false);
  useLayoutEffect(() => {
    const q = window.matchMedia("(max-width: 360px)");
    const update = () => setTiny(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return tiny;
}

/** Whether the window is phone-sized, by the prototype's own breakpoint. */
function useNarrow(): boolean {
  const phone = useIsPhone();
  const [narrow, setNarrow] = useState(phone);
  useLayoutEffect(() => {
    const q = window.matchMedia(PHONE_QUERY);
    const update = () => setNarrow(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return narrow;
}

// ---------------------------------------------------------------------------
// Week and day: a time grid that fits the screen
// ---------------------------------------------------------------------------

type GridItem =
  | { kind: "event"; id: string; start: number; end: number; event: CalEvent }
  | { kind: "work"; id: string; start: number; end: number; item: CalBlock };

/**
 * How tall an hour is on a computer, at least: 48px, as in Google Calendar, so
 * most of a working day fits on screen. An hour shows a block's title and
 * time; a half hour, its title and time on one line.
 */
const HOUR_PX = 48;
/**
 * Events starting closer together than this (px) share columns, as in Google
 * Calendar: otherwise the later one would cover the earlier one's title and time.
 */
const SIDE_BY_SIDE_PX = 44;
const HOUR_PX_PHONE = 56;

/**
 * Days drawn off to each side of the ones showing on a phone, so sliding the
 * calendar shows them as it moves (daySwipe.ts): up to a week either way.
 */
const SWIPE_DAYS = 7;

function TimeGrid({ days, data, dayView, onSwipe }: { days: Date[]; data: CalData; dayView: boolean; onSwipe: ((days: number) => void) | null }) {
  const { ws, now, select, selected, setCalCursor, setCalMode, plan, model } = useApp();
  const drag = usePlanDrag();
  const scroller = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  // Swiping to other days keeps the hours where they were, as Google Calendar does.
  const keepScroll = useRef(false);
  const buffer = onSwipe ? SWIPE_DAYS : 0;
  useDaySwipe(frameRef, Boolean(onSwipe), buffer, (n) => {
    keepScroll.current = true;
    onSwipe?.(n);
  });
  // The days drawn: those showing, and on a phone a week either side of them.
  const drawn = useMemo(
    () => (buffer ? Array.from({ length: days.length + 2 * buffer }, (_, i) => addDays(startOfDay(days[0]), i - buffer)) : days),
    [days, buffer],
  );
  const [frame, setFrame] = useState({ height: 0, phone: false });
  // How tall an hour is after pinching it (pinchZoom.ts); until then, the default.
  const [pinchedHourPx, setPinchedHourPx] = useState<number | null>(readHourPx);
  // Where the pinch is, so the time under the fingers stays there as the hours resize.
  const pinchAnchor = useRef<{ minute: number; clientY: number } | null>(null);

  // The hours scroll inside the frame. Each is at least HOUR_PX tall, and they
  // stretch to fill the frame when the whole day fits.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => {
      setFrame({ height: el.clientHeight, phone: window.matchMedia(PHONE_QUERY).matches });
      // The rows above the hours (the days, all day) leave exactly the room the hours'
      // scroll bar takes, so their columns line up. That's 0 where scroll bars float
      // over the page (a Mac's usual setting), and the bar's width where they don't.
      frameRef.current?.style.setProperty("--ss-scrollbar", `${el.offsetWidth - el.clientWidth}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // A scroll bar can come or go as the content changes height, without the box resizing.
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);

  const columns = useMemo(
    () =>
      drawn.map((day, i) => {
        const shown = i >= buffer && i < buffer + days.length;
        const from = startOfDay(day).getTime();
        const to = addDays(startOfDay(day), 1).getTime();
        const items: GridItem[] = [];
        const allDay: CalEvent[] = [];
        for (const e of data.events) {
          const s = Date.parse(e.start);
          const en = Date.parse(e.end);
          if (en <= from || s >= to) continue;
          if (e.allDay) allDay.push(e);
          else items.push({ kind: "event", id: e.id, start: Math.max(s, from), end: Math.min(en, to), event: e });
        }
        for (const item of data.blocksByDay.get(dayKey(day)) ?? []) {
          items.push({ kind: "work", id: item.id, start: Math.max(item.start.getTime(), from), end: Math.min(item.end.getTime(), to), item });
        }
        const gaps = plan.days.find((d) => dayKey(d.date) === dayKey(day))?.gaps ?? [];
        return { day, from, items, allDay, gaps, shown };
      }),
    [drawn, buffer, days.length, data, plan.days],
  );
  const anyAllDay = columns.some((c) => c.shown && c.allDay.length > 0);

  // All 24 hours, every day, as Google Calendar shows them; the grid scrolls.
  // (Working hours only decide when work gets planned.)
  const startHour = 0;
  const endHour = 24;
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const height = frame.height;
  // Hours fill the frame when the whole day fits; pinching makes them taller, down to that.
  const fitPpm = height > 0 ? height / (hours.length * 60) : 0;
  const ppm = Math.max((pinchedHourPx ?? (frame.phone ? HOUR_PX_PHONE : HOUR_PX)) / 60, fitPpm);
  usePinchZoom(scroller, {
    hourPx: () => ppm * 60,
    minHourPx: () => fitPpm * 60,
    zoom: (hourPx, anchor) => {
      pinchAnchor.current = anchor;
      setPinchedHourPx(hourPx);
    },
  });
  // After a pinch redraws the hours, scroll so the pinched time is back under the fingers.
  useLayoutEffect(() => {
    const el = scroller.current;
    const a = pinchAnchor.current;
    if (!el || !a) return;
    pinchAnchor.current = null;
    const col = el.querySelector(".ss-day-column") as HTMLElement | null;
    if (!col) return;
    el.scrollTop += col.getBoundingClientRect().top + a.minute * ppm - a.clientY;
  }, [ppm]);
  const bodyHeight = hours.length * 60 * ppm;
  const y = (ms: number, from: number) => ((ms - from) / MIN - startHour * 60) * ppm;

  // Open on what matters: an hour before now when today is showing, otherwise the start of the working day.
  const firstDay = days[0]?.getTime() ?? 0;
  const showsToday = days.some((d) => isSameDay(d, now));
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || height === 0) return;
    if (keepScroll.current) {
      keepScroll.current = false;
      return;
    }
    const minute = showsToday ? now.getHours() * 60 + now.getMinutes() - 60 : ws.prefs.dayStart;
    el.scrollTop = Math.max(0, (minute - startHour * 60) * ppm);
    // Only when the days shown change or the frame first gets its size, not on every tick of the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstDay, days.length, height > 0]);

  // While a task is dragged, a red line marks when it's due (the calendar never greys out).
  // Overdue work has no deadline left to show: any time from now on is the time to do it.
  const draggedTask = drag && drag.kind !== "resize" && drag.taskId ? (data.byId.get(drag.taskId) ?? null) : null;
  const deadline = draggedTask?.dueAt && Date.parse(draggedTask.dueAt) > now.getTime() ? new Date(draggedTask.dueAt) : null;
  // Anything that has ended is faded.
  const nowMs = now.getTime();

  return (
    <div
      ref={frameRef}
      className={`ss-week ${dayView ? "ss-day-view" : ""}`}
      data-buffer={buffer || undefined}
      style={{ "--ss-days": days.length, "--ss-drawn": drawn.length, "--ss-buffer": buffer } as React.CSSProperties}
    >
      <div className="ss-week-row">
        {/* The corner over the hours stays empty: every time is the device's own. */}
        <div className="ss-day-head ss-time-head" aria-hidden />
        {columns.map((c) => (
          <button
            key={c.from}
            // Days off to the side are only there to slide in.
            inert={!c.shown}
            className="ss-day-head"
            data-today={isToday(c.day) || undefined}
            onClick={() => {
              setCalCursor(c.day);
              setCalMode("day");
            }}
            aria-label={`Open ${format(c.day, "EEEE, MMMM d")}`}
          >
            <span>{format(c.day, "EEE").toUpperCase()}</span>
            <strong>{format(c.day, "d")}</strong>
          </button>
        ))}
      </div>
      {anyAllDay ? (
        <div className="ss-week-row">
          <div className="ss-allday-gutter">ALL DAY</div>
          {columns.map((c) => (
            <div key={c.from} className="ss-allday" inert={!c.shown}>
              {c.allDay.map((e) => (
                <EventChip key={e.id} event={e} past={Date.parse(e.end) <= nowMs} />
              ))}
            </div>
          ))}
        </div>
      ) : null}
      {/* The drag scrolls this box when it nears the top or bottom (see planDrag.ts). */}
      <div className="ss-week-scroll" ref={scroller} data-drag-scroll>
        <div className="ss-week-body" style={{ height: bodyHeight }}>
          <div className="ss-time-column">
            {height > 0
              ? hours.map((h, i) => (
                  <span key={h} style={{ top: i * 60 * ppm }}>
                    {clock(new Date(2000, 0, 1, h)).toUpperCase()}
                  </span>
                ))
              : null}
          </div>
          {columns.map((c) => {
            // Overlaps as in Google Calendar: columns when they start close together, otherwise the later one on top.
            // A short block counts for as long as it looks, so one drawn into the next sits beside it, not over it.
            const placed = layoutStack(c.items, (i) => i.start, (i) => i.start + drawnMs(i.end - i.start, ppm), Math.ceil(SIDE_BY_SIDE_PX / ppm) * MIN);
            const preview = drag?.target?.kind === "grid" && drag.target.dayStart === c.from ? drag.target : null;
            const dayEnd = addDays(c.day, 1).getTime();
            // Where the dragged task's deadline falls in this day, for its red DUE line.
            const dueAt = deadline && isSameDay(deadline, c.day) ? Math.max(0, Math.min(bodyHeight, y(deadline.getTime(), c.from))) : null;
            const slot = selected?.kind === "slot" && selected.startMs >= c.from && selected.startMs < dayEnd ? selected : null;
            return (
              <div
                key={c.from}
                inert={!c.shown}
                className="ss-day-column"
                // Clicking empty time adds something there, as in Google Calendar: on the half
                // hour clicked, an hour long. Events and scheduled work handle their own clicks.
                onClick={(ev) => {
                  const target = ev.target as HTMLElement;
                  const hit = target.closest("button, [role='button'], a");
                  if (hit && !hit.classList.contains("ss-gap")) return;
                  // From the keyboard, a free-time button starts at its own start.
                  const keyed = ev.detail === 0 && hit?.getAttribute("data-start");
                  let startMs: number;
                  if (keyed) startMs = Number(keyed);
                  else {
                    const top = ev.currentTarget.getBoundingClientRect().top;
                    const minute = startHour * 60 + (ev.clientY - top) / ppm;
                    const snapped = Math.min(endHour * 60 - SLOT_MIN, Math.max(startHour * 60, Math.floor(minute / SLOT_MIN) * SLOT_MIN));
                    startMs = c.from + snapped * MIN;
                  }
                  select({ kind: "slot", startMs, minutes: slot?.minutes ?? 60 });
                }}
                // How the drag works out the time under the pointer (see planDrag.ts).
                data-drop-day={c.from}
                data-drop-min={startHour * 60}
                data-drop-max={endHour * 60}
                data-drop-top={0}
                data-drop-ppm={ppm}
              >
                {height > 0 ? (
                  <>
                    {hours.map((h, i) => (
                      <div key={h} className="ss-hour-line" style={{ top: i * 60 * ppm, height: 60 * ppm }} />
                    ))}
                    {/* Free time is empty, but tapping it offers the next tasks that fit. */}
                    {c.gaps.map((g) => {
                      const top = y(g.start.getTime(), c.from);
                      const h = y(g.end.getTime(), c.from) - top;
                      if (h < 8) return null;
                      return (
                        <button
                          key={g.start.getTime()}
                          className="ss-gap"
                          style={{ top, height: h }}
                          data-start={g.start.getTime()}
                          aria-label={`Free time, ${g.minutes} minutes. Open to add something here.`}
                          title="Free time. Click to add something here"
                        />
                      );
                    })}
                    {placed.map(({ item, left, leftPx, width, widthPx, z }) => {
                      const { top, height: h } = blockBox(y(item.start, c.from), y(item.end, c.from) - y(item.start, c.from));
                      // 5px in from the column's edges (where a dragged block lands too, see slotRect); where
                      // items meet, their page-coloured borders keep them apart.
                      const inL = left < 0.001 ? 5 : 0;
                      const inR = left + width > 0.999 ? 5 : 0;
                      const style: React.CSSProperties = {
                        top,
                        height: h,
                        left: `calc(${left * 100}% + ${leftPx + inL}px)`,
                        width: `calc(${width * 100}% + ${widthPx - inL - inR}px)`,
                        zIndex: z,
                      };
                      if (item.kind === "event")
                        return (
                          <GridEvent
                            key={item.id}
                            event={item.event}
                            style={style}
                            h={h}
                            ppm={ppm}
                            dragging={drag?.eventId === item.id}
                            passThrough={Boolean(drag) && drag?.eventId !== item.id}
                            past={item.end <= nowMs}
                          />
                        );
                      return (
                        <PlannedBlock
                          key={item.id}
                          item={item.item}
                          style={style}
                          h={h}
                          ppm={ppm}
                          dragging={drag?.blockId === item.id}
                          passThrough={Boolean(drag) && drag?.blockId !== item.id}
                          past={item.end <= nowMs}
                          course={item.item.task?.courseId ? model.courseById.get(item.item.task.courseId)?.code : undefined}
                        />
                      );
                    })}
                    {deadline && dueAt !== null && dueAt > 0 ? (
                      <div className="ss-deadline-line" style={{ top: dueAt }}>
                        <span>DUE {clock(deadline).toUpperCase()}</span>
                      </div>
                    ) : null}
                    {/* Moving work, the ghost itself settles into the slot (DragGhost.tsx); resizing draws it here. */}
                    {preview && drag?.kind === "resize" ? <DropPreview target={preview} title={drag.title} y={(m) => y(c.from + m * MIN, c.from)} /> : null}
                    {slot ? (
                      // The new item, before it has a name, as Google Calendar draws one.
                      <div
                        className="ss-draft"
                        aria-hidden
                        data-compact={slot.minutes * ppm < 42 || undefined}
                        data-tiny={slot.minutes * ppm < 22 || undefined}
                        style={blockBox(y(slot.startMs, c.from), slot.minutes * ppm)}
                      >
                        <b>(No title)</b>
                        <span>{shortRange(new Date(slot.startMs), new Date(slot.startMs + slot.minutes * MIN))}</span>
                      </div>
                    ) : null}
                    {isSameDay(c.day, now) && now.getHours() >= startHour && now.getHours() < endHour ? (
                      <div className="ss-now-line" style={{ top: y(now.getTime(), c.from) }}>
                        <i />
                        <span>{format(now, "h:mm")}</span>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * What to call an event: its own title, and which class it's for, by full name
 * when Schedule Smart knows it ("CS 142 · Intro to Programming"). An event named
 * just for its class ("CS 142") keeps that as its title, with the full name below.
 */
function useEventNames(e: CalEvent): { title: string; classLine: string | null } {
  const { model } = useApp();
  const course = e.courseId ? model.courseById.get(e.courseId) : undefined;
  if (!course) return { title: e.title, classLine: null };
  const full = course.title && course.title !== course.code ? course.title : null;
  if (e.title === course.code) return { title: e.title, classLine: full };
  return { title: e.title, classLine: full ? `${course.code} · ${full}` : course.code };
}

/** The colour of an event: its kind's, or one the student picked for it. */
/**
 * An event's colour: its own, if the student picked one; else its class's, or
 * its calendar's, if they picked those; else its kind's colour in the theme.
 */
function useEventLook(e: CalEvent): { kind: Kind; custom: string | null } {
  const { model, ws } = useApp();
  const custom =
    ws.eventColors[seriesKey(e.id)] ?? (e.courseId ? ws.courseEdits[e.courseId]?.color : undefined) ?? (e.feedId ? ws.colors.calendars[e.feedId] : undefined) ?? null;
  return { kind: eventKind(e, model.feedById), custom };
}

/** A colour of the student's own on an event, with text that reads on it. */
function evVars(custom: string | null): React.CSSProperties {
  return custom ? ({ "--ev": custom, "--ev-ink": inkFor(custom), "--ev-deep": deepColor(custom) } as React.CSSProperties) : {};
}

/**
 * An event from a calendar, or a weekly time. Drag it to move it, or its bottom
 * edge to change how long it is, as with scheduled work; with a keyboard, arrows
 * move it and Shift and arrows change its length. Calendars can't be changed from
 * here, so the move is Schedule Smart's own (see eventMoves.ts). All-day events
 * stay put.
 */
function GridEvent({
  event: e,
  style,
  h,
  ppm,
  dragging,
  passThrough,
  past,
}: {
  event: CalEvent;
  style: React.CSSProperties;
  h: number;
  ppm: number;
  dragging: boolean;
  passThrough: boolean;
  past: boolean;
}) {
  const { select, moveEvent, resizeEvent } = useApp();
  const { kind, custom } = useEventLook(e);
  const { title, classLine } = useEventNames(e);
  const start = new Date(e.start);
  const end = new Date(e.end);
  const minutes = Math.round((end.getTime() - start.getTime()) / MIN);
  // Lines of text that fit: the title, then the class (as many lines as are left), then the time if there's room.
  const fit = Math.floor((h - 8) / 15);
  const compact = fit < 2;
  const showTime = fit >= 3 || !classLine;
  const classLines = Math.max(1, fit - 1 - (showTime ? 1 : 0));
  const open = () => select({ kind: "event", id: e.id });
  const payload = { taskId: null, blockId: null, eventId: e.id, title: e.title, minutes, start: start.getTime(), color: custom ?? `var(--ss-${kind})` };
  return (
    <div
      role="button"
      tabIndex={0}
      ref={dragSourceRef}
      className={`ss-event ss-${kind} ss-movable ${e.busy ? "" : "ss-free"}`}
      data-custom={custom ? true : undefined}
      data-compact={h < 40 || undefined}
      data-tiny={h < 20 || undefined}
      data-past={past || undefined}
      data-picked={dragging || undefined}
      data-moved={e.original ? true : undefined}
      style={{ ...style, ...evVars(custom), pointerEvents: passThrough ? "none" : undefined } as React.CSSProperties}
      onClick={open}
      onPointerDown={(ev) => {
        if ((ev.target as HTMLElement).closest("[data-resize]")) return;
        const box = ev.currentTarget.getBoundingClientRect();
        const grab = Math.round((ev.clientY - box.top) / ppm);
        const source = { width: box.width, height: box.height, grabX: ev.clientX - box.left, grabY: ev.clientY - box.top };
        beginPlanDrag(ev, { kind: "move", grab, source, ...payload }, (target) => {
          if (target.kind === "grid") moveEvent(e.id, targetStart(target));
          // Onto a day in the month: the same time, that day.
          else if (target.kind === "date") moveEvent(e.id, new Date(target.dayStart + (start.getTime() - startOfDay(start).getTime())));
        });
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          open();
          return;
        }
        const stepBy = ev.key === "ArrowUp" ? -15 : ev.key === "ArrowDown" ? 15 : 0;
        if (!stepBy) return;
        ev.preventDefault();
        if (ev.shiftKey) resizeEvent(e.id, new Date(end.getTime() + stepBy * MIN));
        else moveEvent(e.id, new Date(start.getTime() + stepBy * MIN));
      }}
      aria-keyshortcuts="ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown"
      aria-label={`${title}${classLine ? `, ${classLine}` : ""}, ${shortRange(start, end)}${e.original ? ", moved here in Schedule Smart" : ""}. Open details, or drag to move it`}
      title={`${title}${classLine ? ` · ${classLine}` : ""} · ${shortRange(start, end)}. Drag to move it, or drag the bottom edge to change its length.`}
    >
      <strong>{title}</strong>
      {compact ? (
        // One line, as in Google Calendar: the title, then when it starts.
        <span>{clock(start)}</span>
      ) : (
        <>
          {classLine ? (
            <span className="ss-event-class" style={{ WebkitLineClamp: classLines }}>
              {classLine}
            </span>
          ) : null}
          {showTime ? <span>{shortRange(start, end)}</span> : null}
        </>
      )}
      <span
        data-resize
        aria-hidden
        className="ss-resize"
        onPointerDown={(ev) => {
          ev.stopPropagation();
          const top = ev.currentTarget.closest(".ss-event")!.getBoundingClientRect().top;
          beginPlanDrag(
            ev,
            { kind: "resize", grab: (ev.clientY - top) / ppm, ...payload },
            (target) => {
              if (target.kind === "grid") resizeEvent(e.id, new Date(targetStart(target).getTime() + (target.endMinute - target.startMinute) * MIN));
            },
            // With a mouse the edge resizes at once. A finger has to hold it a moment first,
            // so a swipe or scroll that starts on the edge never catches it.
            { immediate: ev.pointerType === "mouse", holdMs: RESIZE_HOLD_MS },
          );
        }}
      />
    </div>
  );
}

function EventChip({ event: e, past }: { event: CalEvent; past: boolean }) {
  const { select, moveEvent, model } = useApp();
  const course = e.courseId ? model.courseById.get(e.courseId) : undefined;
  const { kind, custom } = useEventLook(e);
  const start = new Date(e.start);
  return (
    <button
      ref={e.allDay ? undefined : dragSourceRef}
      className={`ss-month-event ss-${kind}`}
      data-custom={custom ? true : undefined}
      data-past={past || undefined}
      data-all-day={e.allDay || undefined}
      style={custom ? evVars(custom) : undefined}
      onClick={(ev) => {
        ev.stopPropagation();
        select({ kind: "event", id: e.id });
      }}
      // In the month, a timed event can be dragged to another day, at the same time.
      onPointerDown={
        e.allDay
          ? undefined
          : (ev) => {
              const box = ev.currentTarget.getBoundingClientRect();
              const minutes = Math.round((Date.parse(e.end) - start.getTime()) / MIN);
              beginPlanDrag(
                ev,
                {
                  kind: "move",
                  taskId: null,
                  blockId: null,
                  eventId: e.id,
                  title: e.title,
                  minutes,
                  grab: 0,
                  start: start.getTime(),
                  color: custom ?? `var(--ss-${kind})`,
                  source: { width: box.width, height: box.height, grabX: ev.clientX - box.left, grabY: ev.clientY - box.top },
                },
                (target) => {
                  if (target.kind === "date") moveEvent(e.id, new Date(target.dayStart + (start.getTime() - startOfDay(start).getTime())));
                },
              );
            }
      }
      title={course ? `${e.title} · ${course.code}${course.title !== course.code ? ` ${course.title}` : ""}` : e.title}
    >
      <i />
      {/* Timed events show their start, as in Google's month view: "7am", "9:30am". */}
      <span>
        {e.allDay ? null : <time>{format(start, start.getMinutes() ? "h:mmaaa" : "haaa")} </time>}
        {e.title}
        {course && e.title !== course.code ? <span className="ss-month-class"> · {course.code}</span> : null}
      </span>
    </button>
  );
}

/** Where dragged work would land, and the time it would take. */
function DropPreview({ target, title, y }: { target: Extract<DropTarget, { kind: "grid" }>; title: string; y: (minute: number) => number }) {
  const { top, height: h } = blockBox(y(target.startMinute), y(target.endMinute) - y(target.startMinute));
  const start = targetStart(target);
  const end = new Date(start.getTime() + (target.endMinute - target.startMinute) * MIN);
  return (
    <div className="ss-drop" style={{ top, height: h }} data-compact={h < 30 || undefined} data-tiny={h < 20 || undefined} aria-hidden>
      {h >= 30 ? <strong>{title}</strong> : null}
      {clock(start)} – {clock(end)}
    </div>
  );
}

/**
 * Time the student set aside, striped like the prototype's planned work. Drag it
 * to move it, drag its bottom edge to change its length, or drag it back onto the
 * planner to take it off. With a keyboard: arrows move it, Shift and arrows change
 * its length, Delete takes it off. Done work stays, ticked and faded.
 */
function PlannedBlock({
  item: cal,
  style,
  h,
  ppm,
  dragging,
  passThrough,
  past,
  course,
}: {
  item: CalBlock;
  style: React.CSSProperties;
  h: number;
  ppm: number;
  dragging: boolean;
  passThrough: boolean;
  past: boolean;
  course?: string;
}) {
  const { select, moveScheduled, resizeScheduled, unschedule, ws } = useApp();
  const { task, start, end, minutes, title } = cal;
  const done = Boolean(task?.done);
  // Time with no task behind it is an event the student added: it looks and opens like an event.
  const own = !task;
  const custom = own ? cal.block.color : null;
  const open = () => select(task ? { kind: "task", id: task.id } : { kind: "block", id: cal.id });
  const payload = { taskId: task?.id ?? null, blockId: cal.id, title, minutes, start: start.getTime(), color: own ? (custom ?? "var(--ss-personal)") : "var(--ss-planned)" };

  return (
    <div
      role="button"
      tabIndex={0}
      ref={dragSourceRef}
      onClick={open}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("[data-resize]")) return;
        // Where it was grabbed, in minutes from its top, so it doesn't jump under the pointer.
        const box = e.currentTarget.getBoundingClientRect();
        const grab = Math.round((e.clientY - box.top) / ppm);
        const source = { width: box.width, height: box.height, grabX: e.clientX - box.left, grabY: e.clientY - box.top };
        beginPlanDrag(e, { kind: "move", grab, source, ...payload }, (target) => {
          if (target.kind === "list") unschedule(cal.id);
          else if (target.kind === "grid") moveScheduled(cal.id, targetStart(target));
          // Onto a day in the month: the same time, that day.
          else moveScheduled(cal.id, new Date(target.dayStart + (start.getTime() - startOfDay(start).getTime())));
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
          return;
        }
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          unschedule(cal.id);
          return;
        }
        const stepBy = e.key === "ArrowUp" ? -15 : e.key === "ArrowDown" ? 15 : 0;
        if (!stepBy) return;
        e.preventDefault();
        if (e.shiftKey) resizeScheduled(cal.id, new Date(end.getTime() + stepBy * MIN));
        else moveScheduled(cal.id, new Date(start.getTime() + stepBy * MIN));
      }}
      aria-keyshortcuts="ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown Delete"
      className={`ss-event ${own ? "ss-personal" : "ss-planned"} ss-movable`}
      data-custom={custom ? true : undefined}
      data-done={done || undefined}
      data-picked={dragging || undefined}
      data-compact={h < 40 || undefined}
      data-tiny={h < 20 || undefined}
      data-past={past || undefined}
      // How planned work looks (Settings → Appearance); Soft, the default, needs none.
      data-look={own || ws.colors.planned === "soft" ? undefined : ws.colors.planned}
      style={{ ...style, ...evVars(custom), pointerEvents: passThrough ? "none" : undefined } as React.CSSProperties}
      title={`${title} · ${minutes} min. Drag to move, or drag the bottom edge to change its length.`}
      aria-label={`${own ? "Event" : "Scheduled"}: ${title}, ${clock(start)} – ${clock(end)}${done ? ", done" : ""}. Open details`}
    >
      <strong>
        {done ? (
          <span className="ss-event-check" aria-hidden>
            <SsIcon name="check" size={8} />
          </span>
        ) : null}
        {title}
      </strong>
      <span>{h >= 40 ? `${format(start, "h:mm")} · ${minutes} min${course ? ` · ${course}` : ""}` : clock(start)}</span>
      {/* The bottom edge changes how long it is. Fingers get it straight away; it never scrolls anything. */}
      <span
        data-resize
        aria-hidden
        className="ss-resize"
        // A tap here still opens the block; the click after a resize is swallowed by the drag.
        onPointerDown={(e) => {
          e.stopPropagation();
          const top = e.currentTarget.closest(".ss-event")!.getBoundingClientRect().top;
          beginPlanDrag(
            e,
            { kind: "resize", grab: (e.clientY - top) / ppm, ...payload },
            (target) => {
              if (target.kind === "grid") resizeScheduled(cal.id, new Date(targetStart(target).getTime() + (target.endMinute - target.startMinute) * MIN));
            },
            { immediate: e.pointerType === "mouse", holdMs: RESIZE_HOLD_MS },
          );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Month
// ---------------------------------------------------------------------------

function MonthGrid({ data }: { data: CalData }) {
  const { calCursor, setCalCursor, setCalMode, select, now } = useApp();
  const nowMs = now.getTime();
  // How many items a day square has room for: three. A busier day shows two and a
  // "+N more" line instead, so nothing is cut in half. On a phone each item is a thin
  // coloured bar (no words to squeeze in), and "+N" is short.
  const narrow = useNarrow();
  const fits = 3;
  const showing = (count: number) => (count <= fits ? count : 2);
  // The prototype's month starts on Sunday.
  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(startOfMonth(calCursor)), end: endOfWeek(endOfMonth(calCursor)) }),
    [calCursor],
  );
  type Entry = { key: string; sort: number; event?: CalEvent; block?: CalBlock };
  const entriesByDay = useMemo(() => {
    const m = new Map<string, Entry[]>();
    const add = (k: string, e: Entry) => m.set(k, [...(m.get(k) ?? []), e]);
    for (const e of data.events) add(dayKey(new Date(e.start)), { key: e.id, sort: e.allDay ? 0 : Date.parse(e.start), event: e });
    for (const [k, blocks] of data.blocksByDay) for (const b of blocks) add(k, { key: b.id, sort: b.start.getTime(), block: b });
    for (const list of m.values()) list.sort((a, b) => a.sort - b.sort);
    return m;
  }, [data]);

  return (
    <div className="ss-month">
      <div className="ss-month-weekdays">
        {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="ss-month-grid">
        {days.map((d) => {
          const k = dayKey(d);
          const inMonth = isSameMonth(d, calCursor);
          const entries = inMonth ? (entriesByDay.get(k) ?? []) : [];
          const from = startOfDay(d).getTime();
          return (
            <div
              key={k}
              role="button"
              tabIndex={0}
              className={`ss-month-cell ${inMonth ? "" : "ss-outside"}`}
              data-today={isToday(d) || undefined}
              data-drop-date={inMonth ? from : undefined}
              onClick={() => {
                setCalCursor(d);
                setCalMode("day");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setCalCursor(d);
                  setCalMode("day");
                }
              }}
              aria-label={`${format(d, "EEEE, MMMM d")}${entries.length ? `, ${entries.length} on` : ""}. Open the day`}
            >
              <strong>{format(d, "d")}</strong>
              <div className="ss-month-events">
                {entries.slice(0, showing(entries.length)).map((en) =>
                  en.event ? (
                    <EventChip key={en.key} event={en.event} past={Date.parse(en.event.end) <= nowMs} />
                  ) : (
                    <button
                      key={en.key}
                      className={`ss-month-event ${en.block!.task ? "ss-planned" : "ss-personal"}`}
                      data-past={en.block!.end.getTime() <= nowMs || undefined}
                      data-custom={!en.block!.task && en.block!.block.color ? true : undefined}
                      style={!en.block!.task && en.block!.block.color ? evVars(en.block!.block.color) : undefined}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        select(en.block!.task ? { kind: "task", id: en.block!.task.id } : { kind: "block", id: en.block!.id });
                      }}
                      title={en.block!.title}
                    >
                      <i />
                      <span className={en.block?.task?.done ? "line-through" : ""}>{en.block!.title}</span>
                    </button>
                  ),
                )}
                {entries.length > fits ? (
                  <span className="ss-more-events">
                    +{entries.length - showing(entries.length)}
                    {narrow ? "" : " more"}
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
