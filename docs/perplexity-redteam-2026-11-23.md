# Perplexity red-team, Nov 23 2026 (GPT 6.2, Vlad-run thread)
Thread: https://www.perplexity.ai/session/81354e37-3dd0-49b0-a522-12b0c838f742

Agreed changes for v3.1 (Tesla's synthesis):
1. Remove the 450 ms auto-advance. Show the chip instantly; the explicit "Get my answer" button advances. Paste, then Get my answer, then Copy. Measure time to the correct copied draft.
2. Guessed date: when the delivered or mailed date is guessed, show NO exact deadline in the H1 and NO calendar event. Give the rule instead ("File within N days of delivery"), with "Set the date ▾" inline. Label each date by meaning: scheduled delivery, marked delivered, or mailed. UPS's US claims page uses scheduled delivery (ups.com/us/en/support/file-a-claim); USPS domestic claims use the mailing date and vary by service (usps.com/help/claims.htm).
3. Split "Who carried it" from "Who to contact". UPS can restrict recipient filing. A USPS domestic claim needs the original mailing receipt, so a buyer usually goes to the seller. FedEx has a missing-package report as well as a claim. With only an order number, a buyer still gets a usable seller or marketplace draft.
4. Chip copy: "Matches UPS format · not verified". If pasted text holds several IDs or dates, show the candidates as choices and never silently use the first. Under the paste, show the extracted fields as editable values (Tracking ••••4821, Marked delivered Mon Nov 23).
5. Waits apply only to missing-package routes, never to damage. Amazon: 48h after it's marked delivered. Walmart: 2 business days for shipping orders, while delivery orders go to chat after checking the photo (walmart.com/help/article/order-not-received/af24f9d61b5143d9973f95c9d5bc3140). Verify on the official pages before adding to entities.json with last_verified. For damage, show "Keep the packaging. Take photos." ABOVE the draft.
6. Above the message: "Paste into: <specific channel>". Next to Copy: "Copies text only. Nothing is sent." Show "Copied" only when the clipboard write succeeded; otherwise select the text.
7. The draft writes around missing info: omit unknown dates and unchecked actions (no invented "I checked with neighbors"), and no placeholders where avoidable.
8. Calendar: separate "Remind me to contact X" and "Remind me before the filing deadline", generated only when the date is known, with no tracking number in the event title.
9. Detection rules:
   - UPS is a strong match only for 1Z plus 16 alphanumerics. 12 digits alone is ambiguous (UPS, FedEx or other). UPS also uses 9-digit, 12-digit and T plus 10 digits.
   - USPS isn't limited to 93/94/95. A 92 number may be a USPS ID on a FedEx Ground Economy shipment, so ask what the label or order says instead of a USPS-vs-FedEx fork.
   - International: two letters, nine digits, two letters is a postal-format candidate. Don't infer claim eligibility from the shape.
   - FedEx 12 and 15 digits are hints, not proof.
   - Amazon TBA (tracking) and 3-7-7 (order) are provisional hints; don't infer the seller or fulfillment.
   - eBay order numbers are 12 digits: 2-5-5 is a hint, and an unhyphenated 12-digit paste asks for context.
   - Walmart 2000…, 7-8, bare 10 digits, and #1234 become "Order number · store unknown" with a store picker.
