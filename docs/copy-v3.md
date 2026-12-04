# Claim kit copy v3: two-screen paste-first pass

Aristotle, Nov 23 2026. For Tesla (build). Local only; nothing publishes until Vlad reviews it and says yes.

Written against the v3 two-screen build: paste a tracking or order number, then the answer screen, using the shots in `/workspace/portfolio/ux-interactive-shots/claimkit-v3-*.png`. Voice matches [copy-v2.md](./copy-v2.md): plain words, short, sentence case, no exclamation marks, no marketing, no legal-sounding claims. **Not legal advice** stays as is on the footer. The tool stays free, with no paid-plan wording. Messages to stores and carriers should read like a calm, competent customer wrote them.

I have not edited the code. Logic, placeholders, interpolation, and pluralization stay as they are; only the visible words change. Possessives and contractions use the same typographic apostrophe (’) as the current strings, so they can be pasted in as-is.

Strings marked NEW-COPY in `web/app.js` and `src/answer.js` are all in the tables below, including a few I would leave unchanged.

## Detection chips, date flags, and lines above the message

| file:line | current string | new string | note |
| --- | --- | --- | --- |
| web/app.js:30 | Can’t find a number in that text | No tracking or order number in that text | Shown when pasted page text has no number. Say what is missing. |
| web/app.js:30 | Not a format we know yet | This doesn’t look like a tracking or order number | Drop “yet,” which sounds like a roadmap. |
| web/app.js:38 | Could be either | More than one match | “Either” implies exactly two; the detector can return more. “Which one?” is already next to the chips. |
| web/app.js:87 | `Guessing it said delivered: ` | `Guessed delivered date: ` | Keep the trailing space before the dropdown. Shorter label in front of “yesterday.” |
| web/app.js:87 | `Said delivered: ` | `Said delivered: ` | Keep, including the trailing space. Matches the earlier answer-screen wording. |
| web/app.js:92 | The date changed the advice. Check the top line. | The date changed the answer. Check the top line. | Avoid “advice” on a screen that already says “Not legal advice.” |
| web/app.js:93 | This depends on the delivered date. Set it to be sure. | This depends on the delivered date. Set the real one. |  |
| web/app.js:100 | Ready to send from {date} | You can send this from {date} | Same `shortDate(a.held)` interpolation. “Ready to send” can sound as if it should go out now, while the message is still held. |
| web/app.js:100 | Send it on {name}’s page | Send it on {name}’s page | Keep. Already verb-first, and it matches the official-page button. |
| web/app.js:100 | Send it to {name} | Send it to {name} | Keep. Used when there is no official page URL. |
| web/app.js:102 | Fill the {n} [blank] / [blanks] after you paste. | Fill the {n} blank / blanks after you paste. | Keep the existing singular/plural logic; drop the square brackets around the word. |

## One-line why reasons and date-line flags

| file:line | current string | new string | note |
| --- | --- | --- | --- |
| src/answer.js:42 | {name} asks you to message the seller first, then wait {wait} before it steps in. | {name} asks you to message the seller first, then wait {wait} before it steps in. | Keep. Restates the seller-contact wait from the entity row. |
| src/answer.js:43 | {name} handles missing deliveries itself, even when a carrier dropped it off. | {name} handles missing deliveries, even when a carrier dropped it off. | “Itself” isn’t needed. |
| src/answer.js:44 | USPS opens a Missing Mail search 7 days after mailing, insured or not. | USPS starts a Missing Mail search 7 days after mailing, insured or not. | “Starts” matches copy-v2 and the USPS verb on the answer screen. |
| src/answer.js:45 | {name} carried it and runs its own claims. The shipper can file too. | {name} carried it and handles claims. The shipper can file too. | This is the why under the H1 on the UPS answer-screen shot. “Handles claims” is plainer than “runs its own claims.” |
| src/answer.js:62 | Collect it, or ask the location to confirm it is still there. | Pick it up, or ask the location to confirm it is still there. | “Collect” reads British. “Pick it up” matches copy-v2. |
| src/answer.js:62 | Tracking still shows it on the way. Check back after the delivery day. | Tracking still shows it on the way. Come back after the expected delivery date. | Aligns with the copy-v2 soft stop. |
| src/answer.js:74 | Damage rules: check {name}’s page | Check {name}’s page for damage rules | Verb first. Same typographic apostrophe in `{name}’s`. |
| src/answer.js:74 | No deadline on file. Check {name}’s help page. | No deadline on file. Check {name}’s help page. | Keep. |
| src/answer.js:77 | Keep the item and the box, and take photos before you send this. | Keep the item and the box. Take photos before you send this. | Same instruction, easier to scan. |
| src/answer.js:77 | We don’t have {name}’s rules on file. {Name} sold it, so start there. | We don’t have {name}’s rules on file. {Name} sold it, so start there. | Keep. Honest, and it says who to start with. |
| src/answer.js:107 | {name} says a package can show delivered up to {n} hours before it arrives. | {name} says a package can be marked delivered up to {n} hours before it arrives. | “Marked delivered” matches copy-v2. “Says” still attributes the wait to the company. Same `{e.wait_hours}` interpolation. |

## Damaged and generic messages

Subjects are short enough for the table. Bodies are below, so the line breaks stay readable. Placeholders (`${ref}`, `${when}`, `[delivery address]`, `[your name]`, `[order number]`) stay as they are.

| file:line | current string | new string | note |
| --- | --- | --- | --- |
| src/answer.js:35 | Damaged delivery, {ref} | Damaged package, {ref} | “Package” is what a customer would say. |
| src/answer.js:35 | Missing delivery, {ref} | Missing package, {ref} | Same as above. |
| src/answer.js:33 | Damaged body (below) | Keep the current body | Already reads like a calm customer. |
| src/answer.js:34 | Generic missing body (below) | New body below | Soften the ask so it matches the damaged message. “Please send a replacement” is sharper than we need. |

### Damaged body (`src/answer.js:33`) — keep

```
Hello,

I am writing about ${ref}. It was delivered on ${when}, but it arrived damaged. I have kept the item and the packaging, and I can send photos.

Please let me know how to get a replacement or a refund.

Thank you,
[your name]
```

### Generic missing body (`src/answer.js:34`)

Current:

```
Hello,

I am writing about ${ref}. Tracking shows it delivered on ${when} to [delivery address], but I have not received it. I have checked the delivery spot, my mailbox, and with neighbors or building staff.

Please send a replacement or a refund, or tell me what you need from me.

Thank you,
[your name]
```

New:

```
Hello,

I am writing about ${ref}. Tracking shows it delivered on ${when} to [delivery address], but I have not received it. I have checked the delivery spot, my mailbox, and with neighbors or building staff.

Please let me know how to get a replacement or a refund, or what you need from me.

Thank you,
[your name]
```

## Out of scope for this pass

Not marked NEW-COPY, so left alone: the H1s, the `VERB` labels, the “looks right” chip, “Paste a tracking or order number first,” the source line, calendar and copy-button labels, and the company message templates in `data/entities.json`. Footer stays “Not legal advice.”
