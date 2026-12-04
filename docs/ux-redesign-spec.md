# Claim kit redesign spec — guided journey (draft for review, 2026-11-20)

Status: **spec only. Not implemented.** Waiting for review by Vlad, the Perplexity board, Aristotle (copy) and Napoleon (UX). Research and audit: `docs/ux-research-2026-11-20.md`.

## Goals
- A first-time, non-technical visitor knows what to do within 5 seconds and reaches a ready-to-send message in under 90 seconds.
- One headline and **one primary button** per step. Body copy ≤ ~25 words per step; anything longer goes behind a **"Why?"** disclosure.
- The made-up example is opt-in ("See an example"), not the default wall.

## Unchanged constraints
Brand "Says delivered, isn't here" · pure `src/claim.js` evaluate (same gates: wait not over, look list incomplete, still in transit/pickup, window closed → no template) · `data/entities.json` unchanged · demo-kit.js v0.1.0 gates for the example replay (no timer crosses the look gate) · aria-live announcements on step change and copy · full keyboard path · `prefers-reduced-motion` honoured · CSP `connect-src 'self'` · no network, no model calls · mobile-first (390 px) · "Not legal advice" visible on every step (one line).

## Layout
- **Top bar:** brand · "How it works" link.
- **Progress:** "Step 2 of 5" + five dots (labels on desktop: What happened · Dates · Looked · Deadline · Message). Completed dots are buttons to go back.
- **Step card:** H1 (one question or one answer) · ≤25 words · inputs as chips/large targets · optional "Why?" disclosure.
- **Sticky bottom bar (mobile) / inline (desktop):** one primary button + a quiet "Back" text link. Primary is disabled with a reason line until the step is answered ("Pick one to continue").
- **Footer line:** "Not legal advice · Nothing you type leaves this device."
- Each step change: focus moves to the new H1; aria-live announces "Step 3 of 5: Have you looked?". URL hash `#step-3` so Back/Forward work.

## Step 0 — Landing (replaces today's first screen)
- **H1:** "Tracking says delivered, but it isn't here?"
- **Body (19 words):** "Get your deadline, who to contact first, and a message ready to send. Free. Takes about a minute."
- **Primary CTA:** **"Start"**
- **Secondary (text link):** "See an example" → loads the typical USPS case straight into Step 4 with a "Made-up example" banner and the demo-kit replay.
- Trust row (3 small icons): "Free · No sign-up · Stays on this device".

## Step 1 — What happened?
- **H1:** "What does tracking say?"
- **Chips (single choice, radio group):**
  - "Delivered, but I can't find it" → continue
  - "Out for delivery" / "Still in transit" → **soft stop card:** "It's still moving. Check back after the delivery date." CTA "Start over"
  - "Held at a pickup point or locker" → soft stop: "Collect it from the pickup point first." + Why?
- **Then (same screen, appears after a pick):** "Who did you buy from or ship with?" chips with logos-as-text: **Amazon · eBay · Etsy · USPS · UPS · FedEx**. "Not sure?" disclosure: "Bought on a marketplace? Pick the marketplace. Mailed it yourself? Pick the carrier."
- **Primary CTA:** **"Continue"**

## Step 2 — Dates
- **H1:** "When did it ship and arrive?"
- **Body:** "We only ask for the dates [Amazon] counts from."
- **Fields shown per entity (others hidden):**
  - USPS: "Date mailed"
  - UPS: "Scheduled delivery date"
  - FedEx: "Ship date"
  - Amazon: "Date tracking said delivered"
  - eBay / Etsy: "Estimated delivery date" + optional "Date you messaged the seller"
- "Today" is taken from the device; a small "Change today's date" link exposes the as-of field (needed for the example and for testing).
- Where it went (chips): "House or porch · Apartment or building". Signature recorded? (chips) "No / not sure · Yes". Both optional, defaulting as today.
- **Primary CTA:** **"Continue"**
- **Why?** "Each company counts its deadline from a different date. Using the wrong one can make you miss it."

## Step 3 — Have you looked?
- **H1:** "Have you looked everywhere?"
- **Body (21 words):** "Packages are sometimes marked delivered up to 2 days early. Tick only what's true. We'll show your message once all are ticked."
- **Checklist (large tap rows):**
  - "Around the door, lobby, mailroom or locker"
  - "Asked people at home, neighbors or building staff"
  - "Checked my mailbox and any pickup point"
  - "I still don't have it"
- Live counter: "2 of 4 checked".
- **Primary CTA:** **"See my deadline"** (always enabled; if not all ticked, Step 4 shows the deadline and steps but the message card says "Tick all 4 to unlock your message" with a "Back to checklist" button).
- **Why?** "Carriers and marketplaces ask you to look first. This kit never drafts a message that claims you looked if you didn't."

## Step 4 — Your deadline and who to contact first
- **H1 (answer):** "Contact USPS by November 30" (pattern: "Contact {who} by {date}"; if a wait is running: "Wait until {date}, then contact {who}"; if closed: "The published window closed on {date}")
- **Countdown card:** big number "**10 days left**" · "until Mon, Nov 30, 2026" · tag "Source checked Nov 16" (link to the official page).
- **Status timeline (horizontal, scrollable on mobile; vertical list for screen readers):**
  Mailed Oct 1 → Wait over Oct 16 → Said delivered Oct 20 → **Today Nov 20** → Deadline Nov 30.
  States: done (filled), today (ring + label "You are here"), upcoming (outline), closed (struck through, red). Reduced motion: no animated fill.
- **"Who to contact, in order" cards (max 3, one line each):**
  1. "Start a Missing Mail search on usps.com"
  2. "If it was insured: file a claim"
  3. (marketplaces) "No reply in 3 business days? Ask eBay to step in"
- **Primary CTA:** **"Get my message"** (or "Tick all 4 to unlock" → back to Step 3 if the look gate is open; or hidden with "Why can't I get a message?" if the window closed or a wait is running).
- **Why this date?** disclosure: today's "Why this deadline" text.

## Step 5 — Your message, ready to send
- **H1:** "Your message is ready"
- **Body (17 words):** "Copy it, fill in the brackets, and send it through USPS's Missing Mail form or email."
- **Card:** Subject line + body (same template text as today), with editable [brackets] highlighted. Optional fields inline above the card: "Tracking number" · "Order number" (fill into the template live).
- **Primary CTA:** **"Copy message"** → becomes "Copied ✓" (aria-live "Message copied").
- **Secondary:** "Open USPS Missing Mail" (external link, user click only) · "Start over".
- **"What happens next" card (3 lines):** "USPS will reply by email" / "Keep your receipt and photos" / "Your deadline: Nov 30 — set a reminder". Copy per entity comes from the entity row's steps, not invented.

## Example mode ("See an example")
- Banner, sticky above the progress bar: "Made-up example · USPS to an apartment · [Try your own]".
- Opens on Step 4 with the demo-kit replay as the timeline: **"Play the timeline"** (single button; Space toggles, R resets). The replay stops at the look gate; the gate button reads **"Mark as looked (example only)"**. Your own checklist stays empty.
- "Try your own" exits example mode and goes to Step 1 with nothing pre-filled.

## Copy rules
- Words to avoid on screen → replacement: "published window" → "deadline"; "as-of date" → "today"; "anchor" → (don't say); "indemnity claim" → "insurance claim"; "verified" → "source checked {date}"; "template" → "message".
- Sentence case, verbs first, numerals for dates and counts.
- Long method text stays on method.html; the home page only links to it.

## What gets removed or moved
| v1 element | Where it goes |
| --- | --- |
| 27-word H1 for the sample case | Step 4 H1 pattern, only in example mode or for your own case |
| Facts + source line in header | Countdown card tag + timeline |
| Always-visible sample letter | Step 5 only |
| Replay with 4 buttons + key hints | Example mode, 1 button; key hints in aria-describedby |
| "What to do, in order" (closed) | Step 4 "Who to contact" cards (open, max 3) |
| "How this works, and its limits" | method.html (link in top bar) |
| 16-field form | Steps 1–3, max 4 inputs per step, irrelevant dates hidden |

## Acceptance checks (for implementation)
- Unit: existing 25 tests pass unchanged (logic untouched). Add step-routing tests (per entity, which date field shows; soft stops for in-transit/pickup).
- E2E (Playwright, no-network): keyboard-only run from Start to Copied; each step has exactly one `.btn-primary` visible; ≤ 30 words of visible body copy per step (excluding inputs and Why? content); focus lands on H1 after every step; aria-live fires; reduced-motion run; 0 non-local requests; 0 CSP violations; mobile 390 px and desktop 1440 px screenshots per step.
- Word count of the landing screen ≤ 40.

## Open questions for reviewers
1. Should Step 0 exist, or should "What does tracking say?" be the landing H1 directly (one fewer tap)?
2. Countdown wording when a wait is still running: "Wait 3 more days" vs "You can contact USPS from Nov 23".
3. USPS: show the separate Missing Mail search wait (7 days after mailing, per usps.com summary) once verified on the official page?
4. Keep the two optional chips (destination, signature) or drop them from v2?

---

## v2 decisions (2026-11-20, after Napoleon, GPT-6.2 Sol and Claude Sonnet 5.5 reviews) — these override the draft above

1. **No Step 0.** First screen: H1 "Says delivered, but it isn't here?", subline "Get your deadline and a message ready to send. Free, no sign-up, stays on this device.", the first question, and a quiet "See an example" link.
2. **One question per screen, 6 steps:** 1 Where did you buy it? → 2 What does tracking say? → 3 Date → 4 Your plan → 5 A few quick checks → 6 Your message. "Step X of 6".
   - Q1 chips: Amazon · eBay · Etsy · I shipped it myself · Not sure. Visible line: "Bought on Amazon, eBay or Etsy? Pick that, even if USPS delivered it." "I shipped it myself" reveals USPS / UPS / FedEx chips. "Not sure" shows a short helper and keeps Continue disabled.
   - Q2 chips: Delivered, but I can't find it · Out for delivery · Still on the way · Waiting at a pickup point or locker. Delivered reveals "Did anyone sign for it? No or not sure / Yes" (feeds the *-signature template). UPS only: "Where was it left? House or porch / Apartment or building" (feeds release_exclusion_note). Non-delivered → soft-stop card with one primary "Start over".
3. **Dates:** one labelled date per company (Aristotle's per-company H1s). Today from the device, "Not today? Change the date" link. USPS service: data has one row (15-day wait); the Priority Mail Express 7-day wait is stated behind "Why?" rather than asked.
4. **Plan screen:** H1 always leads with a date ("Contact USPS by Mon, Nov 30" / "You can contact USPS from Mon, Nov 23" + "3 days from now" + quiet "Deadline Nov 30" / "{Company}'s deadline passed on {date}"). Up to 3 rows: Do now · Opens {date} · File by {date}, each with a Ready / Wait / Urgent (≤7 days) / Closed state. "Days left" only for rows with status "verified". "File a claim" only where the source says claim; otherwise "contact" / "open a case" / "report". "Add to calendar" .ics generated on-device (blob download). Closed: primary "See who to contact anyway".
   - USPS Missing Mail search (7 days from mailing) **verified 2026-11-20** on https://www.usps.com/help/missing-mail.htm (robots.txt allows /help/); added to entities.json as `missing_mail_search` and shown as its own row.
5. **Checks:** H1 "A few quick checks", 3 boxes ("I still don't have it" dropped). Primary "Get my message" enabled when all 3 ticked; "Skip, I've checked" link. The message is blocked only when a required wait is unmet (one-line reason).
6. **Message:** inline fields for every placeholder present (name, address, tracking, order), "N blanks left", official link beside the draft, Copy → "Copied, not sent". 3-line "What happens next" from the entity row (no unsourced lines; "USPS will reply by email" not used).
7. **Rule:** primary disabled until the step is answered, with a visible hint; exactly one primary per screen in a sticky bottom bar; Back link; ≤25 body words per step; longer text behind "Why?".
8. **Example mode:** opt-in, "Made-up example" banner, opens on the plan screen; demo-kit replay still stops at the look gate.
9. **Logic:** `src/claim.js` evaluate() and its gates unchanged. New pure `src/plan.js` (plan rows, H1 parts) and `src/ics.js` (calendar file) build on evaluate().
10. **Copy:** Aristotle's docs/copy-v2.md mapped onto this order; his "Next: have you looked?" becomes "Next: quick checks". Q1 copy is new in his voice.

## v3 decisions (2026-11-23, Vlad's Nov 21 picks; reviews from docs/ux-research-2026-11-20.md, v2 decisions above, Aristotle's copy-v2, own red-team; no fresh Perplexity round, which was out of credits)

1. **Two screens, paste first.** Screen 1 is one paste box ("Paste a tracking or order number"), an optional "When did it say delivered?", a Never arrived / Arrived damaged toggle, one primary, and "Try an example: UPS · Amazon order · Tracking page". About 40 words at 390px (measured: 42).
2. **Offline detection (src/detect.js).** Sure formats: UPS 1Z…, USPS 94/93/95 22-digit and AA123456789US, FedEx 12/15-digit, Amazon TBA… and 3-7-7 order IDs, eBay 2-5-5, Walmart 7-8, store #1234. Collisions never guess: 20 or 22 digits from 92 → USPS / FedEx chips; 15 digits from 2000 → Walmart / FedEx; 10 digits → Etsy / a store. Pasted page text yields the carrier, number, delivered date, mailing date, signature and not-yet-delivered status. A carrier named in the text settles a collision.
3. **Magic moment.** A confident paste goes straight to the answer: the chip snaps in, and 450 ms later screen 2 appears. Typing never auto-advances. Reduced motion turns off the snap and the delay. Kill test: paste then Copy, 2 actions, about 0.9 s scripted, on desktop and at 390px.
4. **Screen 2 = the answer.** The H1 is the action and date ("File a UPS claim by Thu, Jan 21" / "Wait until Tue, Nov 24, then contact Amazon"), with a one-line why. Below sits the date line with the editable "Said delivered ▾" (today, yesterday, 2–3 days ago, pick a date), then the filled message, primary Copy, Add to calendar (or "Remind me {date}" while waiting), and the official page. Folded below: "Before you send" (the row's look steps), Common questions, and the source with its checked date. From and Problem selects let you switch without going back. Back keeps the input.
5. **Guard.** A guessed date always reads "Guessing it said delivered: yesterday ▾" with a dashed border, right beside the date it drives. If the guess changes the main advice across the presets, it says "This depends on the delivered date. Set it to be sure." Any edit that changes the advice shows "The date changed the advice." USPS and FedEx count from the mailing or ship date. Without that date they state the rule only (never a date), plus an inline "Mailed on" field.
6. **No invented policy.** Rules come from claim.js, plan.js and entities.json, which are unchanged. Walmart and storefronts have no row, so they get "No deadline on file. Check {name}'s help page." with no link. Damage windows show only where the row's steps mention damage (UPS, FedEx). Everywhere else it reads "Damage rules: check {name}'s page".
7. **The look gate becomes a fold.** The v2 tick-boxes are dropped, for minimum clicks. The message still says you checked, and "Before you send" lists the checks. A wait still holds the message ("Ready to send from {date}"). A closed window still shows no message.
8. **v2 kept at v2.html** only for test continuity. Delete it before any publish.
9. **New lines for Aristotle's sweep** are marked `NEW-COPY` in src/answer.js and web/app.js.
