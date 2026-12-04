# Claim kit copy v2: plain-language pass

Aristotle, Nov 20 2026. For Tesla (build) and Napoleon (UX). Local only; nothing publishes until Vlad reviews it and says yes.
Written against Napoleon's order: **1 Tracking → 2 Dates → 3 Deadline → 4 Looked → 5 Message**, with the landing screen merged into Step 1.
Brand stays **"Says delivered, isn't here"**. Rules: sentence case, verb first, numerals, at most about 25 words of body copy per step, and "Not legal advice" on every step.

## Global

| Where | Current (spec / v1) | Proposed |
| --- | --- | --- |
| Progress dot labels | What happened · Dates · Looked · Deadline · Message | Tracking · Dates · Deadline · Looked · Message |
| Progress text | Step 2 of 5 | Step 2 of 5 *(keep)* |
| aria-live on step change | Step 3 of 5: Have you looked? | Step {n} of 5: {H1 of that step} |
| Disabled-button reason | Pick one to continue | Pick one to continue *(keep)* |
| Back link | Back | Back *(keep)* |
| Top bar link | How it works | How it works *(keep)* |
| Footer | Not legal advice · Nothing you type leaves this device. | Not legal advice · Nothing you type leaves this device. *(keep)* |
| v1 notice summary | This restates published claim windows. | We show each company's own deadline, checked on the date shown. |

## Step 1: Tracking (landing screen merged in)

| Where | Current | Proposed |
| --- | --- | --- |
| H1 | Tracking says delivered, but it isn't here? | Says delivered, but it isn't here? |
| Body (≤25 words) | Get your deadline, who to contact first, and a message ready to send. Free. Takes about a minute. | Find your deadline, who to contact first, and a message ready to send. About a minute. *(15 words)* |
| Trust row | Free · No sign-up · Stays on this device | Free · No sign-up · Stays on this device *(keep)* |
| Question label | What does tracking say? | What does tracking say? *(keep)* |
| Chip | Delivered, but I can't find it | Delivered, but I can't find it *(keep)* |
| Chip | Out for delivery | Out for delivery *(keep)* |
| Chip | Still in transit | Still on the way |
| Chip | Held at a pickup point or locker | Waiting at a pickup point or locker |
| Soft stop (on the way) | It's still moving. Check back after the delivery date. | It's still on the way. Come back after the expected delivery date. |
| Soft stop (pickup) | Collect it from the pickup point first. | Pick it up there first. Not there? Come back and choose "Delivered, but I can't find it." |
| Soft stop button | Start over | Start over *(keep)* |
| Second question | Who did you buy from or ship with? | Where did you buy it, or who shipped it? |
| Visible helper line (replaces "Not sure?") | Bought on a marketplace? Pick the marketplace. Mailed it yourself? Pick the carrier. | Bought on Amazon, eBay or Etsy? Pick that, even if USPS delivered it. Mailed it yourself? Pick the carrier. |
| Company chips | Amazon · eBay · Etsy · USPS · UPS · FedEx | *(keep)* |
| Secondary link | See an example | See an example *(keep)* |
| Primary button | Start / Continue | Continue |

## Step 2: Dates

Make the H1 the one question that matters for the company the visitor picked, rather than one generic H1.

| Where | Current | Proposed |
| --- | --- | --- |
| H1 (generic) | When did it ship and arrive? | Per company: see the rows below |
| H1, USPS | When did it ship and arrive? | When did you mail it? |
| H1, FedEx | — | When did it ship? |
| H1, UPS / eBay / Etsy | — | When was it due to arrive? |
| H1, Amazon | — | When did tracking say delivered? |
| Body | We only ask for the dates [Amazon] counts from. | {Company} counts your deadline from this date, so it's the only one we need. |
| Field, USPS | Date mailed | Date mailed *(keep)* |
| Field, UPS | Scheduled delivery date | Date it was due |
| Field, FedEx | Ship date | Date it shipped |
| Field, Amazon | Date tracking said delivered | Date tracking said delivered *(keep)* |
| Field, eBay / Etsy | Estimated delivery date | Date it was due |
| Optional field, eBay / Etsy | Date you messaged the seller | Date you messaged the seller (if you did) |
| Today link (was "As-of date") | Change today's date / As-of date | Not today? Change the date |
| Chip label | Where it went | Where was it left? |
| Chips | House or porch · Apartment or building | House or porch · Apartment or building *(keep)* |
| Chip label | Signature recorded? | Did anyone sign for it? |
| Chips | No / not sure · Yes | No or not sure · Yes |
| v1 hint | Used when the published window is counted from the mailing date. | *(delete; the H1 now says it)* |
| v1 hint | Marketplace windows are often counted from the estimated delivery date. | *(delete; the H1 now says it)* |
| Why? | Each company counts its deadline from a different date. Using the wrong one can make you miss it. | Each company starts the clock on a different date. Use the wrong one and you could miss your deadline. |
| Primary button | Continue | Continue *(keep)* |

## Step 3: Your deadline (now comes before "Looked")

| Where | Current | Proposed |
| --- | --- | --- |
| H1, open | Contact USPS by November 30 | Contact {company} by {Mon, Nov 30} |
| H1, wait running | Wait until {date}, then contact {who} | You can contact {company} from {Mon, Nov 23} |
| Line under the wait H1 | — | {3 days} from now |
| H1, closed | The published window closed on {date} | {Company}'s deadline passed on {date} |
| Countdown | 10 days left · until Mon, Nov 30, 2026 | 10 days left · until Mon, Nov 30, 2026 *(keep)* |
| Source tag | Source checked Nov 16 | Rule checked Nov 16 on {usps.com} *(link)* |
| Timeline label | Mailed Oct 1 | Mailed Oct 1 *(keep)* |
| Timeline label | Wait over Oct 16 | Can contact from Oct 16 |
| Timeline label | Said delivered Oct 20 | Said delivered Oct 20 *(keep)* |
| Timeline label | Today Nov 20 / You are here | Today, Nov 20 · You are here *(keep)* |
| Timeline label | Deadline Nov 30 | Deadline Nov 30 *(keep)* |
| Card heading | Who to contact, in order | Who to contact, in order *(keep)* |
| Contact card 1 (USPS) | Start a Missing Mail search on usps.com | Start a Missing Mail search on usps.com *(keep)* |
| Contact card 2 (USPS) | If it was insured: file a claim | Insured? File an insurance claim |
| Contact card (eBay) | No reply in 3 business days? Ask eBay to step in | No reply in 3 business days? Ask eBay to step in *(keep)* |
| v1 step title (data) | File an indemnity claim only if the item was insured | File an insurance claim, only if the item was insured |
| Primary button | Get my message | Next: have you looked? |
| Closed / wait link | Why can't I get a message? | Why can't I get a message? *(keep)* |
| Closed answer | — | The deadline has passed, so we won't write a message that suggests you're on time. You can still contact {company} directly. |
| Wait answer | — | {Company} asks you to wait until {date}. Come back then and your message will be ready. |
| Disclosure | Why this date? | Why this date? *(keep)* |

## Step 4: Have you looked? (3 boxes)

| Where | Current | Proposed |
| --- | --- | --- |
| H1 | Have you looked everywhere? | Have you looked everywhere? *(keep)* |
| Body (≤25 words) | Packages are sometimes marked delivered up to 2 days early. Tick only what's true. We'll show your message once all are ticked. | Packages are sometimes marked delivered up to 2 days early. Tick only what's true. All 3 unlock your message. *(19 words)* |
| Box 1 | Around the door, lobby, mailroom or locker | I checked around the door, lobby, mailroom or locker |
| Box 2 | Asked people at home, neighbors or building staff | I asked people at home, neighbors or building staff |
| Box 3 | Checked my mailbox and any pickup point | I checked my mailbox and any pickup point |
| Box 4 | I still don't have it | *(drop, per Napoleon)* |
| Counter | 2 of 4 checked | 2 of 3 checked |
| Primary button | See my deadline | Get my message |
| Disabled reason | Tick all 4 to unlock your message | Tick all 3 to get your message |
| v1 hint | A template is offered only if every box is ticked. Do not tick a box if it is not true. The sample above does not tick these for you. | *(delete; the body says it)* |
| Why? | Carriers and marketplaces ask you to look first. This kit never drafts a message that claims you looked if you didn't. | USPS, Amazon and the others ask you to look first. We won't write a message saying you looked unless you ticked it. |

## Step 5: Your message

| Where | Current | Proposed |
| --- | --- | --- |
| H1 | Your message is ready | Your message is ready *(keep)* |
| Body | Copy it, fill in the brackets, and send it through USPS's Missing Mail form or email. | Add your numbers below, then copy it into the {USPS Missing Mail form} or an email. *(15 words)* |
| Inline field | Tracking number | Tracking number · placeholder "From your shipping email" |
| Inline field | Order number | Order number (if you have one) |
| Inline field (USPS template uses [address]) | — | Delivery address |
| Unfilled-field marker in the card | [brackets] highlighted | Keep the highlight, but show the field name in plain words, e.g. *your tracking number*, not `[tracking]` |
| v1 card heading | A message you can copy | *(use the H1)* |
| Primary button | Copy message → Copied ✓ | Copy message → Copied ✓ *(keep)* |
| aria-live | Message copied | Message copied *(keep)* |
| Secondary | Open USPS Missing Mail | Open the USPS Missing Mail form |
| Secondary | Start over | Start over *(keep)* |
| Card title | What happens next | What happens next *(keep)* |
| Line 1 (USPS) | USPS will reply by email | **Hold:** use the entity row's own next step. I can't find "reply by email" in `entities.json`, so don't ship it unless it's sourced. Suggested sourced line: "USPS starts a Missing Mail search. If it was insured, file a claim too." |
| Line 2 | Keep your receipt and photos | Keep your mailing receipt and proof of value. *(matches the USPS row)* |
| Line 3 | Your deadline: Nov 30 — set a reminder | Your deadline is Mon, Nov 30. Set a reminder. |
| Message body (USPS) | …start an indemnity claim… | …start an insurance (indemnity) claim… *(USPS uses "indemnity" on its own page, so keep it in brackets inside the message only; on screen it's always "insurance claim")* |

## Example mode

| Where | Current | Proposed |
| --- | --- | --- |
| Banner | Made-up example · USPS to an apartment · [Try your own] | Made-up example: a USPS parcel to an apartment · Try your own case |
| Opens on | Step 4 | Step 3 (deadline), under the new order |
| Replay button | Play the timeline | Play the timeline *(keep)* |
| Gate button | Mark as looked (example only) | Mark as looked (example only) *(keep)* |
| v1 replay heading | Watch how this example reached the window | See how this example got its deadline |

## Jargon sweep (on screen; code and data keys can stay)

| Word | Replace with |
| --- | --- |
| published window / claim window / window | deadline |
| as-of date / As of | today / today's date |
| indemnity claim | insurance claim *(message body: "insurance (indemnity) claim")* |
| anchor / counted from | starts the clock / counts from (in Why? only) |
| verified / last_verified | checked {date} |
| template | message |
| entity | company |
| look gate / gate | have-you-looked list (method page only) |
| wait window / wait over | can contact from {date} |
| method.html H2 "How windows are sourced and dated" | How we find and date each deadline |
| method.html H2 "Wait windows and deadlines in this table" | Waits and deadlines, company by company |

## Answers to the spec's open questions (copy view)
1. **Step 0:** merge it, per Napoleon. The H1 does the landing job, and the trust row sits under the chips.
2. **Wait wording:** lead with the date: "You can contact USPS from Mon, Nov 23," with "3 days from now" underneath.
3. **USPS Missing Mail 7-day wait:** this is already in the USPS row ("starting 7 days from the mailing date"). If Tesla re-checks it against usps.com, show it on the Step 3 contact card as "From {Oct 8}: start a Missing Mail search."
4. **Destination and signature chips:** keep them only if they change the message (USPS picks a different template when a signature is recorded, so keep signature). Drop destination unless a template uses it.
