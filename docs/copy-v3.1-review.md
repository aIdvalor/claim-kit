# Claim kit copy v3.1 review

Aristotle, 23 Nov 2026 (America/Los_Angeles). Local only; do not message Tesla or publish.

Reviewed commit `ae08062` against [copy-v3.md](./copy-v3.md) (26 strings: 19 swaps, 7 keeps), the adapted and new lines Tesla called out, the shots in `/workspace/portfolio/ux-interactive-shots/claimkit-v3-{desktop,mobile}-*.png`, and the public Amazon, eBay, Etsy, and Walmart help pages.

**Verdict: fixes needed.** Do not ship as is. The v3 swaps are in, the footer and free-tool wording are fine, and the adapted lines are mostly clearer than the spec. Four visible lines still need to change: two can overclaim a deadline, one uses Walmart jargon that can send someone down the wrong path, and the screen 1 date label fights the new meaning-based labels on screen 2.

## What already looks right

- All 19 copy-v3 swaps are in the code, except three strings Tesla adapted on purpose (see below). The retired wording is gone. The keeps that still apply are present: the eBay/Etsy seller-wait why, “No deadline on file. Check {name}’s help page.”, the damaged message body, “We don’t have {name}’s rules on file…”, and “Fill the {n} blank/blanks after you paste.”
- Accepted adaptations, and they read more clearly than the spec: date labels by meaning (“Scheduled delivery: ”, “Marked delivered: ”, “Estimated delivery: ”, “Set the date”) instead of “Guessed delivered date: ” / “Said delivered: ”; “Paste into: {channel}” instead of “Send it on {name}’s page” / “Send it to {name}”, which now matches “Copies text only. Nothing is sent.”; “This depends on the delivered date. Set it to see the exact day.” instead of “Set the real one.” The generic missing draft drops “I have checked the delivery spot…” so it does not invent checks; “Add what you checked to the message if it helps.” covers that.
- New chips and helper lines are plain and honest: “Matches {X} format · not verified”, “More than one match”, “More than one number in that text” / “Which one is yours?”, “Order number · store unknown” / “Which store?”, “Copied”, “Remind me to contact {name}”, “Remind me before the deadline.”
- “Not legal advice.” is in the footer on both screens, in the FAQ, and on the method page. Visible in every mobile full-page shot and every screen 1 shot. (Desktop answer shots are viewport-cropped, so the footer falls below the fold there; it is still in the page.)
- No paid-plan wording. Screen 1 says “Free. Stays on this device.”
- 48-hour Amazon wait, eBay and Etsy 30-day case windows, and Walmart’s 2-business-day wait for carrier-shipped orders match the public pages, once the must-fix wording below is applied. Sources checked 23 Nov 2026: Amazon “Find a Missing Package that Shows as Delivered” (same node `GCU8BWGTQNJKQEBS` on amazon.co.uk; US snippets agree), [eBay Money Back Guarantee](https://www.ebay.com/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210), [Etsy, How to Open a Case](https://help.etsy.com/hc/en-us/articles/5745586898199-How-to-Open-a-Case), [Walmart, Order Not Received](https://www.walmart.com/help/article/order-not-received/af24f9d61b5143d9973f95c9d5bc3140).

## Must-fix

Replacement wording uses the same typographic apostrophe (’) as the current strings.

### 1. Amazon’s 30-day window is anchored on the wrong date

The rule on the Amazon answer screen is: “Give it 48 hours after it’s marked delivered. Contact within 30 days of that day.” “That day” is the marked-delivered date. The official help article says to wait 48 hours after a delivered scan, then, for an order shipped by Amazon, “contact Customer Service within 30 days of expected delivery.” If the package is marked delivered after the expected date, the kit can show a later deadline than Amazon publishes.

**Replace the rule with:**
`Give it 48 hours after it’s marked delivered. Contact within 30 days of the expected delivery date.`

Until the kit has a separate expected-delivery date, do not compute “Then contact by {date}” by adding 30 days to the marked-delivered date. State the rule, and only name a calendar deadline if the user has set the expected delivery date.

### 2. eBay’s 30-day line is the wrong deadline

The rule is: “If the seller doesn’t fix it, ask eBay to step in within 30 days of the estimated delivery date.” When a date is set, the date line is: “No fix in 3 business days? Ask eBay to step in by {date}.” Official US policy splits this into two clocks: the buyer must report that the item has not arrived within 30 calendar days after the estimated or actual delivery date; asking eBay to step in opens 3 business days after that report and closes 21 business days after it. The 30-day date is not the last day to ask eBay to step in, and using it can be early or late.

**Replace the no-date rule with:**
`Message the seller within 30 days of the estimated or actual delivery date. If they don’t fix it, you can ask eBay to step in 3 business days later.`

**Replace the dated line with:**
`No fix in 3 business days? You can ask eBay to step in for 21 business days after you reported it.`

Do not use estimated delivery plus 30 days as the step-in deadline. The existing why line (“eBay asks you to message the seller first, then wait 3 business days before it steps in.”) can stay.

### 3. Walmart’s “shipping orders” / “delivery orders” wording is jargon

“Walmart asks you to wait 2 business days on shipping orders. Delivery orders: check the delivery photo, then chat.” The 2-business-day wait and the “Chat with us” path match Walmart’s Order Not Received page. The terms “shipping orders” and “delivery orders” are Walmart’s, and a non-expert may not know the difference (a carrier-shipped package vs Walmart bringing it to the door). Someone who mixes them up may wait when they should chat, or chat before the wait is over.

**Replace the why line with:**
`If a carrier shipped the package, Walmart asks you to wait 2 business days. If Walmart delivered it to your door, check the delivery photo, then chat.`

**Replace the no-date line (“Shipping order: wait 2 business days after it’s marked delivered.”) with:**
`If a carrier shipped it, wait 2 business days after it’s marked delivered.`

### 4. Screen 1 still asks “When did it say delivered?”

Screen 2 now labels the same date by meaning: scheduled delivery (UPS), marked delivered (Amazon, Walmart), or estimated delivery (eBay, Etsy). Screen 1 still asks “When did it say delivered?” and stores that answer as the date those rules use. A UPS or eBay shopper can type the delivered-scan date and have it treated as the scheduled or estimated date, which can move the deadline.

**Replace the screen 1 label with:**
`Date from the tracking page or order (optional)`

Keep the screen 2 labels as they are, so the meaning is confirmed there.

## Nits

- The helper “This depends on the delivered date. Set it to see the exact day.” is slightly vague (“the exact day” of what?) and still says “delivered date” on paths whose label is scheduled or estimated delivery. Prefer: `This depends on that date. Set it to see the exact deadline.` It also never appears on UPS-style paths, because the headline stays “File a UPS claim” with or without a date. That’s the case where the prompt would help most.
- USPS, when the mailing date is missing: “Opens 7 days after mailing. Claims for insured mail: 15 to 60 days after.” “Opens” is unclear, and “15 to 60 days after” can be read as a range for when to start, not a wait-then-deadline. Prefer: `A Missing Mail search can start 7 days after mailing. For most insured mail, file the claim between 15 and 60 days after mailing.`
- “No official page on file for this one yet.” Drop “yet,” same reason as the v3 chip swap.
- The message box often clips the last line, including “Thank you, [your name].” It is scrollable, and “Fill the {n} blank(s) after you paste.” is a useful hint, but a slightly taller default would keep the name blank in view.
- On mobile, the “What does the label or order say?” chips wrap with USPS on the question line and the rest below. Uneven, not broken.
- The desktop damage date row is tight (“Check Amazon’s page for damage rules” beside “Marked delivered: Set the date”) but it does not overflow.
- Amazon’s why line is written for orders Amazon shipped. Third-party seller-fulfilled orders follow a different A-to-z path (contact the seller first; 90 days from the promised date). The method page already notes this is not separately computed.
- A separate Etsy article says a non-delivery case opens only 7+ days after the maximum estimated delivery date. The main “How to Open a Case” page, which the kit cites, still says the estimated delivery date must have passed, plus 48 hours after “Help with order,” and 30 days from that estimated date. Worth a later source check, not a copy blocker for this pass.

## Visual

No must-fix visual issues. No overlap, no control truncation, and the mobile layout holds together on all seven mobile shots, including the new chips, date fields, reminders, and “Copies text only. Nothing is sent.”
