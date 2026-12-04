# Claim kit UX research — 2026-11-20

Why: Vlad tested v1 (7f8754e) and found it "a bit confusing with lots of long text and unclear user journey and CTAs." This note looks at how marketplaces, resolution centers and tracking/returns apps guide a shopper whose package says delivered but isn't there. Public help pages only, read through search results or official help articles; no logins, nothing scraped.

## 1. Audit of v1 (7f8754e), mobile 390 px, run locally with Playwright

| Section (top to bottom) | Words in DOM | Notes |
| --- | ---: | --- |
| Header: brand, nav, eyebrow, 27-word H1, facts line, source line, legal disclosure, "Try your own case" link | 158 | H1 holds two ideas (next step + deadline) in 27 words. Five text blocks before anything you can do. |
| Message card (subject + full letter + Copy) | 131 | The finished letter for a **made-up** case comes before the visitor has said anything. |
| Replay (Play / Next step / Reset / Confirm look, key hints, caption, timeline) | 97 | Four buttons, two of them primary-styled. Keyboard hint text is visible to everyone. |
| "Why this deadline" (closed) | 47 | Fine as a disclosure. |
| "What to do, in order" (closed) | 129 | The actual journey is hidden behind a closed disclosure. |
| "How this works, and its limits" (closed) | 133 | Method copy duplicated on method.html. |
| Form "Now try your own case" | 280 | 16 inputs on one screen (3 selects, 5 dates, 2 radios, 4 checkboxes, 2 text). Starts at y≈2456 px, ~3 phone screens down. |
| Footer | 17 | |
| **Total** | 633 visible / 1,022 incl. closed | Page height 4,409 px on mobile. |

**CTAs on first load (16 interactive):** Skip to result · brand · Your case · How it works · Official source · Not legal advice (Details) · Try your own case — nothing leaves this device · Copy the message · Play · Next step · Reset · Why this deadline · What to do, in order · How this works, and its limits · Read the full method · Typical lost package · See the next step · How it works (footer). Three styled as primary at once (Play, Confirm look, See the next step).

**Where a first-time, non-technical visitor gets lost**
1. **"Is this my result?"** The H1 says "Your next step is…" but it's a made-up case. The eyebrow that says so is small caps above it.
2. **No obvious first action.** The real entry ("Try your own case") is an underlined link, visually weaker than "Copy the message" and "Play".
3. **Copying a sample letter** is the strongest action on screen, and it's for a case that isn't theirs.
4. **Replay** asks them to watch a timeline before they know why. "Confirm look, in this example" is jargon.
5. **The form is a wall:** 16 fields, 5 date pickers whose relevance depends on the carrier ("As-of", "Mailing or ship", "Delivered or scheduled", "Estimated", "Contacted seller"). Hints explain *why* a field exists instead of hiding unneeded ones.
6. **The checklist is buried** in the form and carries the gate rule in fine print ("A template is offered only if every box is ticked").
7. **Words like** "published window", "anchor", "as-of date", "indemnity", "verified" without a plain alternative.
8. **Result appears at the top while the form is at the bottom**, so after "See the next step" the user is scrolled up past what they just did.

## 2. Patterns from the field

### Amazon — "Find a Missing Package that Shows as Delivered"
Source: https://www.amazon.com/gp/help/customer/display.html?nodeId=GCU8BWGTQNJKQEBS (and the amazon.ae mirror with numbered headings)
- **Numbered, verb-first steps**, one line each: "1 Confirm shipping address · 2 Look for a notice · 3 Check around the delivery location · 4 Ask household members and neighbors · 5 Wait 48 hours · 6 Check with the carrier."
- **The reassuring fact first:** "Packages may be scanned as delivered before arrival."
- **A single deadline sentence**: "contact us within 30 days of the delivery date."
- **"What to do next?"** block that branches on one question (sold by a third party → seller; shipped by Amazon → Amazon).

### eBay — Resolution Center / Money Back Guarantee
Sources: https://www.ebay.com/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210 · how-tos summarised at https://www.wikihow.com/Open-a-Dispute-on-eBay
- **Two big choice cards to start**: "I haven't received it yet" vs "I received an item that does not match…" — choice first, details later.
- **Staged escalation**: message the seller → wait (3 business days) → "ask eBay to step in". The next stage unlocks on a date.
- **Order picker instead of typing**: pick the item, then answer a few questions.

### Etsy — How to Open a Case
Source: https://help.etsy.com/hc/en-us/articles/5745586898199-How-to-Open-a-Case
- **Same staged shape**: "Help with order" message → 48 hours → open a case, after the estimated delivery date. The UI shows when the next button becomes available.

### PayPal — Resolution Center
Sources: https://www.paypal.com/us/cshelp/article/how-do-i-open-a-dispute-with-a-seller-help160 · https://www.paypal.com/us/cshelp/article/how-do-i-escalate-a-paypal-dispute-to-a-claim-help367 · https://www.paypal.com/us/cshelp/article/dispute-filing-timeframes-help1173
- **One primary button per screen**: "Report a Problem" → pick payment → "Continue" → pick reason → "Continue".
- **Reason chips in plain words**: "Issues with your purchase (a purchase doesn't arrive…)".
- **Explicit deadlines and what happens next**: "A dispute will automatically close after 20 days unless it's been escalated"; "We usually reach a decision within 14 days."

### Route — Resolve Center (claims)
Source: https://shoppers.help.route.com/hc/en-us/articles/6027109569943-How-to-file-a-claim
- **Issue-type chips**: "Where's my package?" first shows a tracking update, *then* offers "Report an issue" (Lost / Stolen / Damaged / Other).
- **Ready-made email template to copy** when the fix belongs to the store.
- **Review & certify** step before submit ("Review and certify your claim").
- **Claim summary page with status** you can come back to.

### Loop / Seel — Report a shipping issue
Source: https://help.loopreturns.com/en/articles/4453633
- **Short linear wizard**: order + email → "Report a Shipping Issue" → "What happened?" (lost / damaged / stolen) → items → evidence → comments → refund method.
- **Deadlines stated per issue**: theft within 7 days of "delivered"; damage within 7 days; all within 90 days of order.

### Narvar / AfterShip — branded tracking pages
Sources: https://corp.narvar.com/knowledge/optimizing-delivery-journey-engagement-with-narvar-track · https://support.aftership.com/en/articles/18445146-set-up-tracking-clips · https://support.aftership.com/en/tracking/articles/15441631-learn-about-post-purchase-estimated-delivery-dates-edds
- **One status headline + a progress bar** (dates or origin→destination) with a short status description.
- **Exceptions surfaced at the top**, not buried, with what you can do.
- **Hide stale or useless dates**: AfterShip hides the estimate once a parcel is out for delivery or has an exception.
- **Per-status copy**: each status has its own title and one-line description.

### USPS — Missing Mail
Source: https://www.usps.com/help/missing-mail.htm
- **Wait gate stated as a date**: a Missing Mail search can start 7 business days after mailing (search summary). **Data flag:** our USPS row uses the 15-day claim wait; the 7-day search wait is separate and should be checked on the official page before it's used.
- **Checklist of what to have ready**: addresses, tracking number, mailing date, description, photos.

### Shop app — order issue help
Source: https://help.shop.app/en/shop/report-issue/getting-help-with-an-order
- **Contact the store first**, then "Report an issue" in Shop if the store doesn't respond — a visible next-stage button.

## 3. Top 8 patterns to adopt

1. **Choice chips first.** Start with "What happened?" chips in plain words (eBay, PayPal, Route, Loop) rather than a form.
2. **One step per screen, one primary button.** "Continue" style progression with a visible "Step 2 of 5" (PayPal, Loop, Route).
3. **Ask only what this path needs.** Show the date field that carrier/marketplace counts from; hide the rest (AfterShip hides irrelevant dates).
4. **Reassure first, then the checklist.** "Delivered" scans can come early; a short look-around checklist with tick boxes (Amazon, USPS).
5. **Status timeline with today marked.** Mailed → Said delivered → Wait ends → You are here → Deadline (Narvar/AfterShip progress bar).
6. **Deadline as a countdown card.** "18 days left · until Nov 30" plus who to contact first (Amazon, PayPal, Loop deadlines).
7. **Staged escalation as "Then…" cards.** "Start with the seller → after 3 business days, ask eBay to step in" (eBay, Etsy, Shop).
8. **Copy-ready message + "What happens next".** Template with one Copy button, then a short what-to-expect card (Route template + claim summary; PayPal's "decision within 14 days").
