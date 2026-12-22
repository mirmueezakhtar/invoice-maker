# Invoice Maker

**Live:** https://mirmueezakhtar.github.io/invoice-maker/

A simple invoice tool that runs in your browser. Fill in your business details once, add items, and print or save the invoice as a PDF. No account, no watermark, and the data never leaves your device.

Made for freelancers and small shops. It handles PKR properly (whole rupees unless there are paisa, totals in words with lakh and crore, GST line, NTN), and works for USD, GBP, EUR, AED, SAR and INR too.

## Features

- Business profile with logo, address, NTN/tax ID and payment details (bank, IBAN, JazzCash)
- Saved clients you can pick from a list
- Line items with quantity and price, and a "no tax" option per item
- Discount as a percentage or a fixed amount
- Tax / GST rate with your own label (GST, VAT, Sales Tax)
- Shipping and partial payments, with balance due
- Automatic numbering (`INV-2026-001`, `INV-2026-002`, ...), resets each year, custom prefix
- Status badge: unpaid, partial, paid, overdue
- Amount in words for PKR ("Rupees One lakh twelve thousand five hundred twenty only")
- Duplicate an invoice for repeat work
- Report per year: invoiced, received, open, overdue and tax, month by month and per currency
- CSV export of all invoices for Excel or your accountant
- Print-ready A4 layout. Use "Save as PDF" in the print dialog to get a PDF
- Everything saved in the browser, with JSON export and import for backups
- Works offline after the first visit

## Use it

Open the live link. Or run it locally:

```bash
git clone https://github.com/mirmueezakhtar/invoice-maker
cd invoice-maker
python -m http.server 8000
```

### Getting a PDF

Click **Print / Save PDF**, choose "Save as PDF" as the printer, and turn off "Headers and footers" in the print settings so the browser does not add the URL and date to the page.

## How totals are calculated

1. Each line is `qty × price`.
2. Subtotal is the sum of lines.
3. The discount is taken off the subtotal (a fixed discount can not go below zero).
4. Tax is applied after the discount, only on taxable lines. When there is a discount, it is shared between taxable and tax-free lines in proportion to their value.
5. Shipping is added, then payments are subtracted for the balance.

All money is handled as whole minor units (paisa or cents) inside the code, so you never get totals like `0.30000000000004`.

## Files

```
index.html  layout
style.css   screen and print styles
invoice.js  totals, numbering, status, report, checking of imports (no DOM, tested)
app.js      editor, preview, storage
sw.js       offline cache
```

## Tests

```bash
node --test
```

## Limitations

- Data is only in this browser. Export JSON regularly if the invoices matter.
- One tax rate per invoice (plus tax-free items). Two different taxes on the same invoice is not supported yet.
- No email sending; download the PDF and attach it yourself.
- The report counts an invoice in the month of its date, also when the money comes later.
- It is not connected to FBR. For digital invoices of registered businesses you need certified software.

## License

MIT
