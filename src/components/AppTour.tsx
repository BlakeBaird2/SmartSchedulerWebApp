"use client";

import { useEffect, useState } from "react";
import { useApp } from "./context";
import { KEYS, writeStored } from "./store";
import { Tour, type TourStep } from "./ui";

const START_EVENT = "prio:start-tour";

/** Shows the walkthrough again, from Settings or the development shortcuts. */
export function startTour() {
  pending = true;
  window.dispatchEvent(new Event(START_EVENT));
}

/** Asked for before the app was on screen (from the welcome pop-up during setup); runs once it is. */
let pending = false;

/**
 * Each step's picture is the real app: the two laptop pictures from the home
 * page, and screenshots of Suggest and Tasks (public/tour), so the walkthrough
 * always shows the design people will see.
 */
function Picture({ src, alt, fit }: { src: string; alt: string; fit: "laptop" | "screen" }) {
  return (
    // Plain <img>: fixed pictures; nothing for the image optimiser to do.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={`h-full w-full ${fit === "laptop" ? "object-contain p-3 bg-surface-2" : "object-cover object-left-top bg-surface"}`}
      decoding="async"
    />
  );
}

/** Four steps: every calendar in one place, dragging work into free time, Suggest, and Tasks. */
const STEPS: TourStep[] = [
  {
    title: "All your calendars in one place",
    body: "Classes, assignments, work and plans from Canvas, Learning Suite, Google, Outlook and Apple show up together on one calendar.",
    picture: (
      <Picture
        src="/landing/laptop.webp"
        fit="laptop"
        alt="Schedule Smart's calendar: a week of classes, lectures, work and the gym, with the planner beside it."
      />
    ),
  },
  {
    title: "Drag work into your free time",
    body: "The planner beside the calendar lists what's due. Drag a task into a free gap and it becomes a block at that time.",
    picture: <Picture src="/landing/drag-to-plan.webp" fit="laptop" alt="Dragging Study for exam from the planner into a free hour, where it becomes a 10:00 to 11:00 AM block." />,
  },
  {
    title: "Not sure where to start? Suggest",
    body: "Suggest picks what to work on next, by what's due soonest and what fits your next free gap. Put it on your calendar in one tap.",
    picture: <Picture src="/tour/suggest.webp" fit="screen" alt="Suggest: Work on now shows Case Write-Up 3 with Put it on at 5:15 PM, and more work worth scheduling beside it." />,
  },
  {
    title: "Everything that's due, in one list",
    body: "Tasks lists all your work, planned or not, most urgent first. Pick a class to narrow it down, and tick things off as you finish.",
    picture: <Picture src="/tour/tasks.webp" fit="screen" alt="Tasks: every assignment with its class, when it's due and how long it takes, each with a box to tick off." />,
  },
];

/**
 * The walkthrough runs only when asked for: "Show me around" in the welcome pop-up,
 * Settings, or /app#tour. Nobody gets it on top of the welcome pop-up uninvited.
 */
export function AppTour({ blocked }: { blocked: boolean }) {
  const { setView } = useApp();
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    const onStart = () => {
      pending = false;
      setAsked(true);
    };
    if (window.location.hash === "#tour") {
      history.replaceState(null, "", window.location.pathname + window.location.search);
      pending = true;
    }
    if (pending) onStart();
    window.addEventListener(START_EVENT, onStart);
    return () => window.removeEventListener(START_EVENT, onStart);
  }, []);

  if (blocked || !asked) return null;

  return (
    <Tour
      steps={STEPS}
      finishLabel="Show my calendar"
      onClose={() => {
        writeStored(KEYS.tour, new Date().toISOString());
        setAsked(false);
        setView("calendar");
      }}
    />
  );
}
