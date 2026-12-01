"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageSquareHeart, Moon, Sun } from "lucide-react";
import { timeAgo } from "@/lib/ui";
import { useApp } from "./context";
import { NotificationsButton } from "./Notifications";
import { resetEverything, useTheme } from "./store";
import { SsIcon } from "./SsIcon";
import { AccountMenuSection, openSignIn } from "./Account";
import { cloudAvailable, useCloud } from "./cloud";

/**
 * The bar across the top: the name on the left, the three views in the middle
 * (Suggest, Calendar, Tasks; Due dates is off for now), the profile on the right.
 * + New lives in the planner and on Tasks. Refresh, Settings and Help are in the
 * profile menu.
 */
export function Topbar() {
  const { view, setView } = useApp();
  return (
    <header className="ss-topbar">
      <button className="ss-brand" onClick={() => setView("suggest")} aria-label="Schedule Smart, go to suggestions">
        <span>Schedule Smart</span>
      </button>
      <nav className="ss-nav" aria-label="Primary navigation">
        <button aria-current={view === "suggest" ? "page" : undefined} onClick={() => setView("suggest")}>
          <SsIcon name="spark" />
          Suggest
        </button>
        <button aria-current={view === "calendar" ? "page" : undefined} onClick={() => setView("calendar")}>
          <SsIcon name="calendar" />
          Calendar
        </button>
        <button aria-current={view === "tasks" ? "page" : undefined} onClick={() => setView("tasks")}>
          <SsIcon name="list" />
          Tasks
        </button>
      </nav>
      <div className="ss-actions">
        <SignInButton />
        <NotificationsButton />
        <ProfileMenu />
      </div>
    </header>
  );
}

/** Signed out: a plain Sign in button beside the profile, where people look for it. */
function SignInButton() {
  const cloud = useCloud();
  if (!cloudAvailable || cloud.user || cloud.status === "loading") return null;
  return (
    <button className="ss-signin-top" onClick={openSignIn}>
      Sign in
    </button>
  );
}

/** "Blake Baird" → "BB". */
function initials(name: string | null | undefined): string | null {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.length ? (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() : null;
}

function ProfileMenu() {
  const { ws, snapshot, now, syncing, sync, setView, openFeedback } = useApp();
  const cloud = useCloud();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const status = syncing ? "Refreshing…" : snapshot.at ? `Calendars refreshed ${timeAgo(snapshot.at, now)}` : "Calendars not read yet";

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        className="ss-avatar"
        onClick={() => setOpen((o) => !o)}
        aria-label="Open profile"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {cloud.user?.photo ? (
          // Their account picture, from Google or Apple.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cloud.user.photo} alt="" referrerPolicy="no-referrer" />
        ) : ws.demo ? (
          "SS"
        ) : (
          (initials(cloud.user?.name ?? cloud.user?.email) ?? "ME")
        )}
      </button>
      {open ? (
        <div className="ss-menu" role="menu" aria-label="Profile">
          <div className="ss-menu-head">
            <strong>{ws.demo ? "Sample data" : "Your calendars"}</strong>
            <span aria-live="polite">{status}</span>
          </div>
          <AccountMenuSection onDone={() => setOpen(false)} />
          <button role="menuitem" onClick={() => void sync()} disabled={syncing}>
            <SsIcon name="refresh" size={16} /> {syncing ? "Refreshing…" : "Refresh calendars"}
          </button>
          <hr />
          {/* Light or dark, for this device (the same choice as Settings → Appearance). The menu stays open to show it. */}
          <div className="ss-menu-theme" role="group" aria-label="Light or dark">
            <span>Appearance</span>
            <div className="ss-menu-seg">
              <button type="button" role="menuitemradio" aria-checked={theme === "light"} aria-label="Light" title="Light" onClick={() => theme !== "light" && toggle()}>
                <Sun size={16} aria-hidden />
              </button>
              <button type="button" role="menuitemradio" aria-checked={theme === "dark"} aria-label="Dark" title="Dark" onClick={() => theme !== "dark" && toggle()}>
                <Moon size={16} aria-hidden />
              </button>
            </div>
          </div>
          <button role="menuitem" onClick={go(() => setView("settings"))}>
            <SsIcon name="settings" size={16} /> Settings
          </button>
          <button role="menuitem" onClick={go(() => setView("help"))}>
            <SsIcon name="help" size={16} /> Help
          </button>
          <button role="menuitem" onClick={go(openFeedback)}>
            <MessageSquareHeart size={16} aria-hidden /> Send feedback
          </button>
          <Link role="menuitem" href="/about">
            <SsIcon name="home" size={16} /> Home page
          </Link>
          {ws.demo ? (
            <>
              <hr />
              <button role="menuitem" onClick={go(resetEverything)}>
                <SsIcon name="calendar" size={16} /> Use my own calendars
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * App-wide messages, one slim line each under the bar: sample data, a calendar
 * that couldn't be read, or classes a school calendar brought in that the student
 * hasn't said are theirs.
 */
export function Notices() {
  const { ws, snapshot, setView } = useApp();
  const broken = ws.feeds.filter((f) => f.enabled && snapshot.feeds[f.id]?.error);
  return (
    <>
      <ClassesNotice />
      {ws.demo ? (
        <div className="ss-notice" role="note">
          <SsIcon name="spark" size={14} />
          <span className="min-w-0 truncate">
            <strong>Sample data.</strong> Nothing here is real.
          </span>
          <span className="ss-notice-actions">
            <Link href="/">Home page</Link>
            <button onClick={resetEverything}>Use my own calendars</button>
          </span>
        </div>
      ) : null}
      {broken.length > 0 ? (
        <div className="ss-notice" data-tone="warning" role="alert">
          <span className="min-w-0 truncate">
            <strong>{broken.length === 1 ? `${broken[0].name} couldn't be read.` : `${broken.length} calendars couldn't be read.`}</strong>{" "}
            {broken.length === 1 ? snapshot.feeds[broken[0].id]?.error : "Their last good copies are still shown."}
          </span>
          <span className="ss-notice-actions">
            <button onClick={() => setView("settings")}>Check calendars</button>
          </span>
        </div>
      ) : null}
    </>
  );
}

/**
 * Classes the student hasn't decided on: everything a school calendar brought in
 * the first time, or a course it picked up later (a new term, a class they now
 * TA). Ones that look like they aren't theirs are already left out; this says so,
 * and Looks right keeps things as they are.
 */
function ClassesNotice() {
  const { ws, model, update, openClassPicker } = useApp();
  // Sample data has nothing to sort out.
  if (ws.demo) return null;
  const open = model.courses.filter((c) => !c.decided && model.feedById.get(c.feedId)?.enabled);
  if (open.length === 0) return null;
  const feeds = [...new Set(open.map((c) => c.feedId))];
  const source = feeds.length === 1 ? (model.feedById.get(feeds[0])?.name ?? "Your school calendar") : "Your school calendars";
  const left = open.filter((c) => c.hidden).length;
  const settle = () =>
    update((w) => {
      const courseEdits = { ...w.courseEdits };
      for (const c of open) courseEdits[c.id] = { ...courseEdits[c.id], hidden: c.hidden };
      return { ...w, courseEdits };
    });
  return (
    <div className="ss-notice" role="note">
      <SsIcon name="list" size={14} />
      <span className="min-w-0 truncate">
        <strong>
          {source} added {open.length === 1 ? "a class" : `${open.length} classes`}.
        </strong>{" "}
        {left ? `${left} that ${left === 1 ? "doesn't" : "don't"} look like yours ${left === 1 ? "is" : "are"} left out.` : "Untick any you TA or aren't taking."}
      </span>
      <span className="ss-notice-actions">
        <button onClick={() => openClassPicker(feeds.length === 1 ? feeds[0] : null)}>Choose classes</button>
        <button onClick={settle}>Looks right</button>
      </span>
    </div>
  );
}
