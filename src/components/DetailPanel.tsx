"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { ArrowLeft, ArrowRight, CalendarClock, Check, CircleAlert, Clock3, ExternalLink, MapPin, Pencil, Trash, Undo2, X } from "lucide-react";
import { PROVIDER_LABEL } from "@/lib/feeds/url";
import { parseWeeklyId } from "@/lib/model";
import { daysLabel, meetingKey, meetingPatterns } from "@/lib/meetings";
import { PRIORITIES, type CalEvent, type ScheduledBlock, type Task } from "@/lib/types";
import { approxDuration, clock, clockRange, dueDate, duration, relativeDue } from "@/lib/ui";
import { PRIORITY_LABEL, todoState, urgencyColor } from "@/lib/todos";
import { EVENT_COLORS, repeats, seriesKey } from "@/lib/eventColors";
import { deleteEvent } from "@/lib/deleted";
import { courseStyle, useApp, type Selection } from "./context";
import { DoneToggle } from "./TaskRow";
import { useTodos } from "./PlannerPanel";
import { Button, buttonClass, ClassChip, ColorSwatches, Dialog, SectionLabel, TextButton, TypeChip } from "./ui";
import { cloudAvailable } from "./cloud";
import { ClassEditForm } from "./ClassSummary";
import { ConfirmDelete } from "./Deleting";
import { AddItemForm, AddKindToggle, type AddKind } from "./AddItem";
import { ClassTimeForm, useClassTimeActions, valuesFromBlock, valuesFromPattern } from "./ClassTimes";
import { LengthField, WhenFields } from "./TimeField";

export function DetailPanel({ selection, onClose }: { selection: NonNullable<Selection>; onClose: () => void }) {
  const { model } = useApp();

  const task =
    selection.kind === "task" || selection.kind === "why" || selection.kind === "completed"
      ? model.tasks.find((t) => t.id === selection.id)
      : undefined;
  const event = selection.kind === "event" ? model.events.find((e) => e.id === selection.id) : undefined;
  const color = task ? (task.courseId ? model.courseById.get(task.courseId)?.color : undefined) : event?.color;

  let body: React.ReactNode = null;
  let label = "Details";
  if (selection.kind === "gap") {
    body = <GapDetail startMs={selection.startMs} onClose={onClose} />;
    label = "Free time";
  } else if (selection.kind === "slot") {
    body = <SlotDetail startMs={selection.startMs} minutes={selection.minutes} onClose={onClose} />;
    label = "Add something";
  } else if (selection.kind === "block") {
    body = <BlockDetail blockId={selection.id} onClose={onClose} />;
    label = "Your event";
  } else if (selection.kind === "why" && task) {
    body = <WhyDetail task={task} onClose={onClose} />;
    label = `Why: ${task.title}`;
  } else if (selection.kind === "completed" && task) {
    body = <CompletedDetail task={task} onClose={onClose} />;
    label = "Marked done";
  } else if (selection.kind === "task" && task) {
    body = <TaskDetail task={task} onClose={onClose} />;
    label = task.title;
  } else if (selection.kind === "event" && event) {
    body = <EventDetail event={event} onClose={onClose} />;
    label = event.title;
  } else {
    return null;
  }

  return (
    <Dialog placement="side" label={label} onClose={onClose} style={courseStyle(color)}>
      {body}
    </Dialog>
  );
}

/**
 * Choose when to work on a task: a day, a start and an end, typed or picked as
 * in Google Calendar. The same as dragging it onto the calendar, for keyboards
 * and anyone who'd rather type. The end starts at the task's estimate.
 */
function PickTime({ task, start, onDone }: { task: Task; start?: Date; onDone: () => void }) {
  const { scheduleTask, now } = useApp();
  // Start from the scheduled time, or the next whole hour.
  const [at, setAt] = useState(start ?? new Date(Math.ceil((now.getTime() + 1) / 3_600_000) * 3_600_000));
  const [minutes, setMinutes] = useState(task.estimate);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    scheduleTask(task, at, minutes);
    onDone();
  };

  return (
    <form onSubmit={save} className="mt-2 rounded-xl border border-line bg-surface-2/60 p-3 space-y-3" aria-label={`Pick a time for ${task.title}`}>
      <WhenFields
        start={at}
        minutes={minutes}
        onChange={(s, m) => {
          setAt(s);
          setMinutes(m);
        }}
      />
      <p className="text-xs text-muted">
        {minutes === task.estimate ? `Takes about ${approxDuration(task.estimate).replace("~", "")}. ` : ""}It goes on your calendar and comes off your to-do list.
      </p>
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" type="submit" data-smart-event="task_planned">
          Schedule it
        </Button>
      </div>
    </form>
  );
}

/** Change when time already on the calendar starts and ends. */
function RetimeBlock({ block, onDone }: { block: ScheduledBlock; onDone: () => void }) {
  const { retimeScheduled } = useApp();
  const [at, setAt] = useState(new Date(block.start));
  const [minutes, setMinutes] = useState(Math.round((Date.parse(block.end) - Date.parse(block.start)) / 60_000));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        retimeScheduled(block.id, at, new Date(at.getTime() + minutes * 60_000));
        onDone();
      }}
      className="mt-1 mb-2 rounded-xl border border-line bg-surface-2/60 p-3 space-y-3"
      aria-label="Change the time"
    >
      <WhenFields
        start={at}
        minutes={minutes}
        onChange={(s, m) => {
          setAt(s);
          setMinutes(m);
        }}
      />
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" type="submit">
          Save
        </Button>
      </div>
    </form>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <SectionLabel className="mb-1">{children}</SectionLabel>;
}

function TaskDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const { model, index, now, changes, ws, setEstimate, setTaskMeta, update, setView, setCalCursor, toggleDone, select, completeTask, toast, unschedule, answerUnfinished, noteDeleted } = useApp();
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [retiming, setRetiming] = useState<string | null>(null);
  const course = task.courseId ? model.courseById.get(task.courseId) : undefined;
  const feed = task.feedId ? model.feedById.get(task.feedId) : undefined;
  const d = dueDate(task);
  const overdue = Boolean(d && d.getTime() < now.getTime() && !task.done);
  const scheduled = useMemo(
    () => ws.blocks.filter((b) => b.taskId === task.id).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
    [ws.blocks, task.id],
  );
  const lastEnd = scheduled.length ? Date.parse(scheduled[scheduled.length - 1].end) : 0;
  const ahead = scheduled.some((b) => Date.parse(b.end) > now.getTime());
  const state = todoState(task, scheduled, now, ws.unfinished, ws.unfinishedAnswers[task.id]);
  const risk = ahead ? undefined : index.atRisk.get(task.id);
  const history = useMemo(() => changes.filter((c) => c.taskId === task.id).slice(0, 6), [changes, task.id]);
  const typeDefault = ws.prefs.estimates[task.type];

  const openDay = (date: Date) => {
    setCalCursor(date);
    setView("calendar");
    onClose();
  };

  return (
    <>
      <header className="flex items-start gap-3 p-4 border-b border-line">
        <DoneToggle task={task} />
        <div className="min-w-0 flex-1">
          <h2 className={`font-semibold leading-snug ${task.done ? "line-through text-muted" : ""}`}>{task.title}</h2>
          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
            {course ? (
              <span className="text-xs">
                <ClassChip code={course.code} color={course.color} title={course.title} />
              </span>
            ) : null}
            <TypeChip type={task.type} />
            {task.generated === "study" ? <span className="text-xs text-muted">Study time added by Schedule Smart</span> : null}
          </div>
        </div>
        <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
      </header>

      <div className="p-4 space-y-5 overflow-y-auto">
        {/* The same main action as the Plan screen's Done button, so finishing work looks the same everywhere. */}
        <Button
          variant={task.done ? "secondary" : "primary"}
          block
          icon={task.done ? Undo2 : Check}
          data-smart-event={task.done ? "task_uncompleted" : "task_completed"}
          onClick={() => (task.done ? toggleDone(task) : completeTask(task))}
        >
          {task.done ? "Mark as not done" : "Mark as done"}
        </Button>

        {/* The facts, one short row each: a label, then the value or a dropdown to change it. */}
        <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 text-sm">
          <dt className="text-muted">Due</dt>
          <dd className={`font-medium ${overdue ? "text-danger" : ""}`}>
            {d ? (
              <>
                {format(d, "EEE, MMM d")}
                {task.allDay ? "" : `, ${format(d, "h:mm a")}`}
                <span className="font-normal text-muted"> · {relativeDue(d, now)}</span>
              </>
            ) : (
              "No due date"
            )}
          </dd>

          <dt className="text-muted">
            Time needed
          </dt>
          <dd id={`time-${task.id}`}>
            {/* Pick a usual length, or type any ("50", "1h 20m"). */}
            <LengthField
              label="Time needed"
              className="input input-sm"
              value={task.estimate}
              usual={typeDefault}
              onChange={(m) => setEstimate(task.id, m === typeDefault ? null : m)}
            />
          </dd>

          <dt className="text-muted">
            <label htmlFor={`priority-${task.id}`}>Priority</label>
          </dt>
          <dd>
            {/* "By due date" until the student picks one. */}
            <select
              id={`priority-${task.id}`}
              className="input input-sm"
              value={task.customPriority ? task.priority : ""}
              onChange={(e) => setTaskMeta(task.id, { priority: e.target.value ? (e.target.value as (typeof PRIORITIES)[number]) : null })}
            >
              <option value="">{`${PRIORITY_LABEL[task.priority]} (by due date)`}</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </dd>

        </dl>

        {!task.done ? (
          <div>
            {/* Nothing on the calendar yet: just the button. Otherwise the times it's on, each a link to that day. */}
            {scheduled.length > 0 ? <Label>On your calendar</Label> : null}
            {scheduled.length > 0 ? (
              <ul className="space-y-1">
                {scheduled.map((b) => {
                  const start = new Date(b.start);
                  const end = new Date(b.end);
                  const past = end.getTime() <= now.getTime();
                  if (retiming === b.id)
                    return (
                      <li key={b.id}>
                        <RetimeBlock block={b} onDone={() => setRetiming(null)} />
                      </li>
                    );
                  return (
                    <li key={b.id} className={`flex items-stretch rounded-lg border border-ok/30 bg-ok-soft text-sm ${past ? "opacity-60" : ""}`}>
                      <button
                        type="button"
                        onClick={() => openDay(start)}
                        className="flex-1 min-w-0 text-left flex items-center gap-2 pl-3 pr-1 py-2 rounded-l-lg hover:bg-ok/10 transition"
                      >
                        <Clock3 size={14} className="shrink-0 text-ok" aria-hidden />
                        <span className="flex-1 min-w-0">
                          {format(start, "EEE, MMM d")} · {clockRange(start, end)}
                        </span>
                        <span className="text-xs text-muted tabular-nums">{duration((end.getTime() - start.getTime()) / 60_000)}</span>
                        <ArrowRight size={13} className="text-muted" aria-label="Show it on the calendar" />
                      </button>
                      <Button iconOnly size="sm" variant="quiet" icon={Pencil} label={`Change the time of ${format(start, "EEE h:mm a")}`} onClick={() => setRetiming(b.id)} />
                      <Button iconOnly size="sm" variant="quiet" icon={X} label={`Take ${format(start, "EEE h:mm a")} off the calendar`} onClick={() => unschedule(b.id)} />
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {d && !overdue && lastEnd > d.getTime() ? (
              <p className="mt-1.5 text-sm text-danger font-semibold flex gap-1.5">
                <CircleAlert size={15} className="shrink-0 mt-0.5" />
                That&apos;s after it&apos;s due.
              </p>
            ) : null}
            {state === "unfinished" ? (
              <p className="mt-1.5 text-xs text-muted flex flex-wrap items-center gap-x-1.5">
                {ws.unfinished === "midnight"
                  ? "That time has passed. It goes back on your to-do list at midnight."
                  : ws.unfinishedAnswers[task.id]?.back === false
                    ? "That time has passed, and you left it off your to-do list."
                    : "That time has passed. You'll be asked tomorrow morning whether to put it back on your to-do list."}
                <TextButton onClick={() => answerUnfinished([task.id], true)}>Put it back now</TextButton>
              </p>
            ) : scheduled.length > 0 && !ahead ? (
              <p className="mt-1.5 text-xs text-muted">That time has passed, so it&apos;s back on your to-do list.</p>
            ) : ahead && ws.unfinished === "keep" ? (
              <p className="mt-1.5 text-xs text-muted">It stays on your to-do list until you tick it off.</p>
            ) : null}
            {risk ? (
              <p className="mt-2 text-sm text-danger font-semibold flex gap-1.5">
                <CircleAlert size={15} className="shrink-0 mt-0.5" />
                {risk.planned > 0
                  ? `Only ${duration(risk.planned)} of free time before it's due. ${duration(risk.shortBy)} won't fit.`
                  : "There's no free time left before it's due."}
              </p>
            ) : null}
            {picking ? (
              <PickTime task={task} onDone={() => setPicking(false)} />
            ) : (
              <Button size="sm" icon={CalendarClock} className={scheduled.length > 0 ? "mt-2" : ""} onClick={() => setPicking(true)}>
                {ahead ? "Add another time" : "Schedule it"}
              </Button>
            )}
          </div>
        ) : (
          <p className="text-sm font-semibold">
            {ws.done[task.id]?.startsWith("auto:")
              ? "Done · assumed, since it was already past due when the calendar was added"
              : `Done${ws.done[task.id] ? ` · ${format(new Date(ws.done[task.id]), "MMM d, h:mm a")}` : ""}`}
          </p>
        )}

        {task.description && task.description.trim() !== task.title.trim() ? (
          <div>
            <Label>Details</Label>
            <p className="text-sm leading-relaxed whitespace-pre-line text-fg/90">{task.description}</p>
          </div>
        ) : null}

        {history.length > 0 ? (
          <div>
            <Label>Recent changes</Label>
            <ul className="space-y-1.5 text-xs">
              {history.map((c) => (
                <li key={c.id} className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-faint tabular-nums">{format(new Date(c.at), "MMM d")}</span>
                  {c.kind === "due_changed" ? (
                    <>
                      <span className="text-muted">due moved</span>
                      <span className="line-through text-faint">{c.from ? format(new Date(c.from), "MMM d, h:mm a") : "none"}</span>
                      <ArrowRight size={11} className="text-muted" />
                      <span className="font-medium">{c.to ? format(new Date(c.to), "MMM d, h:mm a") : "none"}</span>
                    </>
                  ) : (
                    <span className="text-muted">{c.kind === "added" ? "added to the class calendar" : "removed from the class calendar"}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {task.url ? (
          <a href={task.url} target="_blank" rel="noreferrer" className={buttonClass({ block: true })}>
            Open in {feed && feed.provider !== "other" ? PROVIDER_LABEL[feed.provider] : "the class site"}
            <ExternalLink size={14} />
          </a>
        ) : null}

        {confirming ? (
          <ConfirmDelete
            title={`Delete ${task.title}?`}
            onCancel={() => setConfirming(false)}
            choices={[
              {
                label: "Delete",
                onClick: () => {
                  // Its time on the calendar goes with it. It's kept in Settings → Deleted (Undo brings both back).
                  const before = { deletedTasks: ws.deletedTasks, blocks: ws.blocks };
                  update((w) => ({
                    ...w,
                    blocks: w.blocks.filter((b) => b.taskId !== task.id),
                    deletedTasks: { ...w.deletedTasks, [task.id]: new Date().toISOString() },
                  }));
                  onClose();
                  toast(`Deleted ${task.title}`, { undo: () => update((w) => ({ ...w, ...before })) });
                  noteDeleted();
                },
              },
            ]}
          />
        ) : (
          <div className="flex items-center justify-between gap-3 pt-1">
            {!task.done ? (
              <TextButton className="text-sm text-muted" onClick={() => select({ kind: "why", id: task.id })}>
                Why this task?
              </TextButton>
            ) : (
              <span />
            )}
            <Button
              variant="quiet"
              size="sm"
              icon={Trash}
              className="text-danger"
              title={task.manual ? "Added by you." : `Only hides it here; ${feed?.name ?? "the calendar"} isn't changed. Put it back from Settings → Calendars.`}
              onClick={() => setConfirming(true)}
            >
              Delete
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

function EventDetail({ event, onClose }: { event: CalEvent; onClose: () => void }) {
  const { model, ws, now, setView, update, openClassTimes, resetEventTime, retimeEvent, toast, setSettingsPanel, noteDeleted } = useApp();
  const course = event.courseId ? model.courseById.get(event.courseId) : undefined;
  const feed = event.feedId ? model.feedById.get(event.feedId) : undefined;
  const start = new Date(event.start);
  const end = new Date(event.end);
  const weekly = parseWeeklyId(event.id);
  const actions = useClassTimeActions();
  const [editing, setEditing] = useState(false);
  const [editingClass, setEditingClass] = useState(false);
  // A colour of the student's own, for every meeting of this event.
  const series = seriesKey(event.id);
  const picked = ws.eventColors[series] ?? null;
  const setColor = (hex: string | null) =>
    update((w) => {
      const eventColors = { ...w.eventColors };
      if (hex) eventColors[series] = hex;
      else delete eventColors[series];
      return { ...w, eventColors };
    });

  // A class meeting can be corrected: one entered here directly, one from a class
  // calendar by standing in for every meeting at that time. One-off events can't.
  const block = weekly && event.courseId ? ws.weekly.find((b) => b.id === weekly.blockId) : undefined;
  const pattern =
    !weekly && event.courseId && event.kind === "class"
      ? meetingPatterns(model.events, event.courseId, now).find((p) => p.key === meetingKey(start, end) && p.count >= 2)
      : undefined;
  const editable = Boolean(block || pattern);
  const kind = event.kind === "class" ? "Class" : event.kind === "exam" ? "Exam" : event.source === "weekly" ? "Every week" : "Event";

  // Deleting takes it off the calendar here and frees its time for the plan; the
  // calendar it came from isn't changed. A repeating event asks: this one, or all?
  const many = repeats(event.id);
  const [askingDelete, setAskingDelete] = useState(false);
  const remove = (scope: "one" | "all") => {
    const before = { deletedEvents: ws.deletedEvents, weekly: ws.weekly };
    update((w) =>
      scope === "all" && weekly
        ? // A weekly time entered here goes for good (Undo aside), so it leaves Class times too.
          { ...w, weekly: w.weekly.filter((b) => b.id !== weekly.blockId) }
        : { ...w, deletedEvents: deleteEvent(w.deletedEvents, event, scope) },
    );
    onClose();
    toast(scope === "all" && many ? `Deleted every ${event.title}` : `Deleted ${event.title} on ${format(start, "EEE, MMM d")}`, {
      undo: () => update((w) => ({ ...w, ...before })),
    });
    noteDeleted();
  };

  return (
    <>
      <header className="flex items-start gap-3 p-4 border-b border-line">
        <span className="course-dot mt-2" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-snug">{event.title}</h2>
          <div className="mt-1 text-xs text-muted">
            {kind}
            {course && course.code !== event.title ? <span className="course-text font-medium"> · {course.code}</span> : feed ? ` · ${feed.name}` : ""}
          </div>
        </div>
        <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
      </header>
      <div className="p-4 space-y-5 overflow-y-auto">
        <div>
          <Label>When</Label>
          {event.allDay ? (
            <>
              <div className="text-[0.9375rem] font-medium">{format(start, "EEEE, MMMM d")}</div>
              <div className="text-xs text-muted mt-0.5">All day</div>
            </>
          ) : (
            <WhenFields
              start={start}
              minutes={Math.round((end.getTime() - start.getTime()) / 60_000)}
              onChange={(s, m) => retimeEvent(event.id, s, new Date(s.getTime() + m * 60_000))}
            />
          )}
          {event.original ? (
            // Moved by dragging: only here, since calendars can't be changed from Schedule Smart.
            <p className="mt-1.5 text-xs text-muted">
              Changed here in Schedule Smart. {feed ? `${feed.name} still has it` : "It usually is"}{" "}
              {format(new Date(event.original.start), "EEE")} {clockRange(new Date(event.original.start), new Date(event.original.end))}.{" "}
              <TextButton onClick={() => resetEventTime(event.id)}>Put it back</TextButton>
            </p>
          ) : !event.allDay ? (
            <p className="mt-2 text-xs text-muted">Type a time or pick one, or drag it on the calendar.{feed ? ` ${feed.name} keeps its own time.` : ""}</p>
          ) : null}
        </div>
        {event.location ? (
          <div>
            <Label>Where</Label>
            <div className="text-sm flex items-center gap-1.5">
              <MapPin size={14} className="text-muted" />
              {event.location}
            </div>
          </div>
        ) : null}
        <p className="text-sm text-muted">
          {event.busy ? "You're busy then, so it isn't offered as free time." : "This doesn't block your time, so it still counts as free time."}
        </p>
        {course && course.title === course.code && !editingClass ? (
          // Canvas names a class only by its code; the full name makes the calendar easier to read.
          <p className="text-sm text-muted">
            {course.code} has no full name yet. <TextButton onClick={() => setEditingClass(true)}>Add its full name</TextButton>
          </p>
        ) : null}
        {editingClass && course ? (
          <div>
            <Label>Edit {course.code}</Label>
            <ClassEditForm course={course} onDone={() => setEditingClass(false)} />
          </div>
        ) : (
          <div>
            <Label>Colour</Label>
            <ColorSwatches colors={EVENT_COLORS} value={picked} onChange={setColor} label={`Colour for ${event.title}`} />
            <p className="mt-2 text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{repeats(event.id) ? "Every time it repeats." : "Just this event."}</span>
              {picked ? (
                <TextButton onClick={() => setColor(null)}>{course ? `Back to ${course.code}'s colour` : "Back to its calendar's colour"}</TextButton>
              ) : null}
              {course ? <TextButton onClick={() => setEditingClass(true)}>Change {course.code}&apos;s colour everywhere</TextButton> : null}
              <TextButton
                onClick={() => {
                  onClose();
                  setSettingsPanel("colors");
                }}
              >
                {feed ? `${feed.name}'s colour and themes` : "Colour themes"}
              </TextButton>
            </p>
          </div>
        )}
        {editable ? (
          editing ? (
            <div>
              <Label>Class time</Label>
              <ClassTimeForm
                initial={block ? valuesFromBlock(block) : { ...valuesFromPattern(pattern!), location: event.location ?? "" }}
                note={
                  pattern
                    ? `This changes every ${daysLabel(pattern.days)} meeting at this time. ${feed?.name ?? "The calendar"}'s version is hidden; you can switch back in Class times.`
                    : "This changes every meeting of this class time."
                }
                onSave={(v) => {
                  if (block) actions.replace(block, v);
                  else if (pattern && event.courseId) actions.correct(event.courseId, pattern.key, v);
                  onClose();
                }}
                onCancel={() => setEditing(false)}
              />
            </div>
          ) : (
            <Button variant="primary" block icon={Pencil} onClick={() => setEditing(true)}>
              Change class time
            </Button>
          )
        ) : null}
        {weekly ? (
          <div className="space-y-2">
            <Button
              block
              onClick={() => {
                onClose();
                if (event.courseId) openClassTimes();
                else setView("settings");
              }}
            >
              {event.courseId ? "All class times" : "Change weekly busy times"}
            </Button>
          </div>
        ) : null}
        {event.url ? (
          <a href={event.url} target="_blank" rel="noreferrer" className={buttonClass({ block: true })}>
            Open link
            <ExternalLink size={14} />
          </a>
        ) : null}
        {askingDelete ? (
          <ConfirmDelete
            title={many ? `Delete ${event.title}? It repeats.` : `Delete ${event.title}?`}
            onCancel={() => setAskingDelete(false)}
            choices={
              many
                ? [
                    { label: `Just this one, ${format(start, "EEE, MMM d")}`, onClick: () => remove("one") },
                    { label: "Every one of them", onClick: () => remove("all") },
                  ]
                : [{ label: "Delete", onClick: () => remove("one") }]
            }
          />
        ) : (
          <div>
            <Button variant="danger" block icon={Trash} onClick={() => setAskingDelete(true)}>
              Delete event
            </Button>
            <p className="mt-1.5 text-xs text-muted">
              Its time is free to plan.{" "}
              {feed ? `${feed.name} isn't changed; put it back any time from Settings → Calendars.` : weekly ? "" : "Put it back any time from Settings → Calendars."}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

/** How many tasks a free gap suggests. */
const GAP_SUGGESTIONS = 4;

/**
 * A free stretch of time, with the next things on the to-do list that fit in it.
 * "Put it here" is the tap-and-done way to schedule, for anyone who'd rather not drag.
 */
function GapDetail({ startMs, onClose }: { startMs: number; onClose: () => void }) {
  const { plan, model, select, scheduleTask, setView, now } = useApp();
  const todos = useTodos();
  const dayIndex = plan.days.findIndex((d) => d.gaps.some((g) => g.start.getTime() <= startMs && g.end.getTime() > startMs));
  const gap = dayIndex >= 0 ? plan.days[dayIndex].gaps.find((g) => g.start.getTime() <= startMs && g.end.getTime() > startMs) : undefined;

  if (!gap) {
    return (
      <>
        <header className="flex items-center gap-3 p-4 border-b border-line">
          <h2 className="font-semibold flex-1">Free time</h2>
          <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
        </header>
        <div className="p-4 space-y-3">
          <p className="text-sm text-muted">This free time isn&apos;t free any more (something was scheduled, or the day moved on).</p>
          <Button block onClick={onClose}>
            Close
          </Button>
        </div>
      </>
    );
  }

  // Work starts on a quarter hour, like a drop on the calendar.
  const start = new Date(Math.ceil(Math.max(gap.start.getTime(), now.getTime()) / (15 * 60_000)) * 15 * 60_000);
  const room = Math.max(0, (gap.end.getTime() - start.getTime()) / 60_000);
  const fits = todos.filter((t) => t.estimate <= room);
  const shown = fits.slice(0, GAP_SUGGESTIONS);
  const next = todos[0];

  return (
    <>
      <header className="flex items-start gap-3 p-4 border-b border-line">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Free · {duration(gap.minutes)}</h2>
          <p className="mt-1 text-sm text-muted">
            {format(gap.start, "EEEE, MMM d")} · {clockRange(gap.start, gap.end)}
          </p>
        </div>
        <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
      </header>
      <div className="p-4 space-y-4 overflow-y-auto">
        {shown.length > 0 ? (
          <>
            <p className="text-sm text-muted leading-relaxed">
              Next on your to-do list that fits. Put one here to start at {clock(start)}, or drag any task onto this time.
            </p>
            <ul className="space-y-2">
              {shown.map((t, i) => {
                const course = t.courseId ? model.courseById.get(t.courseId) : undefined;
                return (
                  <li key={t.id} className="urgency-card rounded-xl border border-line p-3 flex items-center gap-3" style={{ "--u": urgencyColor(t.dueAt, now) } as React.CSSProperties}>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => select({ kind: "task", id: t.id })}>
                      <div className="font-semibold leading-snug line-clamp-2">{t.title}</div>
                      <div className="mt-1 text-xs text-muted flex flex-wrap gap-x-2">
                        <span>{approxDuration(t.estimate)}</span>
                        {course ? <ClassChip code={course.code} color={course.color} /> : <span>Personal</span>}
                        {t.dueAt ? <span>{relativeDue(new Date(t.dueAt), now)}</span> : null}
                      </div>
                    </button>
                    <Button
                      size="sm"
                      variant={i === 0 ? "primary" : "secondary"}
                      icon={CalendarClock}
                      data-smart-event="task_planned"
                      onClick={() => {
                        scheduleTask(t, start);
                        onClose();
                      }}
                    >
                      Put it here
                    </Button>
                  </li>
                );
              })}
            </ul>
            {fits.length > shown.length ? (
              <p className="text-xs text-muted">
                {fits.length - shown.length} more {fits.length - shown.length === 1 ? "task fits" : "tasks fit"}. Drag one from your to-do list.
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted leading-relaxed">
            {next
              ? `Nothing on your to-do list fits in ${duration(room)}. Next up is ${next.title}, which needs ${approxDuration(next.estimate)}. Enjoy the break, or drag it here anyway.`
              : "Your to-do list is empty. Enjoy the break."}
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            onClick={() => {
              setView("tasks");
              onClose();
            }}
          >
            View all tasks
          </Button>
        </div>
      </div>
    </>
  );
}

/** How many tasks from the to-do list a clicked time offers. */
const SLOT_SUGGESTIONS = 5;

/**
 * Empty time the student clicked on the calendar: add an event or a task there,
 * as in Google Calendar, or put the next task from the to-do list there instead.
 */
function SlotDetail({ startMs, minutes, onClose }: { startMs: number; minutes: number; onClose: () => void }) {
  const { model, now, select, scheduleTask } = useApp();
  const todos = useTodos();
  const [kind, setKind] = useState<AddKind>("event");
  const start = new Date(startMs);
  const end = new Date(startMs + minutes * 60_000);
  const shown = todos.slice(0, SLOT_SUGGESTIONS);

  return (
    <>
      <header className="flex items-start gap-3 p-4 border-b border-line">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{kind === "event" ? "New event" : "New task"}</h2>
          <p className="mt-1 text-sm text-muted">
            {format(start, "EEEE, MMMM d")} · {clockRange(start, end)}
          </p>
        </div>
        <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
      </header>
      <div className="p-4 space-y-5 overflow-y-auto">
        <div>
          <AddKindToggle kind={kind} onKind={setKind} />
          <AddItemForm
            kind={kind}
            picked={{ start, minutes, onChange: (s, m) => select({ kind: "slot", startMs: s.getTime(), minutes: m }) }}
            onDone={onClose}
          />
        </div>

        {kind === "task" && shown.length > 0 ? (
          <div>
            <Label>Or put a task from your list here</Label>
            <ul className="space-y-2">
              {shown.map((t) => {
                const course = t.courseId ? model.courseById.get(t.courseId) : undefined;
                return (
                  <li key={t.id} className="urgency-card rounded-xl border border-line p-3 flex items-center gap-3" style={{ "--u": urgencyColor(t.dueAt, now) } as React.CSSProperties}>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => select({ kind: "task", id: t.id })}>
                      <div className="font-semibold leading-snug line-clamp-2">{t.title}</div>
                      <div className="mt-1 text-xs text-muted flex flex-wrap gap-x-2">
                        <span>{approxDuration(t.estimate)}</span>
                        {course ? <ClassChip code={course.code} color={course.color} /> : <span>Personal</span>}
                        {t.dueAt ? <span>{relativeDue(new Date(t.dueAt), now)}</span> : null}
                      </div>
                    </button>
                    <Button
                      size="sm"
                      icon={CalendarClock}
                      data-smart-event="task_planned"
                      onClick={() => {
                        scheduleTask(t, start);
                        onClose();
                      }}
                    >
                      Put it here
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </>
  );
}

/**
 * An event the student added in Schedule Smart: rename it, recolour it, or
 * delete it. Drag it on the calendar to move it or change its length.
 */
function BlockDetail({ blockId, onClose }: { blockId: string; onClose: () => void }) {
  const { ws, update, toast, retimeScheduled, noteDeleted } = useApp();
  const block = ws.blocks.find((b) => b.id === blockId);
  const [title, setTitle] = useState(block?.title ?? "");
  const [confirming, setConfirming] = useState(false);
  if (!block) return null;
  const start = new Date(block.start);
  const end = new Date(block.end);
  const change = (patch: Partial<ScheduledBlock>) =>
    update((w) => ({ ...w, blocks: w.blocks.map((b) => (b.id === blockId ? { ...b, ...patch, updatedAt: new Date().toISOString() } : b)) }));
  const rename = () => {
    const name = title.trim().slice(0, 200);
    if (name && name !== block.title) change({ title: name });
    else setTitle(block.title);
  };

  return (
    <>
      <header className="flex items-start gap-3 p-4 border-b border-line">
        <span className="course-dot mt-2" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-snug">{block.title}</h2>
          <div className="mt-1 text-xs text-muted">Your event</div>
        </div>
        <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
      </header>
      <div className="p-4 space-y-5 overflow-y-auto">
        <div>
          <Label>Name</Label>
          <input
            className="input"
            value={title}
            maxLength={200}
            aria-label="Event name"
            onChange={(e) => setTitle(e.target.value)}
            onBlur={rename}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
          />
        </div>
        <div>
          <Label>When</Label>
          <WhenFields
            start={start}
            minutes={Math.round((end.getTime() - start.getTime()) / 60_000)}
            onChange={(s, m) => retimeScheduled(blockId, s, new Date(s.getTime() + m * 60_000))}
          />
          <p className="mt-2 text-xs text-muted">Type a time or pick one, or drag it on the calendar.</p>
        </div>
        <div>
          <Label>Colour</Label>
          <ColorSwatches colors={EVENT_COLORS} value={block.color} onChange={(hex) => change({ color: hex })} label={`Colour for ${block.title}`} />
        </div>
        {confirming ? (
          <ConfirmDelete
            title={`Delete ${block.title || "this event"}?`}
            onCancel={() => setConfirming(false)}
            choices={[
              {
                label: "Delete",
                onClick: () => {
                  // Kept in Settings → Deleted, so it can be put back later; Undo brings it straight back.
                  update((w) => ({ ...w, blocks: w.blocks.filter((b) => b.id !== blockId), deletedBlocks: [...w.deletedBlocks.filter((b) => b.id !== blockId), block] }));
                  onClose();
                  toast(`Deleted ${block.title}`, {
                    undo: () => update((w) => ({ ...w, blocks: [...w.blocks, block], deletedBlocks: w.deletedBlocks.filter((b) => b.id !== blockId) })),
                  });
                  noteDeleted();
                },
              },
            ]}
          />
        ) : (
          <Button variant="danger" block icon={Trash} onClick={() => setConfirming(true)}>
            Delete event
          </Button>
        )}
      </div>
    </>
  );
}

function WhyDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const { model, index, plan, select, setView } = useApp();
  const course = task.courseId ? model.courseById.get(task.courseId) : undefined;
  const rank = index.rank.get(task.id);
  const blocks = index.blocks.get(task.id) ?? [];
  const risk = index.atRisk.get(task.id);
  const ahead = rank
    ? plan.order
        .slice(0, rank - 1)
        .map((id) => model.tasks.find((t) => t.id === id))
        .filter((t): t is Task => Boolean(t))
        .slice(0, 3)
    : [];

  return (
    <>
      <header className="flex items-start gap-3 p-4 border-b border-line">
        <Button iconOnly icon={ArrowLeft} label="Back to task" onClick={() => select({ kind: "task", id: task.id })} />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-snug">Why this task?</h2>
          <p className="mt-1 text-sm text-muted truncate">{task.title}</p>
        </div>
        <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
      </header>
      <div className="p-4 space-y-4 overflow-y-auto">
        <p className="text-sm leading-relaxed">
          Schedule Smart plans unfinished work by <b className="font-semibold">soonest deadline first</b>, into free gaps that are long enough. Quizzes are
          not split; longer work can be.
        </p>
        <ul className="space-y-2 text-sm">
          <li className="border border-line p-3">
            <SectionLabel className="mb-1">Priority</SectionLabel>
            {rank ? (
              <p>
                #{rank} of {plan.order.length} unfinished items
                {course ? (
                  <>
                    {" "}
                    · <ClassChip code={course.code} color={course.color} />
                  </>
                ) : null}
              </p>
            ) : (
              <p className="text-muted">Not in the current plan window (already done, too far out, or filtered).</p>
            )}
          </li>
          <li className="border border-line p-3">
            <SectionLabel className="mb-1">Due</SectionLabel>
            <p>{task.dueAt ? format(new Date(task.dueAt), "EEEE, MMM d · h:mm a") : "No due date — planned after dated work"}</p>
          </li>
          <li className="border border-line p-3">
            <SectionLabel className="mb-1">Fits in free time</SectionLabel>
            {blocks.length > 0 ? (
              <ul className="space-y-1">
                {blocks.map((b) => (
                  <li key={b.part}>
                    {format(b.start, "EEE MMM d")} · {clockRange(b.start, b.end)} · {duration(b.minutes)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No free gap holds it before the due time.</p>
            )}
            {risk ? (
              <p className="mt-2 text-danger flex gap-1.5">
                <CircleAlert size={15} className="shrink-0 mt-0.5" />
                Short by {duration(risk.shortBy)} before it is due.
              </p>
            ) : null}
          </li>
          {ahead.length > 0 ? (
            <li className="border border-line p-3">
              <SectionLabel className="mb-1">Due sooner than this</SectionLabel>
              <ul className="space-y-1 text-muted">
                {ahead.map((t) => (
                  <li key={t.id}>
                    <TextButton onClick={() => select({ kind: "task", id: t.id })}>{t.title}</TextButton>
                  </li>
                ))}
              </ul>
            </li>
          ) : null}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button icon={ArrowLeft} onClick={() => select({ kind: "task", id: task.id })}>
            Back to task
          </Button>
          <Button
            onClick={() => {
              setView("help");
              onClose();
            }}
          >
            Help
          </Button>
        </div>
      </div>
    </>
  );
}

function CompletedDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const { model, plan, select, setView, now } = useApp();
  const course = task.courseId ? model.courseById.get(task.courseId) : undefined;
  const nextId = plan.order[0];
  const next = nextId ? model.tasks.find((t) => t.id === nextId) : undefined;

  return (
    <>
      <header className="flex items-start gap-3 p-4 border-b border-line">
        <Check size={22} className="text-ok shrink-0 mt-0.5" strokeWidth={2.5} aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-snug">Marked done</h2>
          <p className={`mt-1 text-sm ${task.done ? "line-through text-muted" : "text-muted"}`}>{task.title}</p>
          {course ? (
            <p className="mt-1 text-xs">
              <ClassChip code={course.code} color={course.color} />
            </p>
          ) : null}
        </div>
        <Button iconOnly icon={X} label="Close" onClick={onClose} data-dialog-close="true" />
      </header>
      <div className="p-4 space-y-4 overflow-y-auto">
        <p className="text-sm text-muted leading-relaxed">
          Your plan updates everywhere: the calendar and Tasks stay in sync.
        </p>
        {next ? (
          <div className="rounded-xl border border-line p-3 space-y-2">
            <SectionLabel>Next up</SectionLabel>
            <p className="font-medium">{next.title}</p>
            <Button variant="primary" trailingIcon={ArrowRight} onClick={() => select({ kind: "task", id: next.id })}>
              Review next task
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted">Nothing else is waiting in the plan right now.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setView("calendar");
              onClose();
            }}
          >
            Back to the calendar
          </Button>
          <Button
            onClick={() => {
              setView("tasks");
              onClose();
            }}
          >
            View all tasks
          </Button>
          <Button onClick={() => select({ kind: "task", id: task.id })}>Open this task</Button>
        </div>
        <p className="text-[11px] text-faint">Finished {format(now, "h:mm a")} · {cloudAvailable ? "saved to this device and your account if you're signed in" : "stored only in this browser"}</p>
      </div>
    </>
  );
}
