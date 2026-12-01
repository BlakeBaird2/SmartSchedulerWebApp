# Schedule Smart

Your classes, your job and the rest of your life on one calendar, and a plan for
exactly what to work on in every free gap.

Paste in calendar links from Canvas, Learning Suite, Google, Outlook or Apple.
SmartScheduler finds your classes and assignments on its own, works out when you are free,
and fills that time with the work that is due soonest.

No account needed: anyone can open it and start. Signing in with Google is
optional and keeps the same setup on your phone and laptop (Firebase; see
[`FIREBASE_SETUP.md`](FIREBASE_SETUP.md)). Without the Firebase keys the app
needs no environment variables at all.

> **Submitting the Low-Fidelity Prototype?** The paste-ready submission text and a rubric checklist are in [`SUBMISSION.md`](SUBMISSION.md).

## Pages

- **`/`** — the home page for newcomers, in the app's design. First the tagline,
  "Too many calendars? Regain control with one tool.", then the picture:
  hand-drawn Google Calendar, Canvas, Apple Calendar and Learning Suite icons
  (`public/landing/`) in an arch, with arrows curving down from each into a still
  of the calendar page on a drawn laptop, with an iPhone beside it showing the
  phone layout (plainly a picture, not something to click; both keep their
  layouts, scaled down, on a phone). Below it, what SmartScheduler does, with
  big **Get started** and **Try it with sample data** buttons and a hand-drawn
  arrow to Get started. The page is set in Nunito, rounded to suit the icons
  (the app, and the screens drawn on the laptop and phone, keep DM Sans). Where to find each calendar
  link is explained during setup. It is rendered on the server, so it shows up at
  once and search engines can read it. Anyone who already has calendars in their
  browser skips it and goes straight to their plan.
- **`/about`** — the same home page, for people who already use SmartScheduler. It never
  skips ahead to the app; Settings → **About SmartScheduler** links to it.
- **`/design`** — the design library: every component the screens are built
  from, drawn live, with when to use it and why it exists. Code in
  [`src/components/ui`](src/components/ui); the screen-by-screen usability review
  is in [`DESIGN_REVIEW.md`](DESIGN_REVIEW.md).
- **`/study`** — the unmoderated usability test: one link for participants
  (instructions, four tasks in the app with screen + voice recording, survey).
  **`/study/results`** is the team's page for the CSV export and video clips.
  See [`USABILITY_TEST.md`](USABILITY_TEST.md).
- **`/app`** — SmartScheduler itself. `/app#demo` opens it with sample data, unless that
  browser already has calendars of its own.

## What it does

The interface follows the Figma Make prototype **"Smart Calendar Scheduler
Prototype"** (its layout, fonts, colours, icons and phone breakpoints). The styles
live in [`src/app/schedule-smart.css`](src/app/schedule-smart.css), with an `ss-`
prefix on every class.

The brand colour is a bright azure blue (`#1b6ce0`, the `--brand` / `--ss-brand`
tokens): buttons, switches, ticks, focus rings and accent labels use it, with white
text at 4.9:1. In dark mode it becomes a light sky blue (`#6aa9ff`) with navy text.

- **Calendar** — "Plan your open time" on the left: every task still to schedule,
  ordered by due date or length, narrowed to one class (or school only,
  or personal), with a search that looks through all of it. Each card is striped in its class's
  colour. **Drag a task onto the calendar** (grab the card anywhere) to schedule
  it for as long as its estimate. On a phone, swipe the card sideways toward the
  calendar and it lifts at once, or hold it for a moment; swiping up and down
  still scrolls the list.
  The task is picked up at its card's size; over the calendar it glides into
  the slot it would drop into, at its real length, so letting go leaves it there.
  Scheduled work leaves the list and the next task moves up.
  - It opens on today. The week shows all seven days, Monday to Sunday, and
    the month is a click away. A class's events say which class they're for by
    its full name ("Lecture · ACC 200 · Principles of Accounting"), with as much
    as fits; the month adds the class code to events with a generic name.
    Canvas only gives a class's code, so its full name can be typed in **Which
    classes are yours?** or added from any of its events (**Add its full name**).
    Coloured like Google Calendar: solid blocks with white titles in Google's
    own event colours — Work in Peacock blue, School in Tangerine, Personal in
    Sage — and work you scheduled in Lavender, drawn Soft by default (a light
    tint with a bold edge; Solid, Outline and Striped are the other looks in
    Settings → *Appearance*); time a calendar marks free is outlined. Today is Google's blue
    circle and now is its red line. In the month, timed events are a coloured
    dot, the time and the title; all-day events are filled bars. Anything that
    has ended turns a lighter tint of its colour. The colours were checked for
    colour-blind separation, light and dark.
  - **Colour themes** (Settings → *Appearance*, or click the Work /
    School / Personal key above the calendar): Classic (Google's colours, as
    above) and nine vivid palettes from coolors.co — Bright Spark, Neon Pop,
    Electric, Tropical, Sherbet, Ultraviolet, Rainbow, Retro Diner and Coastal,
    each used with its exact Coolors colours. Each
    gives School, Work, Personal and scheduled tasks their own colour; every
    one keeps text at 4.5:1 or better (WCAG AA) and its four colours clearly
    apart (`src/lib/themes.ts`, checked by its tests). Text on any colour is
    white or near-black, whichever reads better. **Make your own** changes any
    of the four colours, and warns when text on one would be hard to read.
    A single calendar or class can have its own colour too, and one event can
    be coloured from its details; the most specific choice wins (event, then
    class, then calendar, then theme). Colours sync with your account.
  - Drag scheduled work to move it, drag its bottom edge to change its length,
    or drag it back onto the planner to take it off. Every change has Undo.
  - On a phone, press and hold an event to move it, and hold its bottom edge a
    little longer (0.6 s) to change its length, so a swipe or scroll that starts
    on an event never grabs it. Picking something up gives a short buzz on
    Android and, on iPhone (iOS 18 and later), Safari's haptic tick
    (`src/components/haptics.ts`).
  - Events from your calendars (classes, shifts, personal plans, your weekly
    times) can be dragged and resized too, and in the month moved to another
    day. Calendar links are read-only, so the move is Schedule Smart's own: the
    message says the calendar still has its time, the event's details say where
    it was with **Put it back**, and the planner plans around the new time. If
    the calendar itself changes that event, its new time wins.
  - Any event or task can be deleted from its details, including ones from
    your calendars (a cancelled class, an assignment that doesn't apply). A
    repeating event asks: **Just this one** or **Every one of them**. Its time is
    free for the planner. Calendars aren't changed; Undo, or Settings →
    Calendars → *Deleted*, puts it back. A single deleted event its calendar
    later moves shows again. Deleting every one of a class time you entered
    removes that class time.
  - Nothing on the calendar lights up while you drag; anything can go anywhere.
    While you drag a task, everything after its deadline greys out, with a red
    DUE line. In the month view, dropping a task on a day puts it in that day's
    first free time.
  - Click or tap any empty time to add something there, as in Google Calendar:
    it starts on the half hour clicked, an hour long, with a placeholder on the
    grid. Pick **Event** (a name and how long) or **Task** (due date, class,
    estimate and priority; it's scheduled right there), or put a task from your
    to-do list there with **Put it here**.
  - Overlapping events are laid out as in Google Calendar: ones that start close
    together share columns, each reaching partway under the next; one that starts
    later, inside another, goes on top of it, nudged in a few pixels and running to
    the right edge, so the one underneath still shows its title and a sliver of
    its side.
  - Phones: the planner and one day side by side, or three days with the planner
    closed. Swipe left or right for the next or previous days, and tap the small
    calendar with today's date to come back to today.
    Pinch with two fingers, as in Google Calendar's app: spread them to make
    the hours (and every event) taller, or bring them together to shrink the
    hours until the whole day fits. The time between your fingers stays under
    them, and the size is remembered on that device (`prio:cal-zoom`).
- **Tasks** — your plan as a checklist. It lists what you've put on your
  calendar, in the order you'll do it, a day at a time (time that passed
  without it being ticked off shows first, as **Missed**). Tick something off
  and it slides down to **Done** at the bottom; untick it and it goes back.
  A floating bar at the top switches between **Planned**, **Not planned**
  (work with no time yet, most urgent first) and **Everything**, has a
  **classes** dropdown (All classes until you tick the ones to show), searches,
  and shows or hides what's done.
- **Due dates** — off for now (not in the navigation; `src/components/DueDatesPage.tsx`
  is kept for when it comes back, and an old link to it opens the calendar).
- **Add** (in the planner, or on Tasks) — an **Event** or a **Task**, as in Google
  Calendar. An event is a name and a time (date, start, end): it takes that time
  on the calendar, the planner plans around it, and opening it lets you rename,
  recolour or delete it. A task is a name, class or area, due, due time,
  estimate (up to 8 hours) and priority, and goes on the to-do list.
- **Priority** — calendar feeds don't carry it, so it follows the due date until
  you pick one in a task's details. (There are no points: an iCal link can't say
  what an assignment is worth.)
- Also: ticking work off folds it away with Undo; **New** marks work a class
  calendar added since you last looked; each morning it asks whether to put
  yesterday's unfinished work back;
  any event can be recoloured with Google Calendar's colours.
- **Notifications** (the bell, top right) — due dates that moved and work added or
  removed, with a red count of what's new. **Clear all** hides them for good: the
  app remembers what was cleared, so a later refresh doesn't bring the same
  changes back.
- **Profile menu** (top right) — sign in, refresh calendars, Settings, Help.

## How the plan is made

Two steps, kept simple on purpose so you can always tell why it says what it says.

1. **Find the gaps.** Each day has working hours (8 AM–10 PM by default).
   Everything busy on your calendars, plus any weekly busy times you add, is cut
   out, class times included, with a little breathing room either side (10
   minutes by default). What's
   left, if it's at least 20 minutes long, is free time.
2. **Fill them, soonest deadline first.** Going through the gaps in order, each
   gets the most urgent unfinished work that fits. If the most urgent thing is
   too long for a short gap, the next thing that fits goes there instead, so
   short gaps still get used. Longer work is split across gaps in pieces of at
   least 25 minutes; quizzes are never split. Nothing is scheduled after its
   own due time, and there's a daily limit (4 hours by default) that only work
   due within a day can go past.

Every kind of work has a starting estimate (reading 30m, assignment 1h,
project 2h, exam 3h of study). Open any item to change how long it needs, which
is also how you tell SmartScheduler you are part-way through. Exams on a class calendar
automatically get a "Study for …" task before them.

The code is in [`src/lib/planner.ts`](src/lib/planner.ts), with tests in
[`src/lib/__tests__/planner.test.ts`](src/lib/__tests__/planner.test.ts).

The **Plan** screen uses this plan. The **Calendar** shows only the time you
scheduled yourself, and the planner treats it as busy. Work you scheduled is
planned where you put it; work whose time has passed is planned again.

**Scheduled time** is stored shaped like a Google Calendar event (`start`,
`end`, `title`, `color`, `externalId`), so a later two-way sync can map it
across. See `ScheduledBlock` in [`src/lib/types.ts`](src/lib/types.ts).

## Adding calendars

Every calendar app can give you a private link to a calendar (called iCal, ICS or
webcal). SmartScheduler reads that link, so it always sees the latest version.

| Where | How to get the link | Notes |
| --- | --- | --- |
| **Canvas** | Calendar → **Calendar Feed** (bottom of the right-hand column) | One link covers every class. Each assignment links back to Canvas. |
| **Learning Suite** | A course's Schedule → its calendar (iCal) link | One link per class. |
| **Google Calendar** | Settings → pick the calendar → Integrate calendar → **Secret address in iCal format** | School and work Google accounts sometimes have this switched off by an administrator. |
| **Outlook** | Outlook on the web → Settings → Calendar → Shared calendars → **Publish a calendar** → copy the ICS link | "Can view when I'm busy" is enough if you'd rather not share titles. |
| **Apple (iCloud)** | Calendar sharing → turn on **Public Calendar** → copy the link | Anyone with this link can read the calendar, so keep it to yourself. |
| **Anything else** | Any iCal, ICS or webcal link | Work rosters, sports schedules, clubs. |

Each calendar is either **School** (its entries become classes and assignments)
or **Personal** (its entries only mark you as busy and never turn into homework).
SmartScheduler picks one when you add a link and you can switch it at any time.

**Choosing your classes.** A Canvas link can't be split: it brings every course on
the account, including ones you TA, last term's, sandboxes and pages that aren't
classes (orientation, advisement, clubs). So after you add a school calendar,
SmartScheduler asks **Which classes are yours?** and lists every class it found.
Ones that look like they aren't yours start unticked, with the reason: a name
like "TA", "Teaching Assistants", "Sandbox" or "Template"; a page such as
orientation or a library guide; or nothing due or on in the last three weeks (an
earlier term). Untick any others you don't take. A class left out drops out
everywhere — its work, its class times and its changes in the bell — and you can
bring it back from **Choose classes** under the calendar in Settings. When a
calendar picks up classes later (a new term, a class you start TAing), a line under
the top bar says so, and the same rules decide which start out left out.

**Staying up to date.** These links are live. SmartScheduler re-reads every calendar when
you open it, when you come back to the tab, and every 30 minutes while it's open.
Google and Apple reflect changes within minutes; Outlook can take a few hours to
republish.

**If a link won't add,** the message says why and what to copy instead. The
common one: Google's "public address" only works for calendars shared with
everyone, so use the "Secret address in iCal format". Canvas can also label a
class with an unhelpful code like "All Sections"; SmartScheduler looks for the real code in
section names, and you can tap any class under its calendar to rename it.

**Due times.** Canvas sends work due at 11:59 PM as a date with no time.
SmartScheduler reads that as 11:59 PM on that day in your time zone (an earlier
version read it as the first moment of the day, which put it on the evening
before for students in the Americas; the first refresh after the fix corrects
those dates without reporting them as changes). Times always show in your
browser's time zone.

**What a calendar link can't tell SmartScheduler.** Feeds say when work is due, not whether
you handed it in. When you first add a school calendar, anything already past due
is assumed done (you can untick it). After that, tick things off as you finish
them.

## Your data

- Calendar links, classes, done marks and settings are stored **in your browser**
  (localStorage). If you sign in with Google (optional, when the deployment has
  Firebase set up), the same setup is also kept in your account so it stays the
  same on every device you sign in on; only you can read it, and **Delete my
  account data** removes it. Calendar contents are never stored there.
  Setup opens by asking whether to sign in, and someone who uses the app
  without signing in is asked again now and then (**Not now** waits a week,
  **Don't ask again** stops it; the profile menu and Settings always offer it).
  Details: [`FIREBASE_SETUP.md`](FIREBASE_SETUP.md).
- The server has one job: fetch a calendar link you send it, turn it into
  classes, work and busy time, and send that back. It stores nothing and logs
  nothing about the calendar.
- **Using more than one device:** Settings → *Copy setup link*. Opening that link
  on your phone or laptop brings your calendars, classes and choices across. The
  setup travels in the part of the URL after `#`, which browsers never send to a
  server. It contains your private calendar links, so only send it to yourself.

Because the server fetches any link it's given, it refuses links that point at
private or internal network addresses, checks every redirect, and caps the size
and time of each download (see [`src/lib/server/fetchFeed.ts`](src/lib/server/fetchFeed.ts)).

## Why not the Canvas API?

Canvas's API needs either a personal access token or a developer key issued by
each school. Canvas's API policy doesn't allow an app used by many people to ask
them for personal tokens, and developer keys have to be approved school by
school. The Canvas **Calendar Feed** needs neither and works at every school, so
SmartScheduler uses that. The trade-off is that SmartScheduler can't see whether something was
submitted, which is why you tick things off yourself.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000 (the app itself is at /app)
npm test           # parser, planner, workspace and timeline tests
npm run lint
```

No configuration is needed. Pick **Try it with sample data** on the home page to
see it working without any calendars.

## Testing the entry states (prototype)

SmartScheduler is currently styled as a **low-fidelity prototype**: greys and one accent
colour, a sketch font, square outlined boxes, and wireframe drawings of the app (`src/components/LandingSketches.tsx`) in place of pictures.
Every entry screen leads with the same sentence — *"See exactly what to work on
in every free gap of your day."* — and has one primary (accent) button. The
wireframe rules are at the end of `src/app/globals.css`; the shared pieces
(`PrototypeNotice`, `PrototypeBadge`, `CapabilityHero`, `WirePlaceholder`) are in
`src/components/Prototype.tsx`.

What the browser stores decides which state you see (all in localStorage).
Keys keep a legacy `prio:` prefix for compatibility; the product name is **SmartScheduler**.

| Key | Meaning |
| --- | --- |
| `prio:tour` | Set when the walkthrough is finished or skipped. It only runs when asked for (Settings → Help & about, or `/app#tour`). |
| `prio:ws` | Calendars and choices, including scheduled time, estimates, event colours and what happens to unfinished work. Calendars here + finished setup = returning user. |
| `prio:new` | Work a class calendar added since you last looked (task id → when it showed up). |
| `prio:ui` | Includes `setupDone`, current view, and settings sub-panel. |
| `prio:signin-ask` | When the "keep your schedule on all your devices?" pop-up may ask again, or `never`. |
| `prio:device`, `prio:cloud` | Only when signed in: this device's id, and the account plus the setup it last agreed on with it (see `FIREBASE_SETUP.md`). |

**Quickest way:** run `npm run dev`. A small **Dev: entry states** box sits in the
bottom-left corner with one-click shortcuts to each state below. It only exists
in development (`NODE_ENV=development`) and is not in production builds.

**By hand** (works in any build; a private/incognito window is a clean first visit):

| State | How to reach it | What to check |
| --- | --- | --- |
| First visit | New private window → `/` (or `/about`, `/app`, `/app#demo`) | No pop-up: the page opens straight away. The **Prototype** tag in the header marks it as an early version. |
| Home `/` | Private window → `/` | Capability sentence is the biggest thing; **Start planning** is the only accent button. |
| About `/about` | `/about` (never redirects) | Same, with **Open SmartScheduler** as the primary button. |
| New user `/app` | Private window → `/app` | Onboarding: capability first, then (when sign-in is set up) sign in with Google or **Not now**; on the calendars step, **Try sample data** (soft yellow, beside **Continue** at the bottom right) opens the app with sample data, and **Continue** goes on once a calendar is added; then class meeting times (when a school calendar has classes) with **Back**, and **Open my calendar**. Working hours are set in Settings, not during setup. |
| Sample data `/app#demo` | Private window → `/app#demo` | Plan screen with the capability above the "Sample data" note; **Done** is primary. |
| Returning user `/app` | After the demo (or real calendars), open `/app` again, or `/` (redirects to `/app`) | Plan screen, capability first, **Done** primary; nothing pops up. |

**Ways to get work done (same outcome: mark productive work done):**

1. **Plan** → open a free gap → choose a task → review / Why this task? → **Done**
2. **Calendar** → drag the next task from the to-do list onto a free time (or open a free gap → **Put it here**) → tick it off
3. **Upcoming** or **Classes** → open a task → review → **Done**

Help (header) lists these routes. See [`SUBMISSION_NOTES.md`](SUBMISSION_NOTES.md) and [`SCREEN_INVENTORY.md`](SCREEN_INVENTORY.md).

To start over without a private window, run this in the browser console, then
reload: `Object.keys(localStorage).filter(k => k.startsWith("prio:")).forEach(k => localStorage.removeItem(k))`.
Settings → Start over → **Remove everything** clears calendars and settings but keeps the theme and
whether the walkthrough was seen.

See [`FIVE_SECOND_TEST.md`](FIVE_SECOND_TEST.md) for five-second test results (preliminary; two participants).

`npm run dev` accepts links whose site resolves to a private network address
(common on campus Wi-Fi and VPNs). A production build refuses them unless started
with `FEED_ALLOW_PRIVATE_HOSTS=1`, which is only for testing on your own machine.
Never set it on a public deployment.

## Team contributions

Team responsibilities below map to the **professor’s Low-Fidelity Prototype rubric**
(the full ~200-point group assignment). Labels like “A / B / C” are only our
internal shorthand — not official professor section titles.

| Team member | Git identity (from history) | Responsibility (rubric + app areas) | Git evidence |
| --- | --- | --- | --- |
| **Grace Farnsworth** | `gracefarns` / `gmfarnz@byu.edu` | **First Impressions** — low-fidelity look and early-stage (prototype) notice; entry screens signify the overarching capability. App areas: home `/`, `/about`, first screen of `/app`, overall look. Also owns First Impressions research / five-second testing for the team. | Genuine commits under `gracefarns`: `packages`, `modified package.json`, `fixed package.json`. Her low-fidelity look and entry-screen work was built with an AI coding agent on `Graces-branch`, so those commits are authored as Claude. |
| **Blake Baird** | `Blake Baird` / `blakebaird2@gmail.com` | **Design System & Usability** — design library and component reuse; conventions, attention, grouping, and usability principles. App areas: shared components (`src/components/ui`), Plan, Calendar, Upcoming, Classes. See also [`DESIGN_REVIEW.md`](DESIGN_REVIEW.md) and `/design`. | Multiple genuine commits under Blake Baird (e.g. planner/classes/feeds, class times, Wi‑Fi/dev server, PR merges). Later design-library / walkthrough commits on this branch are authored as Claude — still part of Blake’s owned product areas. |
| **Hannah Galindo** | `Hannah Galindo` / `hannahgalindo013@gmail.com` | **Flows, Goal & Submission** — fully functional, non-linear, goal-driven flows; instructions followed. App areas: onboarding, Settings, dialogs, new screens (goal notice, Help, free-gap / why / completion), deployment, and submission documentation (`SUBMISSION_NOTES.md`, `SCREEN_INVENTORY.md`). | Genuine commit under Hannah Galindo: `0f79fe0` *Complete goal flows and submission requirements*. An earlier agent-host baseline commit also appears under her name — graders should weigh the product commit. |

See [`SUBMISSION_NOTES.md`](SUBMISSION_NOTES.md) and [`SCREEN_INVENTORY.md`](SCREEN_INVENTORY.md).
First Impressions five-second results are in [`FIVE_SECOND_TEST.md`](FIVE_SECOND_TEST.md) (preliminary; no design change claimed from that test alone).

## Deploy it (free)

**Vercel (primary):** push `main` to GitHub, then at [vercel.com/new](https://vercel.com/new)
import the repo and Deploy. Framework preset: Next.js. Build command:
`npm run build`. No environment variables are needed; to turn on signing in and
syncing between devices, add the four Firebase ones in
[`FIREBASE_SETUP.md`](FIREBASE_SETUP.md) and redeploy. After deploy, open the
public URL in an **incognito** window on a phone and a laptop (no login).

Step-by-step checklist (including where to paste the URL): [`SUBMISSION_NOTES.md`](SUBMISSION_NOTES.md).

**Public URL:** https://schedulesmart.vercel.app (the old https://smartschedulerwebapp.vercel.app still works)

**Docker:**

```bash
docker build -t smartscheduler .
docker run -p 3000:3000 smartscheduler
```

## Project layout

```
src/app/page.tsx            the home page (src/components/Landing.tsx)
src/app/app/page.tsx        the app
src/app/api/feed/route.ts   the only server endpoint: read one calendar link
src/lib/feeds/              link checks, provider detection, the iCal parser, sample data
src/lib/server/fetchFeed.ts safe fetching of user-supplied links
src/lib/planner.ts          finding gaps and filling them
src/lib/model.ts            merging calendars and your choices into classes, work and events
src/lib/workspace.ts        what the browser stores, checked on the way back in
src/lib/sync.ts             refreshing every calendar
src/lib/changes.ts          spotting moved, added and removed work
src/lib/timeline.ts         a day in order, and "what now"
src/lib/todos.ts            the to-do list: what's on it, its order, priority and colours
src/lib/blocks.ts           scheduled time: snapping, moving and resizing
src/lib/newWork.ts          work that's new since you last looked
src/lib/eventColors.ts      Google Calendar's event colours, and which events share one
src/lib/deleted.ts          events and work the student deleted
src/lib/themes.ts           colour themes, contrast checks, and your own colours
src/app/schedule-smart.css  the Figma prototype's look (ss- classes)
src/components/             the interface: Topbar, CalendarView, PlannerPanel, TasksPage, AddTaskDialog
```
src/lib/deleted.ts          events and work the student deleted
src/lib/themes.ts           colour themes, contrast checks, and your own colours
