import * as QRCode from 'qrcode';
import * as Print from 'expo-print';
import { File, Paths } from 'expo-file-system';

import { getInvoiceById } from './invoice.service';
import { cleanUnit } from '../utils/unit';

function escapeHtml(value: unknown): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatRupees(paise: number): string {
    return (paise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatQuantity(value: number): string {
    return Number.isInteger(value)
        ? String(value)
        : String(Number(value.toFixed(3)));
}

function formatDate(value: string): string {
    const date = new Date(`${value}T00:00:00`);

    if (Number.isNaN(date.getTime())) {
        return escapeHtml(value);
    }

    const day = date.getDate();
    const months = [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    const year = String(date.getFullYear()).slice(-2);

    return `${day}-${months[date.getMonth()]}-${year}`;
}

function formatGSTRate(basisPoints: number): string {
    const rate = basisPoints / 100;
    return Number.isInteger(rate) ? `${rate}%` : `${rate.toFixed(2)}%`;
}

function wordsBelowThousand(value: number): string {
    const ones = [
        'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven',
        'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
        'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen',
        'Nineteen'
    ];
    const tens = [
        '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty',
        'Seventy', 'Eighty', 'Ninety'
    ];

    if (value < 20) return ones[value];
    if (value < 100) {
        return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${ones[value % 10]}` : ''}`;
    }

    return `${ones[Math.floor(value / 100)]} Hundred${value % 100 ? ` ${wordsBelowThousand(value % 100)}` : ''}`;
}

function amountInWords(totalPaise: number): string {
    const rupees = Math.floor(totalPaise / 100);
    const paise = totalPaise % 100;
    const words: string[] = [];

    const crore = Math.floor(rupees / 10000000);
    const lakh = Math.floor((rupees % 10000000) / 100000);
    const thousand = Math.floor((rupees % 100000) / 1000);
    const remainder = rupees % 1000;

    if (crore > 0) words.push(`${wordsBelowThousand(crore)} Crore`);
    if (lakh > 0) words.push(`${wordsBelowThousand(lakh)} Lakh`);
    if (thousand > 0) words.push(`${wordsBelowThousand(thousand)} Thousand`);
    if (remainder > 0) words.push(wordsBelowThousand(remainder));
    if (rupees === 0) words.push('Zero');

    const paiseText = paise
        ? ` and ${wordsBelowThousand(paise)} Paise`
        : '';

    return `Indian Rupees ${words.join(' ')}${paiseText} Only`;
}

// Shop's line of business, printed under the GSTIN.
const DEALS_IN = 'DEALS IN : CEMENT, ROD AND PAINTS';

export async function generateInvoicePdf(invoiceId: number) {
    const invoice = await getInvoiceById(invoiceId);

    if (!invoice) throw new Error('Invoice not found.');
    if (invoice.items.length === 0) throw new Error('This invoice has no items.');

    const intra = invoice.supply_type === 'INTRA_STATE';
    const money = formatRupees;
    const e = escapeHtml;
    const taxCells = (c: number, sg: number, i: number) => intra
        ? `<td colspan="2" class="r">${money(c)}</td><td colspan="2" class="r">${money(sg)}</td>`
        : `<td colspan="4" class="r">${money(i)}</td>`;

    const itemRows = invoice.items.map((item, n) => `
        <tr class="item">
            <td>${n + 1}</td>
            <td colspan="2"><b>${e(item.product_name)}</b></td>
            <td class="c">${e(item.hsn_sac || '-')}</td>
            <td class="c">${formatQuantity(item.quantity)}</td>
            <td class="c">${e(cleanUnit(item.unit))}</td>
            <td class="r">${money(item.unit_price_paise)}</td>
            <td class="r">${money(item.taxable_amount_paise)}</td>
            ${taxCells(item.cgst_paise, item.sgst_paise, item.igst_paise)}
            <td class="r">${money(item.taxable_amount_paise + item.cgst_paise + item.sgst_paise + item.igst_paise)}</td>
        </tr>`).join('');

    // One summary row per GST rate, so mixed-rate bills are labelled correctly.
    const rates = new Map<number, { t: number; c: number; s: number; i: number }>();
    for (const item of invoice.items) {
        const row = rates.get(item.gst_rate_basis_points) ?? { t: 0, c: 0, s: 0, i: 0 };
        row.t += item.taxable_amount_paise;
        row.c += item.cgst_paise;
        row.s += item.sgst_paise;
        row.i += item.igst_paise;
        rates.set(item.gst_rate_basis_points, row);
    }
    const lineTotal = invoice.taxable_amount_paise + invoice.cgst_paise +
        invoice.sgst_paise + invoice.igst_paise;
    const roundOffPaise = invoice.total_paise - lineTotal;

    const summaryRows = Array.from(rates.entries()).map(([bp, row], n) => {
        const tax = row.c + row.s + row.i;
        return `
        <tr>
            <td></td>
            <td class="r">${money(row.t)}</td>
            <td class="c">${formatGSTRate(bp)}</td>
            ${intra
                ? `<td class="r">${money(row.c)}<br><small>@ ${formatGSTRate(bp / 2)}</small></td>
                   <td class="r">${money(row.s)}<br><small>@ ${formatGSTRate(bp / 2)}</small></td>`
                : `<td colspan="2" class="r">${money(row.i)}</td>`}
            <td class="r">${money(tax)}</td>
            <td class="r">${money(row.t + tax)}</td>
            ${n === 0 ? `<td colspan="5" rowspan="${rates.size}">Round Off</td>
            <td class="r" rowspan="${rates.size}">${money(roundOffPaise)}</td>` : ''}
        </tr>`;
    }).join('');

    // Only an issued invoice may be paid.
    const upiId = String(invoice.supplier_upi_id || '').trim();
    const payeeName = String(
        invoice.supplier_upi_payee_name || invoice.supplier_business_name || ''
    ).trim();
    let qrHtml = '';

    if (upiId && invoice.status === 'ISSUED' && invoice.total_paise > 0) {
        const paymentUri =
            `upi://pay?pa=${encodeURIComponent(upiId).replace(/%40/g, '@')}` +
            `&pn=${encodeURIComponent(payeeName)}` +
            `&am=${(invoice.total_paise / 100).toFixed(2)}` +
            '&cu=INR' +
            `&tn=${encodeURIComponent(`Invoice ${invoice.invoice_number}`)}`;
        const svg = await QRCode.toString(paymentUri, {
            type: 'svg',
            errorCorrectionLevel: 'M',
            margin: 2,
            width: 96
        });
        qrHtml = `${svg}<div>Scan to pay ₹ ${formatRupees(invoice.total_paise)} by UPI</div>`;
    } else if (upiId && invoice.status !== 'ISSUED') {
        qrHtml = `<strong>${escapeHtml(invoice.status)}: do not pay</strong>`;
    }

    const supplierState = invoice.supplier_state_code || '';
    const buyerState = invoice.customer_state_code || invoice.place_of_supply_state_code || '';
    const stateLabel = (code: string) =>
        `${code === '21' ? 'State Name : Odisha &nbsp; ' : ''}Code : ${e(code)}`;
    const businessName = e(invoice.supplier_business_name || 'Business');

    const bank = ([
        ['Bank Name:', invoice.supplier_bank_name],
        ['Account Number:', invoice.supplier_account_number],
        ['IFSC Code:', invoice.supplier_ifsc_code],
        ['Account Holder:', invoice.supplier_account_holder],
        ['UPI ID:', upiId]
    ] as [string, string | null][])
        .filter(([, value]) => Boolean(value))
        .map(([label, value]) => `<div class="kv"><span>${label}</span><b>${e(value)}</b></div>`)
        .join('');

    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
@page { size: A4 portrait; margin: 8mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #000; font: 9px Calibri, Carlito, Arial, sans-serif; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
td, th { border: 1px solid #000; padding: 2px 3px; vertical-align: top; overflow-wrap: anywhere; }
th { text-align: center; vertical-align: middle; }
tr { page-break-inside: avoid; }
.c { text-align: center; } .r { text-align: right; }
.title { text-align: center; font-size: 12px; font-weight: 700; }
.name { font-size: 13px; font-weight: 700; }
.item td { border-top: 0; border-bottom: 0; }
.filler td { height: 80px; border-top: 0; }
.bank { display: flex; align-items: center; gap: 18px; }
.details { min-width: 210px; }
.kv { display: flex; margin-top: 3px; } .kv span { width: 80px; flex: none; }
.qr { text-align: center; font-size: 8px; }
.qr svg { display: block; margin: 0 auto; width: 96px; height: 96px; }
.sign { margin-left: auto; align-self: stretch; display: flex; flex-direction: column; justify-content: space-between; text-align: right; font-weight: 700; }
</style></head><body>
<table>
<colgroup>
<col style="width:5%"><col style="width:12%"><col style="width:9%"><col style="width:9%"><col style="width:11%"><col style="width:8%">
<col style="width:10%"><col style="width:11%"><col style="width:4%"><col style="width:4%"><col style="width:4%"><col style="width:4%"><col style="width:9%">
</colgroup>
<tr><td colspan="13" class="title">Tax Invoice</td></tr>
<tr>
  <td colspan="6" rowspan="6">
    <div class="name">${businessName}</div>
    <div>${e(invoice.supplier_address)}</div>
    <div>GSTIN/UIN: ${e(invoice.supplier_gstin)}</div>
    <div>${DEALS_IN}</div>
    <div>${stateLabel(supplierState)}</div>
    <div>Contact: ${e(invoice.supplier_phone)}</div>
    <div>E-Mail : ${e(invoice.supplier_email)}</div>
  </td>
  <td colspan="2"><b>Invoice No.</b></td><td colspan="5"><b>Invoice Date :</b></td>
</tr>
<tr><td colspan="2">${e(invoice.invoice_number)}</td><td colspan="5">${formatDate(invoice.invoice_date)}</td></tr>
<tr><td colspan="2">Reference No. &amp; Date</td><td colspan="5">Other References</td></tr>
<tr><td colspan="2">&nbsp;<br>&nbsp;</td><td colspan="5">${invoice.status !== 'ISSUED' ? `<b>${e(invoice.status)}</b>` : ''}</td></tr>
<tr><td colspan="2" class="c">Bill of lading/LR-RR No.</td><td colspan="5" class="c">Vehicle No.</td></tr>
<tr><td colspan="2">&nbsp;</td><td colspan="5"></td></tr>
<tr><td colspan="2">Buyer (Bill to)</td><td colspan="4">${e(invoice.customer_name)}</td><td colspan="7" rowspan="4"></td></tr>
<tr><td colspan="2">Address / Phone</td><td colspan="4">${e([invoice.customer_address, invoice.customer_phone].filter(Boolean).join(', '))}</td></tr>
<tr><td colspan="2"><b>GSTIN</b></td><td colspan="4">${e(invoice.customer_gstin)}</td></tr>
<tr><td colspan="2">Place of Supply</td><td colspan="4">${stateLabel(buyerState)}</td></tr>
<tr>
  <th>Sl no.</th><th colspan="2">Description of Goods</th><th>HSN/SAC</th><th>QTY</th><th>Per Unit</th><th>Price/unit in Rs.</th><th>Taxable Value</th>
  ${intra ? '<th colspan="2">CGST</th><th colspan="2">SGST</th>' : '<th colspan="4">IGST</th>'}
  <th>Amount in Rs.</th>
</tr>
${itemRows}
<tr class="filler"><td></td><td colspan="2"></td><td></td><td></td><td></td><td></td><td></td>${intra ? '<td colspan="2"></td><td colspan="2"></td>' : '<td colspan="4"></td>'}<td></td></tr>
<tr><td></td><th colspan="2">Total</th><td></td><td></td><td></td><td></td><td class="r"><b>${money(invoice.taxable_amount_paise)}</b></td>
  ${taxCells(invoice.cgst_paise, invoice.sgst_paise, invoice.igst_paise)}<td class="r"><b>${money(lineTotal)}</b></td></tr>
<tr>
  <td></td><th>Taxable Amount</th><th>Tax%</th>${intra ? '<th>CGST</th><th>SGST</th>' : '<th colspan="2">IGST</th>'}
  <th>Tax value in Rs.</th><th>Invoice Value in Rs.</th><td colspan="5">Total in Rs.</td><td class="r">${money(invoice.total_paise)}</td>
</tr>
${summaryRows}
<tr><td colspan="7"></td><td colspan="5">Received in Rs.</td><td></td></tr>
<tr><td colspan="7"></td><td colspan="5"><b>Balance in Rs.</b></td><td></td></tr>
<tr><td colspan="7"></td><td colspan="5">Discount</td><td></td></tr>
<tr><td colspan="3">Invoice Amount in words :<br>&nbsp;</td><td colspan="5"><b>${e(amountInWords(invoice.total_paise))}</b></td><td colspan="5">E. &amp; O.E</td></tr>
<tr><td colspan="13">
  <div class="bank">
    <div class="details"><div class="c">Bank Account Details:</div>${bank}</div>
    <div class="qr">${qrHtml}</div>
    <div class="sign"><div>For ${businessName}</div><div>Authorised Signatory</div></div>
  </div>
</td></tr>
<tr><td colspan="13">Declaration: We declare that this Invoice shows the actual price of the goods described and that all particulars are true and correct.</td></tr>
<tr><td colspan="13" class="c">SUBJECT TO ASKA JURISDICTION<br>This is a Computer Generated Invoice</td></tr>
</table>
</body></html>`;

    const result = await Print.printToFileAsync({ html, base64: true });
    if (!result.base64) throw new Error('PDF generation did not return file data.');

    const shareableFile = new File(
        Paths.cache,
        `invoice-${invoice.id}-${Date.now()}.pdf`
    );
    shareableFile.create();
    await shareableFile.write(result.base64, { encoding: 'base64' });

    if (!shareableFile.exists) {
        throw new Error('PDF could not be prepared for sharing.');
    }

    return {
        uri: shareableFile.uri,
        numberOfPages: result.numberOfPages
    };
}
