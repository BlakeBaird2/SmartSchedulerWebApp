"use client";

/**
 * Suggest: the first screen people see. One clear "Work on now" answer, then a
 * short list of what else to put on the calendar. They still place everything
 * themselves — the page only ranks and explains.
 */
import { useMemo, useState } from "react";
import { addDays, format, isSameDay, isTomorrow } from "date-fns";
import { nextUpReason, openSlots, pickNextUp, pickSuggestions, slotWhen, type NextUp, type Slot } from "@/lib/nextUp";
import { lookAheadEnd, todoList, windowProgress } from "@/lib/todos";
import { clockRange, duration } from "@/lib/ui";
import type { Gap } from "@/lib/planner";
import type { Task } from "@/lib/types";
import { readFirstAha, writeFirstAha, type FirstAha } from "./store";
import { useApp } from "./context";
import { SsIcon } from "./SsIcon";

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
    const all = pickSuggestions(todos, gaps, now, 8);
    return next ? all.filter((s) => s.task.id !== next.task.id).slice(0, 7) : all.slice(0, 7);
  }, [todos, gaps, now, next]);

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
      <div className="ss-suggest-col">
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
      <WeekGlance gaps={gaps} />
      </div>

      {more.length > 0 ? (
        <section className="ss-suggest-list" aria-labelledby="suggest-more-title">
          <h2 className="ss-suggest-label" id="suggest-more-title">
            Also worth scheduling
          </h2>
          <ul>
            {more.map((item) => {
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

/** Free times worth showing: at least this long. */
const MIN_FREE_MINUTES = 20;

/** "Today", "Tomorrow", or the weekday. */
function dayWord(d: Date, now: Date): string {
  if (isSameDay(d, now)) return "Today";
  if (isTomorrow(d)) return "Tomorrow";
  return format(d, "EEEE");
}

/**
 * Beside the answer: the week at a glance. How much of what's due this week is
 * planned, as a bar, and the next few free times, each of which opens a picker
 * to put a task there (the calendar's own free-time sheet).
 */
function WeekGlance({ gaps }: { gaps: Gap[] }) {
  const { model, ws, now, select } = useApp();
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
  const free: Slot[] = useMemo(() => openSlots(gaps, now).filter((s) => s.minutes >= MIN_FREE_MINUTES).slice(0, 4), [gaps, now]);
  const total = progress ? progress.left + progress.planned : 0;
  const share = total ? progress!.planned / total : 0;
  const lastDay = until ? addDays(until, -1) : null;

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
        {free.length ? (
          <>
            <p className="ss-glance-sub">Free time coming up</p>
            <ul className="ss-glance-free">
              {free.map((s, i) => (
                <li key={s.start.getTime()}>
                  <button type="button" onClick={() => select({ kind: "slot", startMs: s.start.getTime(), minutes: Math.min(s.minutes, 120) })} title="Put a task here">
                    {/* The day once, at its first free time. */}
                    <span className="ss-glance-day">{i > 0 && isSameDay(free[i - 1].start, s.start) ? "" : dayWord(s.start, now)}</span>
                    <span className="ss-glance-time">{clockRange(s.start, s.end)}</span>
                    <span className="ss-glance-len">{duration(s.minutes)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="ss-glance-sub">No free time left this week.</p>
        )}
      </div>
    </section>
  );
}
