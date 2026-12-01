"use client";

import { ArrowLeft, ArrowRight, CalendarRange, ListChecks, Sparkles } from "lucide-react";
import { useApp } from "./context";
import { Button, Card, CardHeader } from "./ui";

/**
 * Help: the ways to find work and get it done, and what to do if something
 * looks empty. Reachable from the header Help control and from Settings.
 */
export function HelpView() {
  const { setView, setSettingsPanel, setCalMode } = useApp();

  const go = (view: "suggest" | "calendar" | "tasks") => {
    if (view === "calendar") setCalMode("week");
    setView(view);
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <Button icon={ArrowLeft} onClick={() => setView("suggest")}>
          Back to suggestions
        </Button>
        <Button
          onClick={() => {
            setSettingsPanel("about");
          }}
        >
          Settings
        </Button>
      </div>

      <Card>
        <CardHeader level={2} title="Three ways to get work done" hint="Each path ends the same way: find the work, put time aside if you need to, then tick it off. Suggest, Calendar and Tasks always agree." />
        <ol className="mt-4 space-y-3">
          <RouteRow
            icon={Sparkles}
            title="Suggest"
            steps="Open the top “Work on now” card → Put it on at the free time it fits → later, tick it off on Calendar or Tasks"
            onOpen={() => go("suggest")}
          />
          <RouteRow
            icon={CalendarRange}
            title="Calendar"
            steps="Drag the top item in “Plan your open time” onto a free time (or tap a free time → Put it here) → tick it off when it's done"
            onOpen={() => go("calendar")}
          />
          <RouteRow icon={ListChecks} title="Tasks" steps="Find the work (search, or pick Today or a class) → open it → Mark as done" onOpen={() => go("tasks")} />
        </ol>
      </Card>

      <Card>
        <CardHeader level={2} title="If something looks empty" hint="Sample data and real calendars both work. If a day has no free time, try the next day, or open Tasks for everything that is still due." />
        <Button
          className="mt-3"
          trailingIcon={ArrowRight}
          onClick={() => {
            setSettingsPanel("calendars");
          }}
        >
          Open calendar settings
        </Button>
      </Card>
    </div>
  );
}

function RouteRow({
  icon: Icon,
  title,
  steps,
  onOpen,
}: {
  icon: typeof ListChecks;
  title: string;
  steps: string;
  onOpen: () => void;
}) {
  return (
    <li className="rounded-xl border border-line bg-surface p-3 flex items-start gap-3 hover:border-line-strong transition">
      <span className="grid place-items-center h-9 w-9 shrink-0 rounded-lg bg-accent-soft text-accent" aria-hidden>
        <Icon size={18} />
      </span>
      {/* On phones the button goes under the steps, so the words get the full width. */}
      <div className="min-w-0 flex-1 sm:flex sm:items-start sm:gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{title}</div>
          <p className="text-sm text-muted mt-0.5">{steps}</p>
        </div>
        <div className="mt-2.5 sm:mt-0 shrink-0">
          <Button size="sm" onClick={onOpen}>
            Open {title}
          </Button>
        </div>
      </div>
    </li>
  );
}
