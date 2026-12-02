"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { addDays, format, isSameDay, isTomorrow } from "date-fns";
import { nextUpReason, pickNextUp, slotWhen, type NextUp } from "@/lib/nextUp";
import { DEFAULT_LOOK_AHEAD, LOOK_AHEADS, lookAheadEnd, todoList, windowProgress, type LookAhead, type TodoSort, type WindowProgress } from "@/lib/todos";
import type { Task } from "@/lib/types";
import { clock, dueLabel, plural } from "@/lib/ui";
import { useApp, useIsPhone } from "./context";
import { beginPlanDrag, dragSourceRef, targetStart, usePlanDrag } from "./planDrag";
import { Plus, SlidersHorizontal, Undo2 } from "lucide-react";
import { SsIcon } from "./SsIcon";

/** Phones and small tablets, where the planner sits across the top or down the left (the calendar's 820px). */
const PLANNER_PHONE_QUERY = "(max-width: 820px)";
function subscribePlannerPhone(cb: () => void) {
  const q = window.matchMedia(PLANNER_PHONE_QUERY);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
}
/**
 * Whether the planner is across the top of a phone, its compact layout: New,
 * Search and Close in one row, the filters and the week's progress in the next,
 * then the list with the suggested task first.
 */
function usePlannerAcrossTop(): boolean {
  const { plannerPhone } = useApp();
  const narrow = useSyncExternalStore(
    subscribePlannerPhone,
    () => window.matchMedia(PLANNER_PHONE_QUERY).matches,
    () => false,
  );
  return narrow && plannerPhone === "top";
}

/** What to work on next, and the free time it fits: the Next up card, or the planner's first card on a phone. */
function useNextUp(tasks: Task[]): NextUp | null {
  const { plan, now } = useApp();
  const gaps = useMemo(() => plan.days.flatMap((d) => d.gaps), [plan.days]);
  return useMemo(() => pickNextUp(tasks, gaps, now), [tasks, gaps, now]);
}

/** The work the planner's filters cover: everything, or one class's. */
function usePlannerTasks(): Task[] {
  const { model, filters } = useApp();
  return useMemo(() => {
    const courseSet = filters.courses ? new Set(filters.courses) : null;
    return courseSet ? model.tasks.filter((t) => t.courseId && courseSet.has(t.courseId)) : model.tasks;
  }, [model.tasks, filters.courses]);
}

/**
 * Everything still to schedule in the days the planner looks ahead, in order,
 * narrowed by "Stack with class". Work due later waits until its day comes into view.
 */
export function useTodos(): Task[] {
  const { ws, now, todoScope, todoSort } = useApp();
  const tasks = usePlannerTasks();
  const until = useLookAheadEnd();
  return useMemo(
    () =>
      todoList({
        tasks,
        blocks: ws.blocks,
        now,
        scope: todoScope,
        sort: todoSort,
        classOrder: [], // (Class priority was retired: no class comes before another.)
        policy: ws.unfinished,
        answers: ws.unfinishedAnswers,
        until,
      }),
    [tasks, ws.blocks, ws.unfinished, ws.unfinishedAnswers, now, todoScope, todoSort, until],
  );
}

/** Midnight after the last day the planner looks ahead to, or null when it shows everything. */
function useLookAheadEnd(): Date | null {
  const { now, lookAhead } = useApp();
  const dayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  // Changes only when the day does, not every minute `now` ticks.
  return useMemo(() => lookAheadEnd(lookAhead, new Date(dayMs)), [lookAhead, dayMs]);
}

/** How much of the work in the days ahead is planned, or null when the planner shows everything. */
function useWindowProgress(): WindowProgress | null {
  const { ws, now, todoScope, todoSort } = useApp();
  const tasks = usePlannerTasks();
  const until = useLookAheadEnd();
  return useMemo(
    () =>
      until === null
        ? null
        : windowProgress({
            tasks,
            blocks: ws.blocks,
            now,
            scope: todoScope,
            sort: todoSort,
            classOrder: [],
            policy: ws.unfinished,
            answers: ws.unfinishedAnswers,
            until,
          }),
    [tasks, ws.blocks, ws.unfinished, ws.unfinishedAnswers, now, todoScope, todoSort, until],
  );
}

/** Each look-ahead: a short label for its button, a title for the progress card, and a line for its tooltip. */
const LOOK: Record<LookAhead, { button: string; title: string; hint: string }> = {
  week: { button: "Week", title: "This week", hint: "Work due from today through Saturday" },
  "2weeks": { button: "2 weeks", title: "This week and next", hint: "Work due from today through next Saturday" },
  month: { button: "Month", title: "Next 30 days", hint: "Work due in the next 30 days" },
  all: { button: "All", title: "Everything", hint: "Everything still to plan" },
};

/**
 * Every task still to schedule, from every class, whatever the planner's filters
 * say: what the planner's search looks through.
 */
function useAllTodos(): Task[] {
  const { model, ws, now, todoSort } = useApp();
  return useMemo(
    () =>
      todoList({
        tasks: model.tasks,
        blocks: ws.blocks,
        now,
        scope: "all",
        sort: todoSort,
        classOrder: [], // (Class priority was retired: no class comes before another.)
        policy: ws.unfinished,
        answers: ws.unfinishedAnswers,
      }),
    [model.tasks, ws.blocks, ws.unfinished, ws.unfinishedAnswers, now, todoSort],
  );
}

const SORTS: { id: TodoSort; label: string }[] = [
  { id: "due", label: "Due date" },
  { id: "duration", label: "Length" },
];

/**
 * The planner beside the calendar, from the Figma prototype: "Plan your open
 * time". Order the list, narrow it to one class, and drag the top items onto the
 * calendar. Scheduled work leaves the list, so the next one moves up. Dropping
 * scheduled work back here takes it off the calendar.
 */
export function PlannerPanel({ onClose }: { onClose: () => void }) {
  const { model, todoScope, setTodoScope, todoSort, setTodoSort, lookAhead, setLookAhead, filters, setFilters, setView, openAddTask } = useApp();
  const app = useApp();
  // On a phone the filters start folded, to leave room for the work; they open and close on their own there.
  const phone = useIsPhone();
  const plannerFilters = phone ? app.plannerFiltersPhone : app.plannerFilters;
  const setPlannerFilters = phone ? app.setPlannerFiltersPhone : app.setPlannerFilters;
  const todos = useTodos();
  const acrossTop = usePlannerAcrossTop();
  const next = useNextUp(todos);
  const progress = useWindowProgress();
  const allTodos = useAllTodos();
  const drag = usePlanDrag();
  // Search: typed into `draft`, run on Enter. It looks through everything still to
  // schedule (every class, past the class filter), and lists every match.
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!q) return null;
    return allTodos.filter((t) => {
      const course = t.courseId ? model.courseById.get(t.courseId) : undefined;
      return `${t.title} ${course ? `${course.code} ${course.title ?? ""}` : "Personal"}`.toLowerCase().includes(q);
    });
  }, [allTodos, q, model.courseById]);
  // Everything still to schedule is listed; the list scrolls.
  const shown = results ?? todos;
  // Across the top of a phone, the suggested task leads the list (it stands in for the Next up card).
  const suggested = acrossTop && !results && next ? next : null;
  const listed = suggested ? shown.filter((t) => t.id !== suggested.task.id) : shown;
  // Past-due work is pinned above the rest of the list, whatever its order.
  const nowMs = app.now.getTime();
  const overdue = results ? [] : listed.filter((t) => t.dueAt !== null && Date.parse(t.dueAt) < nowMs);
  const rest = overdue.length ? listed.filter((t) => !overdue.includes(t)) : listed;
  const clearSearch = () => {
    setDraft("");
    setQuery("");
  };
  const stack = filters.courses?.[0] ?? (todoScope === "all" ? "all" : todoScope);
  // What the filters are set to, in a few words, for when they are folded away.
  const stackLabel =
    stack === "all" ? "All classes" : stack === "school" ? "School only" : stack === "personal" ? "Personal" : (model.courseById.get(stack)?.code ?? "One class");
  const summary = `${SORTS.find((s) => s.id === todoSort)?.label} · ${stackLabel} · ${LOOK[lookAhead].title}`;
  // Whether any filter differs from the usual, for a dot on the folded Filters button.
  const filtered = todoSort !== "due" || stack !== "all" || lookAhead !== DEFAULT_LOOK_AHEAD;
  // Across the top of a phone, the filters open as a dropdown; a tap anywhere else closes it.
  const filtersRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!acrossTop || !plannerFilters) return;
    const away = (e: PointerEvent) => {
      if (filtersRef.current?.contains(e.target as Node)) return;
      setPlannerFilters(false);
      // That tap only closes the dropdown; it doesn't also act on what's under it (a free time on the calendar, say).
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 400);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [acrossTop, plannerFilters, setPlannerFilters]);
  // Across the top of a phone, carrying a task out of the planner folds it to a slim bar
  // ("Put back in planner"), so the whole day shows; it opens again once the task is let go.
  const folded = acrossTop && drag?.kind === "new" && drag.away;
  // The last day in view, for "through Thu, Nov 20".
  const until = useLookAheadEnd();
  const lastDay = until ? addDays(until, -1) : null;
  // The next choice further out, for when the days in view are all planned.
  const further: LookAhead | undefined = LOOK_AHEADS[LOOK_AHEADS.indexOf(lookAhead) + 1];

  const setStack = (value: string) => {
    if (value === "all" || value === "school" || value === "personal") {
      setFilters((f) => ({ ...f, courses: null }));
      setTodoScope(value);
    } else {
      setTodoScope("all");
      setFilters((f) => ({ ...f, courses: [value] }));
    }
  };

  return (
    <aside
      className="ss-suggestions"
      data-drop-list
      data-drop-target={(drag?.kind === "move" && Boolean(drag.blockId)) || undefined}
      data-drop-over={drag?.target?.kind === "list" || undefined}
      data-folded={folded || undefined}
      data-over={(folded && drag?.overList) || undefined}
      aria-labelledby="planner-title"
    >
      {acrossTop ? (
        <div className="ss-planner-putback" aria-hidden={!folded}>
          <Undo2 size={17} aria-hidden />
          <span className="ss-putback-idle">Put back in planner</span>
          <span className="ss-putback-over">Let go to put it back</span>
        </div>
      ) : null}
      <div className="ss-aside-head">
        <div>
          {/* The title and Close share one row, at the calendar header's height, so the top line never shifts. */}
          <div className="ss-aside-title">
            <h1 id="planner-title">Plan your open time</h1>
            <button type="button" className="ss-planner-close" onClick={onClose} aria-label="Close the planner" title="Close the planner">
              <SsIcon name="x" size={18} />
            </button>
          </div>
          {/* Phones drop the standing hint for room; "Drag to schedule" over the list says it. */}
          {drag?.kind === "move" && drag.blockId ? <p>Drop it here to take it off the calendar.</p> : <p className="ss-aside-hint">Drag an item into the calendar to schedule it.</p>}
        </div>
      </div>

      {acrossTop ? null : <NextUpCard next={next} />}

      {/* New and Search side by side, half each. (Phones keep New in the planner's top row and leave search to Tasks.) */}
      <div className="ss-planner-actions">
        <button className="ss-primary ss-planner-add" onClick={openAddTask} data-smart-event="add_task_opened" aria-label="New event or task">
          <SsIcon name="plus" /> New
        </button>

        <form
          className="ss-planner-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(draft);
          }}
        >
          <SsIcon name="search" size={16} />
          <input
            type="search"
            enterKeyHint="search"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              // Emptying the box goes straight back to the list.
              if (!e.target.value.trim()) setQuery("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") clearSearch();
            }}
            placeholder="Search tasks"
            aria-label="Search all tasks, then press Enter"
          />
          {draft ? (
            <button type="button" className="ss-planner-search-clear" onClick={clearSearch} aria-label="Clear the search">
              <SsIcon name="x" size={14} />
            </button>
          ) : null}
        </form>
      </div>

      <div ref={filtersRef} className="ss-filters" data-collapsed={!plannerFilters || undefined} data-filtered={filtered || undefined}>
        <button
          className="ss-filters-toggle"
          aria-expanded={plannerFilters}
          aria-controls="planner-filters"
          onClick={() => setPlannerFilters(!plannerFilters)}
          title={plannerFilters ? "Hide the filters" : "Show the filters"}
        >
          <SlidersHorizontal size={15} className="ss-filters-icon" aria-hidden />
          <span>Filters</span>
          {!plannerFilters ? <em>{summary}</em> : null}
          <SsIcon name="chevronRight" size={16} />
        </button>
        {plannerFilters ? (
          <div id="planner-filters" className="ss-filters-body">
            <span>ORDER BY</span>
            <div className="ss-sort-tabs" role="group" aria-label="Order by">
              {SORTS.map((s) => (
                <button key={s.id} aria-pressed={todoSort === s.id} onClick={() => setTodoSort(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
            <label>
              <span>STACK WITH CLASS</span>
              <select value={stack} onChange={(e) => setStack(e.target.value)}>
                <option value="all">All classes</option>
                <option value="school">School only</option>
                {model.visibleCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
                <option value="personal">Personal</option>
              </select>
            </label>
            <span className="ss-filters-gap">LOOK AHEAD</span>
            <div className="ss-sort-tabs" data-four role="group" aria-label="How many days ahead to look">
              {LOOK_AHEADS.map((l) => (
                <button key={l} aria-pressed={lookAhead === l} onClick={() => setLookAhead(l)} title={LOOK[l].hint}>
                  {LOOK[l].button}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {progress && lastDay && !results ? <WindowCard title={LOOK[lookAhead].title} lastDay={lastDay} progress={progress} /> : null}

      {/* On a computer this wrapper does nothing (display: contents). With the planner across the top of a phone, it's the part that scrolls. */}
      <PlannerScroll count={shown.length}>

      <div className="ss-queue-label">
        <span className="inline-flex items-center gap-1.5">
          <SsIcon name="grip" size={13} /> {results ? "SEARCH RESULTS" : acrossTop ? "HOLD & DRAG ONTO YOUR DAY" : "DRAG TO SCHEDULE"}
        </span>
        <span aria-live="polite">{results ? `${results.length} FOUND` : `${shown.length} ITEMS`}</span>
      </div>
      <div className="ss-task-stack">
        {results && results.length === 0 ? (
          <p className="ss-empty">
            Nothing left to schedule matches &ldquo;{query.trim()}&rdquo;.{" "}
            <button type="button" className="ss-link-button" onClick={clearSearch}>
              Clear the search
            </button>
          </p>
        ) : null}
        {!results && shown.length === 0 ? (
          progress && lastDay ? (
            <div className="ss-empty ss-window-done">
              <strong>{progress.planned ? `Everything due by ${format(lastDay, "EEE, MMM d")} is planned.` : `Nothing due by ${format(lastDay, "EEE, MMM d")}.`}</strong>
              <p>
                {progress.later
                  ? `${plural(progress.later, "more task")} ${progress.later === 1 ? "comes" : "come"} after that. ${progress.later === 1 ? "It shows" : "They show"} up here as the days go by.`
                  : "Nothing else is waiting either. Nice work."}
              </p>
              {progress.later && further !== undefined ? (
                <button type="button" className="ss-link-button" onClick={() => setLookAhead(further)}>
                  {further === "all" ? "Show everything" : `Look further: ${LOOK[further].title.toLowerCase()}`}
                </button>
              ) : null}
            </div>
          ) : (
            <p className="ss-empty">Nothing left to schedule. Nice work.</p>
          )
        ) : null}
        {suggested ? <PlannerTask task={suggested.task} suggested={suggested} /> : null}
        {overdue.length ? (
          <section className="ss-overdue" aria-labelledby="overdue-title">
            <div className="ss-overdue-label">
              <span id="overdue-title">
                <SsIcon name="flag" size={13} /> OVERDUE
              </span>
              <span>{overdue.length}</span>
            </div>
            {overdue.map((task) => (
              <PlannerTask key={task.id} task={task} />
            ))}
          </section>
        ) : null}
        {rest.map((task) => (
          <PlannerTask key={task.id} task={task} />
        ))}
      </div>
      <button className="ss-view-all" onClick={() => setView("tasks")}>
        View all tasks <SsIcon name="chevronRight" />
      </button>
      </PlannerScroll>
    </aside>
  );
}

/**
 * The planner's list, as its own scrolling area when the planner is across the
 * top of a phone. It shows there's more the way a list should: the next card
 * peeks in at the bottom, softly faded at whichever edge has more. Elsewhere
 * it's just a wrapper.
 */
function PlannerScroll({ count, children }: { count: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ above: false, below: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const above = el.scrollTop > 4;
    const below = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setEdges((e) => (e.above === above && e.below === below ? e : { above, below }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, [measure, count]);
  return (
    <div className="ss-planner-scroll-wrap" data-more-above={edges.above || undefined} data-more-below={edges.below || undefined}>
      <div ref={ref} className="ss-planner-scroll" onScroll={measure}>
        {children}
      </div>
    </div>
  );
}

/**
 * Opens the planner when it's closed, from the calendar's top left: solid blue
 * with the planner's sparkle and name, so a new user can't miss it. (Open, the
 * planner closes from the grey × square in its own top-right corner, on the
 * same row and at exactly the same height.)
 */
export function OpenPlannerButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="ss-planner-toggle"
      aria-label="Open the planner"
      title="Open the planner: your tasks, ready to drag onto the calendar"
      onClick={onClick}
    >
      <SsIcon name="spark" />
      <span className="ss-planner-toggle-label">Planner</span>
    </button>
  );
}

/**
 * "Next up": the one task to do next from the planner's list, why, and a button
 * that puts it in the free time it fits (see nextUp.ts).
 */
function NextUpCard({ next }: { next: NextUp | null }) {
  const { now, model, select, scheduleTask } = useApp();
  if (!next) return null;
  const { task, slot } = next;
  const course = task.courseId ? model.courseById.get(task.courseId) : undefined;
  const reason = nextUpReason(next, now);
  const when = slot ? slotWhen(slot.start, now) : null;
  return (
    <section className="ss-next-up" style={{ "--task": course?.color ?? "var(--ss-personal)" } as React.CSSProperties} aria-labelledby="next-up-title">
      <span className="ss-next-up-eyebrow" id="next-up-title">
        <SsIcon name="spark" size={12} /> NEXT UP · {course ? course.code : "Personal"}
      </span>
      <button type="button" className="ss-next-up-task" onClick={() => select({ kind: "task", id: task.id })} title="Open its details">
        {task.title}
      </button>
      <p>{reason}</p>
      {slot && when ? <PlaceStub className="ss-next-up-place" start={slot.start} label={`Put ${task.title} on the calendar at ${when}`} onPlace={() => scheduleTask(task, slot.start)} /> : null}
    </section>
  );
}

/**
 * The days in view, as a goal: how much of the work due in them is on the
 * calendar or done, with a bar that fills as it's planned.
 */
function WindowCard({ title, lastDay, progress }: { title: string; lastDay: Date; progress: WindowProgress }) {
  const total = progress.left + progress.planned;
  const share = total ? progress.planned / total : 1;
  const all = progress.left === 0;
  return (
    <section className="ss-window" data-complete={(all && total > 0) || undefined} aria-label={title}>
      <div className="ss-window-head">
        <strong>{title}</strong>
        <span>through {format(lastDay, "EEE, MMM d")}</span>
      </div>
      <div
        className="ss-window-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={progress.planned}
        aria-label={`${progress.planned} of ${total} planned`}
      >
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
      <p>
        <span>
          {total === 0 ? (
            "Nothing due in these days."
          ) : all ? (
            <>
              <SsIcon name="check" size={13} /> All {total} planned
            </>
          ) : (
            <>
              <b>{progress.planned}</b> of {total}
              <span className="ss-window-word"> planned</span>
            </>
          )}
        </span>
        {progress.later ? <em>{progress.later} due later</em> : null}
      </p>
    </section>
  );
}

const ESTIMATE_CHOICES = [5, 15, 30, 45, 60, 90, 120, 180];

/** "45 min", "1 hr", "1.5 hr": short enough for the pill on the card. */
function minutesLabel(m: number): string {
  return m < 60 ? `${m} min` : `${Math.round((m / 60) * 10) / 10} hr`;
}

/**
 * One task to plan: a card to grab anywhere and drag onto the calendar (with a
 * mouse straight away; on a touch screen, swipe it sideways toward the calendar,
 * or press and hold it). Its left edge is its class's colour. Tap it to open it,
 * or tap its time to change how long it needs. Ticking work off happens on Tasks and
 * in its details: the planner is only for putting work on the calendar.
 */
function PlannerTask({ task, suggested }: { task: Task; suggested?: NextUp }) {
  const { model, now, ws, select, setEstimate, scheduleTask, scheduleOnDay, newWork } = useApp();
  // The suggested task (first in the list across the top of a phone): marked, with its free time as a button.
  const slot = suggested?.slot ?? null;
  const when = slot ? slotWhen(slot.start, now) : null;
  const drag = usePlanDrag();
  const [editing, setEditing] = useState(false);
  const course = task.courseId ? model.courseById.get(task.courseId) : undefined;
  const due = dueLabel(task.dueAt ? new Date(task.dueAt) : null, now);
  const fresh = newWork.has(task.id);
  const typeDefault = ws.prefs.estimates[task.type];
  const open = () => select({ kind: "task", id: task.id });

  return (
    <article
      className="ss-mini-task ss-draggable"
      data-suggested={suggested ? true : undefined}
      style={{ "--task": course?.color ?? "var(--ss-personal)" } as React.CSSProperties}
      role="button"
      tabIndex={0}
      ref={dragSourceRef}
      data-picked={(drag?.kind === "new" && drag.taskId === task.id) || undefined}
      aria-label={`${suggested ? "Suggested next: " : ""}${task.title}, ${task.estimate} min, ${due.text}${fresh ? ", new" : ""}. Drag onto the calendar, or open details`}
      title="Grab it and drag it onto the calendar to schedule it"
      onClick={open}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
      onPointerDown={(e) => {
        // The card's time chip picks it up too (a tap still changes the time); the choices it opens don't.
        if ((e.target as HTMLElement).closest(".ss-choices, input, .ss-suggested-place")) return;
        const box = e.currentTarget.getBoundingClientRect();
        beginPlanDrag(
          e,
          {
            kind: "new",
            taskId: task.id,
            blockId: null,
            title: task.title,
            minutes: task.estimate,
            // A finger would hide the top of the block, so on touch the block hangs above it.
            grab: e.pointerType === "mouse" ? 0 : Math.min(task.estimate, 60),
            color: "var(--ss-planned)",
            source: { width: box.width, height: box.height, grabX: e.clientX - box.left, grabY: e.clientY - box.top },
          },
          (target) => {
            if (target.kind === "grid") scheduleTask(task, targetStart(target));
            else if (target.kind === "date") scheduleOnDay(task, new Date(target.dayStart));
          },
          // By touch: a sideways swipe picks it up at once (up and down scrolls the list), or a short press and hold.
          { sideways: true, holdMs: 250 },
        );
      }}
    >
      <div className="min-w-0">
        {suggested ? (
          <span className="ss-suggested-eyebrow">
            <SsIcon name="spark" size={12} /> Suggested next
          </span>
        ) : null}
        <h3>
          {task.title}
          {fresh ? <span className="ss-new">NEW</span> : null}
        </h3>
        <p>
          <b>{course ? course.code : "Personal"}</b> · <span className={due.late ? "ss-late" : ""}>{due.text}</span>
          {/* Phones: the time as plain text here instead of the chip, so each card is one line shorter. */}
          <span className="ss-mini-time"> · {minutesLabel(task.estimate)}</span>
        </p>
      </div>
      {suggested && slot && when ? (
        <PlaceStub className="ss-suggested-place" start={slot.start} label={`Put ${task.title} on the calendar at ${when}`} onPlace={() => scheduleTask(task, slot.start)} />
      ) : (
      <button
        className="ss-minutes"
        aria-expanded={editing}
        aria-label={`${task.estimate} minutes. Change how long it needs`}
        title="How long it needs. Tap to change"
        onClick={(e) => {
          e.stopPropagation();
          setEditing((v) => !v);
        }}
      >
        <SsIcon name="clock" size={13} /> {minutesLabel(task.estimate)}
      </button>
      )}
      {editing ? (
        <div className="ss-choices" role="group" aria-label={`How long ${task.title} needs`} onClick={(e) => e.stopPropagation()}>
          {[...new Set([...ESTIMATE_CHOICES, task.estimate])]
            .sort((a, b) => a - b)
            .map((m) => (
              <button
                key={m}
                aria-pressed={task.estimate === m}
                onClick={() => {
                  setEstimate(task.id, m === typeDefault && task.customEstimate ? null : m);
                  setEditing(false);
                }}
              >
                {minutesLabel(m)}
              </button>
            ))}
        </div>
      ) : null}
    </article>
  );
}

/**
 * The suggested task's free time, as the card's own right-hand edge (like a
 * ticket stub) rather than a button floating on it: in brand blue, the card's
 * full height, with a white circle holding a plus at its middle (so it plainly
 * adds something) and the time and day small under it. Tapping it puts the
 * task there. On the half-width planner it becomes the card's footer (CSS).
 */
function PlaceStub({ start, label, onPlace, className }: { start: Date; label: string; onPlace: () => void; className: string }) {
  const { now } = useApp();
  const day = isSameDay(start, now) ? "Today" : isTomorrow(start) ? "Tomorrow" : format(start, "EEE");
  return (
    <button
      type="button"
      className={`ss-place-stub ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        onPlace();
      }}
      data-smart-event="next_up_placed"
      aria-label={label}
      title="Put it on your calendar"
    >
      <span className="ss-stub-plus" aria-hidden>
        <Plus size={15} strokeWidth={3} />
      </span>
      <span className="ss-stub-when">
        <strong>{clock(start)}</strong>
        <span>{day}</span>
      </span>
    </button>
  );
}
