---
name: Mazzy Money
description: A familiar, calm budgeting app on warm paper. Phone first.
colors:
  background: "#f6f4ef"
  foreground: "#22252b"
  card: "#ffffff"
  primary: "#3d6355"
  primary-foreground: "#ffffff"
  primary-tint: "#e6eee9"
  muted: "#efece4"
  muted-foreground: "#676359"
  border: "#e4e0d6"
  input: "#d0cabc"
  ring: "#4f7a6a"
  positive: "#4f7a6a"
  positive-ink: "#3d6355"
  positive-tint: "#e6eee9"
  negative: "#a34f2c"
  negative-tint: "#f8ebe3"
  compare: "#b5ae9f"
  cat-blue: "#3f6485"
  cat-teal: "#2f6d71"
  cat-green: "#3d6b4f"
  cat-amber: "#8a5a1f"
  cat-rose: "#9c4a55"
  cat-violet: "#6d5786"
  cat-slate: "#676359"
typography:
  hero:
    fontFamily: "Hanken Grotesk Variable, system-ui, -apple-system, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: "2.5rem"
    letterSpacing: "-0.025em"
    fontFeature: "'tnum' 1"
  figure:
    fontFamily: "Hanken Grotesk Variable, system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "1.875rem"
    fontFeature: "'tnum' 1"
  title:
    fontFamily: "Hanken Grotesk Variable, system-ui, -apple-system, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: "1.75rem"
  section:
    fontFamily: "Hanken Grotesk Variable, system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "1.75rem"
  body:
    fontFamily: "Hanken Grotesk Variable, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
  control:
    fontFamily: "Hanken Grotesk Variable, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  small:
    fontFamily: "Hanken Grotesk Variable, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  xl: "18px"
  2xl: "22px"
  full: "9999px"
spacing:
  inline: "8px"
  row: "12px"
  card-phone: "16px"
  card-desktop: "24px"
  page-desktop: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  button-primary-desktop:
    height: "36px"
  button-outline:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  button-outline-hover:
    backgroundColor: "{colors.muted}"
  button-destructive:
    backgroundColor: "{colors.negative}"
    textColor: "{colors.card}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "4px 12px"
    height: "44px"
  sheet:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-phone}"
  sheet-desktop:
    padding: "{spacing.card-desktop}"
  nav-item:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  nav-item-active:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.primary}"
  icon-badge:
    rounded: "{rounded.full}"
    size: "40px"
  tooltip:
    backgroundColor: "{colors.foreground}"
    textColor: "{colors.background}"
    typography: "{typography.small}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  error-banner:
    backgroundColor: "{colors.negative-tint}"
    textColor: "{colors.negative}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
---

# Design System: Mazzy Money

## Overview

**Creative North Star: "The Household Ledger"**

The app looks and works like the budgeting apps that people know: white cards, a left sidebar, a phone tab bar, category icons and simple charts. A new user must not have to learn the layout.

The character is in the colour and the voice. The page is warm paper. Text is ink. Sage is for action and for money in. Terracotta is a warning, so it is rare. The words are plain and calm. Overspending is stated as a fact, never as a fault.

The phone is the main use, with one thumb. A desktop shows more at the same time, never less. The look to stay away from, in the owner's words, is "vibe-coded": gradient hero cards, emoji icons and generic Tailwind cards.

**Key Characteristics:**
- One white card for each question, on a warm paper page.
- Large figures, small titles.
- Hairlines first, very soft shadows second.
- One accent colour, deep sage.
- The same icon and hue for a category on every screen.
- The same-day line on the dashboard: this month in ink, last month in grey.

The tokens are in `frontend/src/index.css`. That file is the source of truth. If this document and that file differ, correct this document. The theme is light only.

## Colors

Warm neutrals carry the screen. Colour has a job each time it appears.

### Primary
- **Deep Sage** (#3d6355, `primary`): buttons, links, the active place in the navigation, the "to review" dot and count, switches that are on, and progress.
- **Sage Tint** (#e6eee9, `primary-tint`): behind the active navigation item, a selected choice and a quiet count.

### Secondary
- **Sage** (#4f7a6a, `positive`): marks for income, saved money, net worth, and a budget bar that is inside its budget. It is also the focus ring.
- **Sage Ink** (#3d6355, `positive-ink`): text for money in and saved money. Use it for text; use Sage for bars and lines.

### Tertiary
- **Terracotta** (#a34f2c, `negative`): over budget, an error, a bank that needs a new login, an old balance, and a delete action. Nothing else.
- **Terracotta Tint** (#f8ebe3, `negative-tint`): behind an error message.

### Neutral
- **Warm Paper** (#f6f4ef, `background`, class `bg-canvas`): the page, the header, the day headings in a list, and row hover.
- **White** (#ffffff, `card`): cards, sidebar, tab bar, inputs and dialogs.
- **Ink** (#22252b, `foreground`, class `text-ink` or `bg-ink`): text, amounts, and all spending lines and bars.
- **Quiet Grey** (#676359, `muted-foreground`): labels, dates and other second lines. It is 6:1 on white and 5:1 on muted.
- **Linen** (#efece4, `muted`): bar tracks, segmented controls, category chips and loading shapes.
- **Hairline** (#e4e0d6, `border`, class `border-rule`): card edges, row lines and chart grids.
- **Field Edge** (#d0cabc, `input`): edges of inputs and outline buttons.
- **Last Month Grey** (#b5ae9f, `compare`): the line of the month before. It is too light for text.

### Category hues
Seven muted hues (`cat-blue`, `cat-teal`, `cat-green`, `cat-amber`, `cat-rose`, `cat-violet`, `cat-slate`) are for category and account icons only. The icon has the full hue; its circle has 12% of that hue on white. `frontend/src/lib/category.ts` gives each category its icon and hue. Do not use these hues for charts, text or sections.

### Named Rules
**The Money Colour Rule.** Spending is ink. Money in and saved money are sage. Going over a budget is terracotta. Budget bars are the one place where spending shows as sage: the colour there answers "am I inside my budget?".

**The Rare Terracotta Rule.** If a calm, correct screen shows terracotta, something is wrong. Ordinary spending is never terracotta.

**The Two Signals Rule.** Colour never carries the meaning alone. Over budget also says "over". Money in has "+" in a list, or a label such as "Income". An old balance says "Old balance".

**The Token Rule.** Do not write a hex colour in a component. Use a class (`text-ink`) or a variable (`var(--foreground)`).

## Typography

**Display, Body and Label Font:** Hanken Grotesk Variable (with system-ui, -apple-system, sans-serif). It is bundled from `@fontsource-variable/hanken-grotesk`; there is no font request to another server.

One family does all the work. Figures are tabular on the whole page, so amounts line up.

### Hierarchy
- **Hero** (600, 2.25rem / 2.5rem, `text-hero`): the main number of a page. At most one for each page.
- **Figure** (600, 1.5rem / 1.875rem, `text-figure`): a second-level amount. The `Figure` component steps down to 1.125rem on a phone.
- **Title** (600, 1.375rem / 1.75rem, `text-title`): the page `h1`. The page shell draws it.
- **Section** (600, 1.125rem / 1.75rem, `.section-label`): the `h2` at the top of a card.
- **Body** (400 or 500, 1rem / 1.5rem, `text-base`): sentences, names and amounts in rows. Empty-state text stops at 42 characters.
- **Control** (500, 0.875rem / 1.25rem, `text-sm`): buttons, links, navigation and support lines.
- **Small** (400 or 500, 0.75rem / 1rem, `text-xs`): dates, account names, chart axes. `.col-label` is this size at weight 500, for desktop column headings.

### Named Rules
**The Three Text Sizes Rule.** Normal text is 16, 14 or 12 pixels. Do not write `text-[15px]` or another free size.

**The Figures Lead Rule.** Weights are 400, 500 and 600. Titles stay small so that the amounts lead. Names and amounts in rows are never 12 pixels.

**The Whole Amount Rule.** Amounts use `tabular-nums` and never break or shorten. A long name shortens with `truncate` instead.

## Layout

The content column stops at 1200px. Page padding is 16px on a phone and 32px from 768px. Cards have 16px padding on a phone and 24px from 768px. The space between cards is 16px on a phone and 24px from 768px.

- **Phone, under 768px:** a sticky 56px header, a bottom tab bar of 64px plus the safe area, one column. Tabs: Home, Transactions, Budgets, Accounts, More.
- **Tablet, 768px to 1023px (`md`):** a 64px header and an 88px rail with the icon above its label.
- **Desktop, from 1024px (`lg`):** a 240px sidebar with the label beside the icon, and two columns of cards where the page needs them. The dashboard is 3:2.

CSS classes do the ordinary changes at `md`. Use `usePhoneLayout()` only when the phone needs a different component, not a different size. It is true under 768px. Something sticky under the header uses `top-14 md:top-16`.

The first useful rows must be visible without a scroll at 375x667 and at 1280x800. On a phone, the dashboard shows balances first, then one review line, then the month.

### Named Rules
**The One Card Rule.** One `.sheet` answers one question. A card never goes inside a card. Inside a card, separate parts with a hairline.

**The Thumb Rule.** Main controls are 44px high on a phone. The small button is 40px, which is the minimum. Nothing scrolls sideways at 360px.

## Elevation & Depth

Depth is a hairline first. Shadows are ink at 4 to 7 percent, so that nothing looks like a sticker. Only something that really floats gets more than the smallest shadow.

### Shadow Vocabulary
- **xs** (`0 1px 2px rgb(34 37 43 / 0.04)`): cards, inputs and checkboxes.
- **sm** (`0 1px 3px rgb(34 37 43 / 0.06)`): chart tooltips and the active tab.
- **md** (`0 4px 16px rgb(34 37 43 / 0.07)`): menus and select lists.
- **lg** (`0 8px 32px rgb(34 37 43 / 0.07)`): dialogs and bottom sheets, over a black layer at 50%.

Colour changes on hover have no movement. Use opacity and transform for things that enter or leave, for 150 to 300 ms. Dialogs open in 200 ms. Charts do not animate. Do not animate width or height. `index.css` turns all motion off for a person who asks for reduced motion.

### Named Rules
**The Hairline First Rule.** To separate two things, use space, then a hairline. Do not use a stronger shadow.

## Shapes

- Controls, menus and hover areas have gently rounded corners (10px).
- Cards and desktop dialogs are a little rounder (14px).
- Phone bottom sheets have 22px at the top corners only.
- Icon badges, bars, counts, switches and month arrows are fully round.
- Lines are 1px and solid. Bars in charts have 4px top corners.

Icons are Lucide line icons. The normal size is 16px in buttons, 20px in the sidebar and 24px in the tab bar.

## Components

Look in `frontend/src/components/shared/` before you make a part. Use what is there.

| You need | Use |
| --- | --- |
| A card | `.sheet`, with a `.section-label` heading |
| A list row | `.row-line last:border-b-0` |
| A full empty state | `EmptyState` |
| A tooltip on an icon-only button | `Hint` |
| A labelled amount | `Figure` |
| A merchant or bank logo | `LogoBadge` |
| A category or account icon | `IconBadge` with `categoryIcon()` or `accountIcon()` |
| Month arrows | `MonthStepper` |
| A failed load or save, with a way out | `ErrorBanner` |
| A wrong value in one field, under that field | `FieldError` |
| One time range out of a few | `RangePicker` |
| A loading state | `Skeleton`, in the shape of the content |
| A short result message | `toast` |
| A form or a choice | `Dialog` or `Sheet` |
| A delete question | `AlertDialog` |

### Buttons
Calm and solid. They have 10px corners and medium 14px text.
- **Sizes:** default 44px on a phone and 36px on a desktop; `sm` 40px and 32px; `icon` 44px and 36px; `icon-sm` 40px and 32px. The `xs` size is 32px on a phone, so do not use it for a phone action.
- **Primary:** Deep Sage with white text. One for each question on the screen.
- **Outline:** white with a Field Edge line. Use it for the other choices.
- **Ghost:** no edge. Use it for quiet actions in a row or header.
- **Destructive:** Terracotta with white text. Use it only to confirm a delete or a removal.
- **States:** hover changes the fill, focus shows a 3px sage ring, disabled is 50% opacity.
- **Icon only:** give it an `aria-label`, and put `Hint` around it with the same words. Do not use the `title` attribute.

### Chips
Small and quiet. A category chip is a Linen pill with the category icon in its hue and an arrow, because you can press it. Ordinary facts are plain text, not pills. "Pending" may be a small outlined pill in the desktop table.

### Cards / Containers
White, 14px corners, one hairline, the xs shadow. A heading can have one small text link or one short fact at the right. A list or table fills the card, with hairlines between its rows.

### Inputs / Fields
White, 10px corners, Field Edge line. They are 44px high on a phone with 16px text, and 36px on a desktop with 14px text. Focus makes the edge sage with a 3px ring. An error makes the edge terracotta. Each field has a visible label. A placeholder only shows an example or a format. A wrong value shows its message when you leave the field, and the message goes away on the next edit. An empty field is not wrong until you save.

### Navigation
The sidebar and the tab bar come from one list in `SidebarLayout.tsx`. The active item is Deep Sage; in the sidebar it also has a Sage Tint fill. A sage count shows transactions to review. A terracotta dot shows that a bank needs a login.

### Rows
A row has a round badge, a name with one quiet line below, and the amount at the right. The whole row is the target when it opens something. Its hover fill is Warm Paper. On a phone, a transaction opens in a bottom sheet.

### Dialogs and sheets
`Dialog` and `AlertDialog` are bottom sheets on a phone and centred windows from 768px. `Sheet side="bottom"` does not scroll by itself: put `overflow-y-auto` on tall content.

Dialogs here open from state, not from a Radix trigger. `Dialog`, `AlertDialog` and `Sheet` already call `useReturnFocus()`, so focus goes back to the button that opened them. If you use a Radix content part directly, or pass your own `onOpenAutoFocus` or `onCloseAutoFocus`, keep this behaviour.

A delete question names the thing: "Delete the Groceries budget?". The confirm button says "Delete budget". The safe choice is `AlertDialogCancel`; it gets the first focus.

### Logos and icons
`LogoBadge` shows a round logo. While logos load, when there is none, or when the image fails, it shows the `IconBadge` you gave it. Always give it the fallback icon and always write the name beside it.

### Empty states
`EmptyState` has a picture, a heading, one or two short sentences, and the action to do now. When filters hide everything, the action is "Clear filters". "All caught up" needs no action. A small card inside a page with data uses one plain sentence, without a picture.

### Charts
Use Recharts. Lines are 2px. An area fill under a line is 8 to 10 percent. The grid is solid, horizontal hairlines only. Bars are at most 24px wide. Axis text is 12px in Quiet Grey. Two or more series need a legend. A dashed line is only for the budget limit. Set `isAnimationActive={false}`.

### Balances
`spendableBalance()` in `frontend/src/lib/balance.ts` chooses the amount and its word. Every screen that shows a daily balance must use it.

| Word | Meaning |
| --- | --- |
| available | What the bank says can be spent now |
| current | The bank gives no available amount, so this is the stored balance |
| owed | The balance of a card or a loan |
| in credit | The card company owes you |
| Old balance, from … | The bank needs a new login, so the amount is not fresh |
| Not updated yet | The bank has never sent a balance |

`updatedLine()` gives the age of the oldest balance in the group. It does not count banks that need a login, because those rows carry their own "Old balance" line.

**The Card Credit Rule.** Available credit is not money you have. Show it only as a second line ("$4,880.00 available credit"). Never add it to cash or to a total.

### Money and differences
- `money()` shows cents. Use it in rows, tables and tooltips.
- `moneyWhole()` shows whole dollars. Use it in sentences and summary cards.
- `wholeDiff(a, b)` rounds both amounts first, then subtracts. Use it when a difference stands beside two whole-dollar amounts, so that the reader's own sum agrees.
- In transaction lists, `signedAmount()` puts "−" before spending and "+" before money in.
- Transfers and hidden rows are never in a total. The server removes them; do not add them again.

### Fresh data
`useFreshData()` asks the banks again when the app opens or comes back to the front and the data is more than 30 minutes old. It runs once, in `App.tsx`. A page with bank data calls `onSynced()` and loads again without a loading state. If the sync fails, the stored numbers stay, with their age beside them. A button starts a sync with `syncNow()`.

### Illustrations and logos: where they come from
The six files in `frontend/src/assets/illustrations/` are original SVG drawings, made for this project by a coding agent. They are `welcome`, `connect-bank`, `budgets`, `bills`, `reports` and `caught-up`. They use ink outlines with paper, sage and a little terracotta. They are decoration, so their `alt` text is empty.

Merchant and bank logos are not in the repository. They come from Plaid while the app runs. A merchant logo is an https address that the browser loads. A bank logo is image data that the server stores and sends from `/api/logos`. Do not add company logos to the source.

### Add a page
1. Make `frontend/src/pages/Name.tsx`. Put the content in `SidebarLayout` with a `title`. The shell draws the only `h1`. Put page buttons in `actions`; they must fit beside the title on a 375px screen. For a page below another page, use `back`.
2. In `App.tsx`, add the page with `lazy()` and a route inside `ProtectedRoute`.
3. In `SidebarLayout.tsx`, add it to `MAIN` (daily use) or `MANAGE` (setup). Without `phone: true` it goes under More. The tab bar has room for four pages and More, so do not add a fifth tab.
4. Build it from `.sheet` cards and the shared parts. Do not copy a shared part into the page.
5. Give it a loading state, an error state, an empty state and a filtered-to-nothing state, if it can have them.
6. If it shows bank data, listen with `onSynced()`. Link to filtered transactions with `transactionsLink()`.
7. Add a small test. Look at the page at 375, 820 and 1280 pixels wide, and use it with the keyboard.

To add a category, add it to `backend/src/services/categories.ts`, then give it an icon and hue in `frontend/src/lib/category.ts`. Without this it gets the grey "Other" icon.

## Do's and Don'ts

### Do:
- **Do** use the shared parts in `components/shared/` and the tokens in `index.css`.
- **Do** keep phone actions 44px high, and never less than 40px.
- **Do** write short, plain, sentence-case words. Start a button with a verb: "Connect a bank", "Clear filters", "Delete budget".
- **Do** say what happened and what to do next in an error. Example: "Could not delete this budget. Try again."
- **Do** keep the calm reflection sentence on the dashboard: facts first, then what is over.
- **Do** show how old a balance is, and show "Old balance" when the bank needs a login.
- **Do** keep text contrast at 4.5:1 or more.
- **Do** use hairline rows in a `.sheet` for each list or table.

### Don't:
- **Don't** use gradients, glass, blur, glow, emoji icons, decorative tiles or coloured side stripes.
- **Don't** put small uppercase labels above headings.
- **Don't** add a new accent colour or tint a whole section for decoration.
- **Don't** use terracotta for ordinary spending.
- **Don't** put a card inside a card.
- **Don't** add available card credit to cash.
- **Don't** make text lighter with opacity. Use `text-muted-foreground`.
- **Don't** use a pill for a plain fact.
- **Don't** label a button "OK", "Submit" or "Continue".
- **Don't** state a cause or a number that the data does not prove.
- **Don't** blame the person or use slogans.
