"use client";

/**
 * Suggest: the first screen people see. One clear "Work on now" answer, then a
 * short list of what else to put on the calendar. They still place everything
 * themselves — the page only ranks and explains.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, format, isSameDay, startOfWeek } from "date-fns";
import { nextUpReason, pickNextUp, pickSuggestions, slotWhen, type NextUp } from "@/lib/nextUp";
import { lookAheadEnd, todoList, windowProgress } from "@/lib/todos";
import type { Task } from "@/lib/types";
import { readFirstAha, writeFirstAha, type FirstAha } from "./store";
import { useApp } from "./context";
import { SsIcon } from "./SsIcon";

/** The most Upcoming work rows ever shown (a tall screen); phones show the first few. */
const MAX_UPCOMING = 14;
const PHONE_UPCOMING = 7;
/** About how tall one Upcoming work row is (px), to work out how many fit. */
const ROW_PX = 64;

/**
 * How many Upcoming work rows to show. Side by side on a computer, as many as fit
 * the height of the left column (Work on now and Your week), and then the rows
 * share that height exactly (`fill`), so the two columns end level. Stacked (a
 * narrow window or a phone), a fixed handful.
 */
function useUpcomingFit(available: number, col: React.RefObject<HTMLDivElement | null>, list: React.RefObject<HTMLElement | null>) {
  const [fit, setFit] = useState<number | null>(null);
  useEffect(() => {
    const left = col.current;
    const right = list.current;
    if (!left || !right) return;
    const measure = () => {
      // Stacked: the column has no box of its own (display: contents).
      if (getComputedStyle(left).display === "contents") return setFit(null);
      const label = right.querySelector(".ss-suggest-label");
      const labelH = label ? label.getBoundingClientRect().height + 8 : 26;
      // (Less the list's 2px of border.)
      const room = left.getBoundingClientRect().height - labelH - 2;
      setFit(Math.max(3, Math.floor(room / ROW_PX)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(left);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [available, col, list]);
  const count = fit === null ? Math.min(available, PHONE_UPCOMING) : Math.min(available, fit);
  // Stretch the rows to the column's height only when there are enough of them to fill it.
  return { count, fill: fit !== null && available >= fit };
}

/** Work still to schedule, soonest-due first (same ranking as the calendar planner). */
function useUnscheduled(): Task[] {
  const { model, ws, now } = useApp();
  return useMemo(
    () =>
      todoList({
        tasks: model.tasks,
        blocks: ws.blocks,
        now,
        scope: "all",
        sort: "due",
        classOrder: [],
        policy: ws.unfinished,
        answers: ws.unfinishedAnswers,
      }),
    [model.tasks, ws.blocks, ws.unfinished, ws.unfinishedAnswers, now],
  );
}

export function SuggestionsPage() {
  const { plan, now, model, select, scheduleTask, setView, setCalMode, setCalCursor, ws } = useApp();
  const todos = useUnscheduled();
  const gaps = useMemo(() => plan.days.flatMap((d) => d.gaps), [plan.days]);
  const next = useMemo(() => pickNextUp(todos, gaps, now), [todos, gaps, now]);
  const more = useMemo(() => {
    const all = pickSuggestions(todos, gaps, now, MAX_UPCOMING + 1);
    return next ? all.filter((s) => s.task.id !== next.task.id).slice(0, MAX_UPCOMING) : all.slice(0, MAX_UPCOMING);
  }, [todos, gaps, now, next]);
  // On a computer, Upcoming work shows as many as fit beside the left column, so both end level.
  const colRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const shown = useUpcomingFit(more.length, colRef, listRef);

  const [aha, setAha] = useState<FirstAha>(() => readFirstAha());
  const demo = Boolean(ws.demo);

  const place = (item: NextUp, fromHero: boolean) => {
    if (!item.slot) return;
    scheduleTask(item.task, item.slot.start);
    if (aha === "ready") {
      writeFirstAha("won");
      setAha("won");
    }
    if (fromHero) {
      // Keep them on Suggest so the win lands here; Calendar is one tap away.
    }
  };

  const seeOnCalendar = (item: NextUp) => {
    if (item.slot) {
      setCalCursor(item.slot.start);
      setCalMode("day");
    }
    setView("calendar");
  };

  const dismissAha = () => {
    writeFirstAha(null);
    setAha(null);
  };

  return (
    <div className="ss-suggest-page">
      <header className="ss-tasks-header ss-suggest-head">
        <div>
          <h1>What to put on your schedule.</h1>
          <p>Ranked by what&apos;s due soonest and what fits your free gaps. You choose what to add.</p>
        </div>
        {next?.slot ? (
          <p className="ss-suggest-next">
            <SsIcon name="clock" size={14} /> Next free time <b>{format(next.slot.start, "EEE h:mm a")}</b>
          </p>
        ) : null}
      </header>

      {aha === "ready" && demo ? (
        <aside className="ss-suggest-coach" aria-live="polite">
          <SsIcon name="spark" size={18} />
          <div>
            <strong>Try your first win</strong>
            <p>You have free time coming up. Put the next task on your calendar in one tap — then you&apos;ll see it on Calendar.</p>
          </div>
        </aside>
      ) : null}

      {aha === "won" ? (
        <aside className="ss-suggest-win" aria-live="polite">
          <SsIcon name="check" size={18} />
          <div>
            <strong>It&apos;s on your calendar</strong>
            <p>That&apos;s the loop: Suggest ranks the work, you place it, Calendar holds the plan.</p>
          </div>
          <button type="button" className="ss-primary" onClick={() => { dismissAha(); setView("calendar"); }}>
            See it on Calendar
          </button>
          <button type="button" className="ss-suggest-dismiss" onClick={dismissAha} aria-label="Dismiss">
            <SsIcon name="x" size={16} />
          </button>
        </aside>
      ) : null}

      {/* The left column on a computer: the answer, then the week at a glance. */}
      <div ref={colRef} className="ss-suggest-col">
      {next ? (
        <section className="ss-suggest-now" aria-labelledby="suggest-now-title">
          <h2 className="ss-suggest-label" id="suggest-now-title">
            Work on now
          </h2>
          <div
            className="ss-suggest-hero"
            style={{ "--task": (next.task.courseId ? model.courseById.get(next.task.courseId)?.color : null) ?? "var(--ss-personal)" } as React.CSSProperties}
            data-aha={aha === "ready" ? "ready" : undefined}
          >
            <span className="ss-suggest-hero-eyebrow">
              <SsIcon name="spark" size={12} /> {next.task.courseId ? (model.courseById.get(next.task.courseId)?.code ?? "") : "Personal"}
            </span>
            <button type="button" className="ss-suggest-hero-task" onClick={() => select({ kind: "task", id: next.task.id })}>
              {next.task.title}
            </button>
            <p className="ss-suggest-hero-why">{nextUpReason(next, now)}</p>
            <div className="ss-suggest-hero-actions">
              {next.slot ? (
                <button
                  type="button"
                  className="ss-primary"
                  onClick={() => place(next, true)}
                  data-smart-event="next_up_placed"
                  aria-label={`Put ${next.task.title} on the calendar at ${slotWhen(next.slot.start, now)}`}
                >
                  <SsIcon name="calendar" size={16} />{" "}
                  {isSameDay(next.slot.start, now) ? `Put it on at ${slotWhen(next.slot.start, now)}` : `Put it on · ${slotWhen(next.slot.start, now)}`}
                </button>
              ) : (
                <button type="button" className="ss-primary" onClick={() => select({ kind: "task", id: next.task.id })}>
                  Pick a time
                </button>
              )}
              <button type="button" className="ss-suggest-secondary" onClick={() => seeOnCalendar(next)}>
                Open Calendar
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="ss-suggest-empty">
          <SsIcon name="check" size={22} />
          <h2>Nothing left to suggest</h2>
          <p>{todos.length === 0 ? "Everything due soon is already on your calendar — or you have no open work." : "No free gaps fit the work still on your list."}</p>
          <button type="button" className="ss-primary" onClick={() => setView("calendar")}>
            Open Calendar
          </button>
        </section>
      )}
      <WeekGlance />
      </div>

      {more.length > 0 ? (
        <section ref={listRef} className="ss-suggest-list" data-fill={shown.fill || undefined} aria-labelledby="suggest-more-title">
          <h2 className="ss-suggest-label" id="suggest-more-title">
            Upcoming work
          </h2>
          <ul>
            {more.slice(0, shown.count).map((item) => {
              const course = item.task.courseId ? model.courseById.get(item.task.courseId) : undefined;
              const when = item.slot ? slotWhen(item.slot.start, now) : null;
              return (
                <li
                  key={item.task.id}
                  className="ss-suggest-row"
                  style={{ "--task": course?.color ?? "var(--ss-personal)" } as React.CSSProperties}
                >
                  <button type="button" className="ss-suggest-row-main" onClick={() => select({ kind: "task", id: item.task.id })}>
                    <span className="ss-suggest-row-title">{item.task.title}</span>
                    <span className="ss-suggest-row-meta">
                      {course ? course.code : "Personal"} · {nextUpReason(item, now)}
                    </span>
                  </button>
                  {item.slot && when ? (
                    <button
                      type="button"
                      className="ss-suggest-row-place"
                      onClick={() => place(item, false)}
                      data-smart-event="suggestion_placed"
                      aria-label={`Put ${item.task.title} on the calendar at ${when}`}
                    >
                      <SsIcon name="calendar" size={14} /> {isSameDay(item.slot.start, now) ? `At ${when}` : when}
                    </button>
                  ) : (
                    <button type="button" className="ss-suggest-row-place ss-suggest-row-place-quiet" onClick={() => select({ kind: "task", id: item.task.id })}>
                      Pick a time
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <p className="ss-suggest-foot">
        <button type="button" className="ss-text-link" onClick={() => setView("tasks")}>
          See all tasks
        </button>
      </p>
    </div>
  );
}

/**
 * Beside the answer: the week at a glance. How much of what's due this week is
 * planned, as a bar, then Sunday to Saturday, each day with how many tasks are
 * planned on it as a small bar of its own (today marked, past days quiet).
 * Tapping a day opens it on the calendar.
 */
function WeekGlance() {
  const { model, ws, now, setView, setCalMode, setCalCursor } = useApp();
  const dayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const until = useMemo(() => lookAheadEnd("week", new Date(dayMs)), [dayMs]);
  const progress = useMemo(
    () =>
      until
        ? windowProgress({
            tasks: model.tasks,
            blocks: ws.blocks,
            now,
            scope: "all",
            sort: "due",
            classOrder: [],
            policy: ws.unfinished,
            answers: ws.unfinishedAnswers,
            until,
          })
        : null,
    [model.tasks, ws.blocks, ws.unfinished, ws.unfinishedAnswers, now, until],
  );
  const total = progress ? progress.left + progress.planned : 0;
  const share = total ? progress!.planned / total : 0;
  const lastDay = until ? addDays(until, -1) : null;

  // Sunday to Saturday of this week, with how many tasks are planned on each.
  const days = useMemo(() => {
    const first = startOfWeek(new Date(dayMs), { weekStartsOn: 0 });
    const week = Array.from({ length: 7 }, (_, i) => addDays(first, i));
    const counts = week.map((d) => {
      const from = d.getTime();
      const to = addDays(d, 1).getTime();
      return ws.blocks.filter((b) => b.taskId && Date.parse(b.start) >= from && Date.parse(b.start) < to).length;
    });
    return week.map((d, i) => ({ day: d, count: counts[i] }));
  }, [ws.blocks, dayMs]);
  // Bars are measured against the busiest day, and never less than four, so one task doesn't fill a bar.
  const most = Math.max(4, ...days.map((d) => d.count));
  const openDay = (d: Date) => {
    setCalCursor(d);
    setCalMode("day");
    setView("calendar");
  };

  return (
    <section className="ss-suggest-glance" aria-labelledby="suggest-glance-title">
      <h2 className="ss-suggest-label" id="suggest-glance-title">
        Your week
      </h2>
      <div className="ss-glance-card">
        {progress && lastDay ? (
          <div className="ss-glance-progress" data-complete={(total > 0 && progress.left === 0) || undefined}>
            <div className="ss-glance-progress-head">
              <strong>
                {total === 0 ? "Nothing due this week" : progress.left === 0 ? `All ${total} planned` : `${progress.planned} of ${total} planned`}
              </strong>
              <span>through {format(lastDay, "EEE, MMM d")}</span>
            </div>
            <div className="ss-glance-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={progress.planned} aria-label={`${progress.planned} of ${total} planned this week`}>
              <i style={{ width: `${Math.round(share * 100)}%` }} />
            </div>
          </div>
        ) : null}
        <p className="ss-glance-sub">Planned each day</p>
        <ol className="ss-glance-days">
          {days.map(({ day, count }) => {
            const today = isSameDay(day, now);
            const past = !today && day.getTime() < dayMs;
            return (
              <li key={day.getTime()}>
                <button
                  type="button"
                  className="ss-glance-day"
                  data-today={today || undefined}
                  data-past={past || undefined}
                  data-empty={count === 0 || undefined}
                  onClick={() => openDay(day)}
                  aria-label={`${format(day, "EEEE, MMMM d")}${today ? ", today" : ""}: ${count === 0 ? "nothing" : count === 1 ? "1 task" : `${count} tasks`} planned. Open the day`}
                >
                  <span className="ss-glance-count">{count}</span>
                  <span className="ss-glance-track" aria-hidden>
                    <i style={{ height: `${count ? Math.max(12, Math.round((count / most) * 100)) : 0}%` }} />
                  </span>
                  <span className="ss-glance-dow">{format(day, "EEE")}</span>
                  <span className="ss-glance-date">{format(day, "d")}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
