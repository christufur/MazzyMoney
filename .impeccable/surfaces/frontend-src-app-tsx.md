---
version: 1
slug: "frontend-src-app-tsx"
primary_target: "frontend/src/App.tsx"
related_targets: ["frontend/src/pages"]
---

# Surface: the whole signed-in app (Dashboard, Transactions, Budgets, Accounts, Recurring, Reports, Rules, Connections, Settings)

Mode: Operate. The phone is the main use; desktop keeps full detail (PRODUCT.md). Code-led build.

Audience and job: the owner, on a phone during the day, and later 3 more household adults. Daily loop: sync, review new transactions, see budgets, glance at net worth. Weekly: adjust budgets, check recurring, update manual balances.

Constraints: keep every working feature and API; numbers stay exact (transfers and hidden rows never in totals); the 10-bank limit stays visible on Connections; no invented data.

Chosen direction: the mainstream budgeting-app convention, set by the owner in plain words: "I want this to be more like monarch. I want a very mass market UI UX that goes along with many other finance budgeting apps that are on the marketplace." Then: "I liked the personality from before I just want things to be easy to use and maintanable to keep using over a long time". So the layout and flows follow the convention, and the Kakeibo colours, type and voice stay.

Memorable moment: the dashboard opens on one number, spent this month, with a line that shows this month against last month on the same day.

## Direction contract

THESIS: The familiar budgeting app, done exactly. A person who used Monarch, Copilot or Rocket Money knows every screen at once. It keeps the calm of the household ledger, and it refuses the vibe-coded look the owner rejected: gradient heroes, emoji icons, decorative tiles.

OWN-WORLD: Warm paper canvas (#f6f4ef) with white cards, one card per question, 14px corners, hairline borders. Deep sage for actions and the active place; ink for spending; sage for money in, saved and inside budget; terracotta only for over budget or an error. Each category has one line icon in a soft tinted circle, the same on every screen. Hanken Grotesk, tabular figures, sentence-case headings.

STORY: In seconds the owner sees what is spent and if it is more than last month, then how many transactions wait, then which budgets are close. One thumb is enough: tap a row, change it in a bottom sheet, done. On a desktop the same cards widen into tables and two columns, with all controls in view.

FIRST VIEWPORT: Phone: a 56px header with "Dashboard" and the sync button; month arrows; the spending card with the large number, the cumulative line of this month over a grey last month, income and saved; the review card with one sage button; tab bar with Home, Transactions, Budget, Accounts, More. Desktop: labelled left sidebar, the same header, two columns of cards.

FORM: Dashboard of cards with a fixed left sidebar and phone tab bar; the category standard, kept on purpose. Signature move: the same-day comparison line. seed: none (pinned) by the owner's words quoted above.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
