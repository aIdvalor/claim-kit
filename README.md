# “Says delivered, isn’t here” claim kit

**The problem:** The app says "Delivered," the porch is empty, and now you get the classic customer-service runaround: the store points at the carrier, the carrier buries the form three menus deep, and by the time you figure out who owns it, the deadline has quietly expired.

**The analogy:** Think of it as a **sharp friend in your pocket** who's been through this before—knows which counter to walk up to, what clock you're racing, and the exact note to hand over so you don't get brushed off.

**What this is & why it's exciting:** Paste your tracking or order number and get the right next step, the published deadline when available, and a ready-to-send message in seconds—without handing your personal details to yet another server. **The number never leaves this device.**

The kit has six verified rows, last checked 16–23 Nov 2026, and I do not invent a wait when the official page doesn’t publish one. Not legal advice.

![Replay of a made-up UPS example: paste the tracking number, pick yesterday, and a short step trail builds the deadline report — who to contact and by when. This is a made-up example, not a live deadline. The page does not call a model.](assets/demo-replay.gif)

**[Replay the demo](https://aidvalor.github.io/claim-kit/?demo=ups&asof=2026-11-23&date=yesterday)** · **[Try your own case](https://aidvalor.github.io/claim-kit/)**

If a tracking page says delivered and the package isn’t here, paste the tracking or order number. The kit shows who to contact, the published deadline, and a message you can copy. Everything runs on this device.

**Not legal advice.** It restates published claim windows and steps. It does not file a claim, guarantee a refund, or say what a carrier or marketplace must do.

**Everything stays in the browser.** There is no server, no account, no ads in this v0, and no model call. Besides this site’s own files, it sends only anonymous visit-and-click counts to PostHog, never what you paste or type. A `Content-Security-Policy` with `connect-src 'self' https://us.i.posthog.com` blocks every other outside fetch.

## How you use it

Paste a tracking number, an order number, or the whole tracking page. Add a date if you have one. “Get my answer” is the one step that opens the result.

The result leads with one headline: who to contact and by when. Next to it, on a wide screen, are the key deadlines and a link to the official page. Below that is a copy-paste message, then a report you can share or print. A guessed or approximate date never becomes an exact deadline, and never creates a calendar reminder.

A short step trail (reading the details, finding the published rule, building the deadline report) runs once while the answer is built. With reduced motion on, it’s instant, and the finished checks stay on the page so a screenshot still makes sense.

“Copy report link” puts a URL-hash on the clipboard that holds the carrier or store and the dates only — never names, emails, addresses, tracking or order numbers. “Something looks off?” opens a public GitHub issue form. Reports go to me. Nothing is sent automatically. Use made-up details only.

Try the made-up UPS, Amazon, or tracking-page examples if you want to see a result without pasting your own number. `method.html` is the method and sources page.

## What it covers

The table in `data/entities.json` has six verified rows: USPS, UPS, FedEx, Amazon, eBay and Etsy, plus a contact-only Walmart row. Each row has the published wait (if any), the claim window and its anchor date, who to start with, and the official page, with a last-checked date. I do not invent a wait when the official page doesn’t publish one.

Claim windows were last checked on 16 Nov 2026. The USPS Missing Mail search wait (7 days from mailing) was re-checked on 20 Nov 2026. eBay and Walmart were re-checked on 23 Nov 2026. Etsy was re-checked on 29 Dec 2026.

| Entity | Wait used | Deadline used | Official page |
| --- | --- | --- | --- |
| USPS | 15 days from mailing (most insured domestic services; Priority Mail Express is 7 days, noted) | 60 days from mailing | [File a Claim](https://www.usps.com/help/claims.htm) |
| UPS | None published on the claims page; only the look gate is used | 60 days from scheduled delivery | [File a Claim](https://www.ups.com/us/en/support/file-a-claim) |
| FedEx | None published; report-missing asks you to confirm you looked | 9 months from shipment (lost / undelivered) | [File a claim](https://www.fedex.com/en-us/customer-support/claims.html) |
| Amazon | 48 hours after a delivered scan | 30 days from the expected delivery date (only when that date is set; the US page could not be re-fetched on 23 Nov 2026, so last verified stays 16 Nov 2026) | [Missing package that shows as delivered](https://www.amazon.com/gp/help/customer/display.html?nodeId=GCU8BWGTQNJKQEBS) |
| eBay | After the estimated or actual delivery date has passed; 3 business days before asking eBay to step in | Report window: 30 calendar days after the estimated or actual delivery date. Step-in: 3 to 21 business days after the report (verified 23 Nov 2026) | [Money Back Guarantee](https://www.ebay.com/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210) |
| Etsy | Message the seller through Help with order now. For an item you have not received, wait 7 days after the maximum estimated delivery date and 48 hours after that message, whichever ends later. Then you can open a case yourself if you’re eligible. Follow the date Etsy shows on your order. | 30 days from the estimated delivery date, the earlier of Etsy's two published deadlines (verified 29 Dec 2026) | [How to Open a Case](https://help.etsy.com/hc/en-us/articles/5745586898199-How-to-Open-a-Case), [How to Resolve a Case from a Buyer](https://help.etsy.com/hc/en-us/articles/360016126873-How-to-Resolve-a-Case-from-a-Buyer) |
| Walmart (contact only) | Shipping orders: two business days after a delivered scan, then Chat with us. Delivery orders: check the photo, then chat. | None published | [Order not received](https://www.walmart.com/help/article/order-not-received/af24f9d61b5143d9973f95c9d5bc3140) |

Etsy's two help pages differ for non-delivery. The [buyer page](https://help.etsy.com/hc/en-us/articles/5745586898199-How-to-Open-a-Case) says the estimated delivery date must have passed and gives 30 days from that date. The [seller page](https://help.etsy.com/hc/en-us/articles/360016126873-How-to-Resolve-a-Case-from-a-Buyer) requires 7 or more days after the maximum estimated delivery date and gives 30 days once the buyer is eligible. Both require the seller contact and 48 hours. Claim kit uses the longer wait and the earlier deadline. If both waits end on the last day, you have one day to open a case yourself, and Claim kit marks that day as urgent. This 7-day rule does not apply to damaged items.

Open questions stay on the row, not guessed: UPS and FedEx publish no numeric wait after a delivered scan; the eBay how-to page and the Etsy legal Cases Policy page timed out, so those two rows rely on the policy or help article that did fetch.

## Limits

- Not a filing tool. No logins, no uploads, no insurance-value math, no international freight.
- US inbound parcels only, for these six entities plus the Walmart contact path.
- Amazon dates follow the “shows as delivered” help page. The A-to-z Guarantee for third-party sellers is noted, not separately computed.
- USPS military (APO/FPO) periods are noted, not computed.
- A copy-paste message is offered only after you can confirm a short look list (delivery spot, household, neighbors or building staff, mailbox or pickup point) and you still do not have the package.

## Run it

```bash
npm test                 # 107 unit tests
npm run test:e2e         # v3 (131) + no-network (106) + Etsy (28) + deadline-report (68: axe at 390/1280, share, print, looks-off)
python3 -m http.server 8090   # then open http://localhost:8090 — paste a tracking number or try an example
```

Unit tests need only Node 20+ (`node:test`). The e2e test needs `tests/e2e` (`npm install` there) and Chrome. A static server is needed only because browsers block ES modules on `file://`.

`tests/cases.json` holds hand-worked expected results for each entity’s happy path, a wait that has not elapsed, the look gate, a closed window, a recorded signature, eBay/Etsy seller-contact first, unknown entity, bad dates, in-transit and out-for-delivery, a pickup point, and a found package. Changing a wait or deadline in the table fails the affected cases.

## Layout

```
index.html, web/     static UI (no framework, no build); paste first, then the answer
method.html          method: sourcing, gates, limits, shareable report
src/                 pure modules: dates, claim, answer, plan, report
data/entities.json   sourced, dated table
tests/               node:test suites, v3 + no-network + deadline-report e2e
.github/ISSUE_TEMPLATE/  public “looks off” form (works after the repo is public)
assets/              README replay GIF and poster
docs/screenshots/    UI captures
```
