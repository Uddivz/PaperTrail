# PaperTrail

PaperTrail is a document order tracker for the Globeia engineering internship take-home. The operations dashboard shows order stages, working-day deadlines, and a daily priority queue. Customers can check their status with an order reference and email.

The app uses React and TypeScript, an Express API, and SQLite through Node’s built-in `node:sqlite` module.

## Run locally

Use Node.js **22.13 or later**. Run these commands from the repository root after cloning.

```sh
npm ci
npm test
npm run dev
```

Open the [Operations dashboard](http://127.0.0.1:5173/) or the [Customer tracker](http://127.0.0.1:5173/track). Try **PT-1003** with **mei.tanaka@example.com**. In Operations, open the same order, put it on hold with a reason, and resume it to see both history entries.

The app loads the 12 sample orders from [orders.json](server/orders.json) into `.data/papertrail.sqlite` on the first run. Restarting preserves changes and history. For a fresh demo, set `PAPERTRAIL_DB` to a new path before starting the app.

## Decisions about the brief

- **Calendar.** Day 1 is the first weekday after receipt. Public holidays are ignored. The demo date is 11 January 2027 in [server/config.ts](server/config.ts) and can be overridden with `PAPERTRAIL_TODAY`. Stage changes use that business date. Audit entries record the actual UTC time of the change.
- **Urgency.** An open order is late after its service due date and at risk through the second working day after today, including orders due today. A hold keeps the original due date and can be late or at risk. Delivered orders are complete. The customer's needed-by date is a separate signal for prioritization.
- **Seed data.** Email matching ignores case and surrounding whitespace. Priya’s two orders are kept because they have different references. PT-1009’s missing hold reason is shown as missing, and staff can resume it to Documents checked. Every newly created hold requires a reason.
- **History.** The import supplies the initial stage. History starts with the first change made in the app. Resuming starts a new visit to the restored stage. If two operators act on the same version, the second request gets a conflict and reloads the record.
- **Customer data.** The lookup checks both reference and email and returns the reference, service, stage, and stage date. Internal hold reasons and audit history stay in Operations. The lookup gives the same error for an unknown reference and an email mismatch.

## Part 2 — Today’s priority queue

The queue recommends up to ten orders. It skips delivered orders and orders on hold, then sorts the rest by the earlier of the service due date and the customer’s needed-by date. Using the earlier date helps the team catch either kind of deadline before it passes. For example, PT-1007 is due on 13 January, and the customer needs it on 12 January, so it ranks using the 12th. Orders that share a deadline are sorted by the oldest stage date, then by order reference. Each row shows which deadline drove its rank.

It would pick badly if a late order can only be moved by an external agency, while an order with a later deadline could be completed in minutes. The current stages don’t tell us who can unblock each order or how long an action will take.

I’d ask which actions the team can do that morning, how long they typically take, and whether following up on a hold should use one of the ten slots.

## Code walkthrough

| File | What to find there |
| --- | --- |
| [shared/orders.ts](shared/orders.ts) | Service targets, stage names, and types shared by the UI and server. |
| [server/rules.ts](server/rules.ts) | Working-day calculations, urgency, stage transitions, and queue ranking. |
| [server/db.ts](server/db.ts) | SQLite tables, seed import, customer lookup, and order updates. |
| [server/api.ts](server/api.ts) | HTTP routes, request validation, and error responses. |
| [src/operations.tsx](src/operations.tsx) and [src/order-drawer.tsx](src/order-drawer.tsx) | The order list, filters, queue, and stage update form. |
| [src/tracker.tsx](src/tracker.tsx) | Customer lookup and plain-language status messages. |
| [tests/orders.test.ts](tests/orders.test.ts) | Working-day boundaries, queue ranking and cap, persistence, and API validation and privacy. |

The stage update form sends the action, operator name, and order version. The API validates the request, then the store checks the version and applies the workflow rules. SQLite updates the `orders` row and inserts an `order_history` entry in one transaction. If either write fails, both roll back. On hold, the order stores its previous stage so Resume can restore it.

## Learning SQLite

SQLite was new to me. I tried the hold and resume flow, inspected the history entries, and followed a walkthrough of the writes in `server/db.ts`. The part I had to work through was how to get back to the original sample data after testing. The app opens the same SQLite file on restart and only inserts sample orders whose references are missing, so the changes persist. Starting with a new database file gives me a clean demo. [Node.js SQLite reference](https://nodejs.org/docs/latest-v22.x/api/sqlite.html)



## Scope and next steps

The app runs locally. Operators enter their name for the change history, as allowed by the brief. A public deployment would need authenticated operations access and rate limits for customer lookup. Before expanding the queue, I’d ask the operations lead which orders the team can actively unblock and how long common actions take.

I estimate about 4-5 hours of active work so far, including AI-assisted implementation, testing, documentation, and demo preparation.
