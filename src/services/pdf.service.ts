import * as Print from 'expo-print';
import * as QRCode from 'qrcode';
import { File, Paths } from 'expo-file-system';

import { getInvoiceById } from './invoice.service';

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

function formatDate(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return escapeHtml(value);
    }

    return date.toLocaleDateString('en-IN');
}

function formatGSTRate(basisPoints: number): string {
    return `${(basisPoints / 100).toFixed(2)}%`;
}

function wordsBelowThousand(value: number): string {
    const ones = [
        'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
        'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
        'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
        'nineteen'
    ];
    const tens = [
        '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty',
        'seventy', 'eighty', 'ninety'
    ];

    if (value < 20) {
        return ones[value];
    }

    if (value < 100) {
        const remainder = value % 10;
        return `${tens[Math.floor(value / 10)]}${remainder ? ` ${ones[remainder]}` : ''}`;
    }

    const remainder = value % 100;
    return `${ones[Math.floor(value / 100)]} hundred${remainder ? ` ${wordsBelowThousand(remainder)}` : ''}`;
}

function amountInWords(totalPaise: number): string {
    let rupees = Math.floor(totalPaise / 100);
    const paise = totalPaise % 100;
    const words: string[] = [];
    const scaleNames = [
        'thousand', 'lakh', 'crore', 'arab', 'kharab', 'neel'
    ];

    const lastThreeDigits = rupees % 1000;

    if (lastThreeDigits > 0) {
        words.unshift(wordsBelowThousand(lastThreeDigits));
    }

    rupees = Math.floor(rupees / 1000);

    for (let scaleIndex = 0; rupees > 0; scaleIndex++) {
        const group = rupees % 100;

        if (group > 0) {
            const scaleName = scaleNames[scaleIndex] ?? 'higher value';
            words.unshift(`${wordsBelowThousand(group)} ${scaleName}`);
        }

        rupees = Math.floor(rupees / 100);
    }

    const rupeeWords = words.length ? words.join(' ') : 'zero';
    const paiseWords = paise
        ? ` and ${wordsBelowThousand(paise)} paise`
        : '';

    return `${rupeeWords} rupees${paiseWords} only`;
}

function createUPIPaymentURI(
    upiId: string,
    payeeName: string,
    amountPaise: number,
    invoiceNumber: string
): string {
    const amount = (amountPaise / 100).toFixed(2);

    return (
        `upi://pay?pa=${encodeURIComponent(upiId)}` +
        `&pn=${encodeURIComponent(payeeName)}` +
        `&am=${amount}` +
        '&cu=INR' +
        `&tn=${encodeURIComponent(`Invoice ${invoiceNumber}`)}`
    );
}

export async function generateInvoicePdf(invoiceId: number) {
    const invoice = await getInvoiceById(invoiceId);

    if (!invoice) {
        throw new Error('Invoice not found.');
    }

    if (invoice.items.length === 0) {
        throw new Error('This invoice has no items.');
    }

    const upiId = String(invoice.supplier_upi_id || '').trim();
    const payeeName = String(
        invoice.supplier_upi_payee_name ||
        invoice.supplier_business_name ||
        ''
    ).trim();

    let upiHtml = '<div class="qr-placeholder">UPI not configured</div>';

    if (upiId) {
        const paymentURI = createUPIPaymentURI(
            upiId,
            payeeName,
            invoice.total_paise,
            invoice.invoice_number
        );

        const qrCodeSvg = await QRCode.toString(paymentURI, {
            errorCorrectionLevel: 'M',
            type: 'svg',
            width: 180,
            margin: 2
        });

        upiHtml = `
            <div class="qr-code">${qrCodeSvg}</div>
            <div class="qr-caption">Scan to pay using UPI</div>
        `;
    }

    const itemsHtml = invoice.items.map((item, index) => {
        const gstAmount =
            item.cgst_paise + item.sgst_paise + item.igst_paise;

        return `
            <tr>
                <td class="center">${index + 1}</td>
                <td>${escapeHtml(item.product_name)}</td>
                <td class="center">${escapeHtml(item.hsn_sac || '-')}</td>
                <td class="center">${escapeHtml(item.quantity)}</td>
                <td class="right">${formatRupees(item.unit_price_paise)}</td>
                <td class="right">${formatRupees(item.taxable_amount_paise)}</td>
                <td class="center">${formatGSTRate(item.gst_rate_basis_points)}</td>
                <td class="right">${formatRupees(gstAmount)}</td>
                <td class="right">${formatRupees(item.total_paise)}</td>
            </tr>
        `;
    }).join('');

    const totalTaxPaise =
        invoice.cgst_paise + invoice.sgst_paise + invoice.igst_paise;

    const gstRows = invoice.supply_type === 'INTRA_STATE'
        ? `
            <tr><td>CGST</td><td class="right">₹ ${formatRupees(invoice.cgst_paise)}</td></tr>
            <tr><td>SGST</td><td class="right">₹ ${formatRupees(invoice.sgst_paise)}</td></tr>
        `
        : `
            <tr><td>IGST</td><td class="right">₹ ${formatRupees(invoice.igst_paise)}</td></tr>
        `;

    const bankDetails: [string, string | null][] = [
        ['Bank Name', invoice.supplier_bank_name],
        ['Account Holder', invoice.supplier_account_holder],
        ['Account Number', invoice.supplier_account_number],
        ['IFSC Code', invoice.supplier_ifsc_code],
        ['UPI ID', upiId]
    ];

    const availableBankDetails = bankDetails.filter(
        (row): row is [string, string] => Boolean(row[1])
    );

    const bankRows = availableBankDetails.length
        ? availableBankDetails.map(([label, value]) => `
            <tr>
                <td class="bank-label">${escapeHtml(label)}</td>
                <td>${escapeHtml(value)}</td>
            </tr>
        `).join('')
        : '<tr><td colspan="2">Bank details not provided</td></tr>';

    const addressLines = [
        invoice.supplier_address,
        invoice.supplier_phone ? `Phone: ${invoice.supplier_phone}` : null,
        invoice.supplier_email,
        invoice.supplier_gstin ? `GSTIN: ${invoice.supplier_gstin}` : null
    ].filter((value): value is string => Boolean(value));

    const customerLines: [string, string | null][] = [
        ['Name', invoice.customer_name],
        ['Address', invoice.customer_address],
        ['Phone', invoice.customer_phone],
        ['GSTIN', invoice.customer_gstin],
        ['Place of Supply', invoice.place_of_supply_state_code]
    ];

    const invoiceLines: [string, string | null][] = [
        ['Invoice No.', invoice.invoice_number],
        ['Invoice Date', formatDate(invoice.invoice_date)],
        ['Status', invoice.status],
        ['Supply Type', invoice.supply_type.replace('_', ' ')]
    ];

    const detailRows = (rows: [string, string | null][]) => rows
        .filter((row): row is [string, string] => Boolean(row[1]))
        .map(([label, value]) => `
        <div class="detail-line">
            <strong>${escapeHtml(label)}:</strong>
            <span>${escapeHtml(value)}</span>
        </div>
    `).join('');

    const minimumItemSpace = invoice.items.length <= 3
        ? `<tr class="item-space"><td colspan="9"></td></tr>`
        : '';

    const businessName = escapeHtml(
        invoice.supplier_business_name || 'Business'
    );

    const html = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
            @page {
                size: A4 portrait;
                margin: 9mm;
            }

            * {
                box-sizing: border-box;
            }

            body {
                margin: 0;
                color: #172033;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 9px;
            }

            .invoice {
                width: 100%;
                border: 1px solid #263142;
            }

            .brand-header {
                display: table;
                width: 100%;
                min-height: 72px;
                padding: 10px 12px;
                border-bottom: 1px solid #263142;
            }

            .brand-copy,
            .brand-side {
                display: table-cell;
                vertical-align: middle;
            }

            .brand-copy {
                width: 76%;
            }

            .brand-name {
                margin: 0 0 5px;
                color: #202b59;
                font-size: 19px;
                font-weight: 800;
                text-transform: uppercase;
            }

            .brand-details {
                margin: 2px 0;
                color: #3f4b5c;
                font-size: 8px;
            }

            .brand-side {
                color: #138b8d;
                font-size: 10px;
                font-weight: bold;
                text-align: right;
            }

            .invoice-bar {
                display: table;
                width: 100%;
                padding: 6px 9px;
                background: #eaf3f3;
                border-bottom: 1px solid #263142;
            }

            .invoice-title,
            .copy-label {
                display: table-cell;
                vertical-align: middle;
            }

            .invoice-title {
                font-size: 13px;
                font-weight: bold;
                text-align: center;
            }

            .copy-label {
                width: 27%;
                font-size: 7px;
                font-weight: bold;
                text-align: right;
                text-transform: uppercase;
            }

            .party-table,
            .items-table,
            .amount-table,
            .payment-table,
            .signatures {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
            }

            .party-table th {
                padding: 5px 7px;
                background: #f0f2f5;
                border: 1px solid #667080;
                font-size: 8px;
                text-align: left;
            }

            .party-table td {
                width: 50%;
                padding: 6px 7px;
                border: 1px solid #667080;
                vertical-align: top;
            }

            .detail-line {
                display: table;
                width: 100%;
                margin: 0 0 3px;
                line-height: 1.25;
            }

            .detail-line strong,
            .detail-line span {
                display: table-cell;
            }

            .detail-line strong {
                width: 31%;
                padding-right: 4px;
            }

            .section-heading {
                padding: 6px 7px;
                background: #f0f2f5;
                border-bottom: 1px solid #667080;
                font-size: 8px;
                font-weight: bold;
                text-transform: uppercase;
            }

            .items-table {
                font-size: 7px;
            }

            .items-table th,
            .items-table td {
                padding: 5px 3px;
                border: 1px solid #667080;
                vertical-align: middle;
                overflow-wrap: anywhere;
            }

            .items-table th {
                background: #f7f8fa;
                font-weight: bold;
                text-align: center;
            }

            .items-table td {
                height: 23px;
            }

            .items-table .item-space td {
                height: 105px;
                border-top: 0;
            }

            .items-table .total-row td {
                height: 25px;
                font-weight: bold;
            }

            .center {
                text-align: center;
            }

            .right {
                text-align: right;
            }

            .bottom-table {
                width: 100%;
                border-collapse: collapse;
            }

            .bottom-table > tbody > tr > td {
                border: 1px solid #667080;
                vertical-align: top;
            }

            .words-cell {
                width: 60%;
                padding: 8px;
            }

            .words-label {
                margin-bottom: 6px;
                font-size: 8px;
                font-weight: bold;
            }

            .words-value {
                font-size: 8px;
                font-weight: bold;
                text-transform: uppercase;
            }

            .amount-cell {
                width: 40%;
                padding: 0;
            }

            .amount-table td {
                padding: 5px 6px;
                border-bottom: 1px solid #c5cad2;
            }

            .amount-table tr:last-child td {
                border-bottom: 0;
            }

            .amount-table .grand-total td {
                background: #eaf3f3;
                font-size: 10px;
                font-weight: bold;
            }

            .payment-table td {
                padding: 7px;
                border: 1px solid #667080;
                vertical-align: top;
            }

            .bank-cell {
                width: 55%;
            }

            .qr-cell {
                width: 45%;
                text-align: center;
                vertical-align: middle !important;
            }

            .bank-table {
                width: 100%;
                border-collapse: collapse;
            }

            .bank-table td {
                padding: 3px 2px;
                border: 0;
                font-size: 8px;
                overflow-wrap: anywhere;
            }

            .bank-label {
                width: 36%;
                font-weight: bold;
            }

            .qr-code svg {
                width: 90px;
                height: 90px;
            }

            .qr-caption {
                margin-top: 3px;
                font-size: 7px;
                font-weight: bold;
            }

            .qr-placeholder {
                padding: 18px 4px;
                color: #687386;
                font-size: 8px;
            }

            .terms {
                padding: 6px 8px;
                border: 1px solid #667080;
            }

            .terms-title {
                margin-bottom: 4px;
                font-size: 8px;
                font-weight: bold;
            }

            .terms-copy {
                margin: 0;
                line-height: 1.35;
            }

            .signatures td {
                width: 50%;
                height: 55px;
                padding: 7px;
                border: 1px solid #667080;
                vertical-align: bottom;
                text-align: center;
            }

            .signature-name {
                min-height: 22px;
                font-weight: bold;
            }

            .signature-line {
                padding-top: 5px;
                border-top: 1px solid #667080;
                font-size: 8px;
            }

            .footer {
                padding: 7px;
                color: #4b5563;
                font-size: 7px;
                text-align: center;
            }

            .no-break {
                page-break-inside: avoid;
            }
        </style>
    </head>
    <body>
        <div class="invoice">
            <div class="brand-header">
                <div class="brand-copy">
                    <h1 class="brand-name">${businessName}</h1>
                    ${addressLines.map(line => `<div class="brand-details">${escapeHtml(line)}</div>`).join('')}
                </div>
                <div class="brand-side">GST<br>INVOICE</div>
            </div>

            <div class="invoice-bar">
                <div class="copy-label">Original for recipient</div>
                <div class="invoice-title">TAX INVOICE</div>
                <div class="copy-label"></div>
            </div>

            <table class="party-table">
                <thead>
                    <tr>
                        <th>Customer Details</th>
                        <th>Invoice Details</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>${detailRows(customerLines)}</td>
                        <td>${detailRows(invoiceLines)}</td>
                    </tr>
                </tbody>
            </table>

            <div class="section-heading">Product / Service Details</div>
            <table class="items-table">
                <thead>
                    <tr>
                        <th style="width: 5%">Sr.</th>
                        <th style="width: 24%">Name of Product / Service</th>
                        <th style="width: 9%">HSN / SAC</th>
                        <th style="width: 7%">Qty</th>
                        <th style="width: 10%">Rate incl. GST (₹)</th>
                        <th style="width: 12%">Taxable Value</th>
                        <th style="width: 7%">GST %</th>
                        <th style="width: 12%">GST Amount</th>
                        <th style="width: 14%">Total (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsHtml}
                    ${minimumItemSpace}
                    <tr class="total-row">
                        <td colspan="5" class="right">Total</td>
                        <td class="right">${formatRupees(invoice.taxable_amount_paise)}</td>
                        <td></td>
                        <td class="right">${formatRupees(totalTaxPaise)}</td>
                        <td class="right">${formatRupees(invoice.total_paise)}</td>
                    </tr>
                </tbody>
            </table>

            <table class="bottom-table no-break">
                <tbody>
                    <tr>
                        <td class="words-cell">
                            <div class="words-label">Total in words</div>
                            <div class="words-value">${escapeHtml(amountInWords(invoice.total_paise))}</div>
                        </td>
                        <td class="amount-cell">
                            <table class="amount-table">
                                <tbody>
                                    <tr>
                                        <td>Taxable Amount</td>
                                        <td class="right">₹ ${formatRupees(invoice.taxable_amount_paise)}</td>
                                    </tr>
                                    ${gstRows}
                                    <tr>
                                        <td>Total Tax</td>
                                        <td class="right">₹ ${formatRupees(totalTaxPaise)}</td>
                                    </tr>
                                    <tr class="grand-total">
                                        <td>Total Amount After Tax</td>
                                        <td class="right">₹ ${formatRupees(invoice.total_paise)}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </td>
                    </tr>
                </tbody>
            </table>

            <table class="payment-table no-break">
                <tbody>
                    <tr>
                        <td class="bank-cell">
                            <div class="section-heading">Bank Details</div>
                            <table class="bank-table">
                                <tbody>${bankRows}</tbody>
                            </table>
                        </td>
                        <td class="qr-cell">
                            ${upiHtml}
                        </td>
                    </tr>
                </tbody>
            </table>

            <div class="terms no-break">
                <div class="terms-title">Terms &amp; Conditions</div>
                <p class="terms-copy">
                    Please contact us if you have any questions about this invoice.
                    Payment details are provided above where configured.
                </p>
            </div>

            <table class="signatures no-break">
                <tbody>
                    <tr>
                        <td>
                            <div class="signature-name"></div>
                            <div class="signature-line">Customer Signature</div>
                        </td>
                        <td>
                            <div class="signature-name">For ${businessName}</div>
                            <div class="signature-line">Authorised Signatory</div>
                        </td>
                    </tr>
                </tbody>
            </table>

            <div class="footer">
                This is a computer-generated invoice. No signature is required.
                <br>Thank you for your business.
            </div>
        </div>
    </body>
    </html>
    `;

    const result = await Print.printToFileAsync({
        html,
        base64: true
    });

    if (!result.base64) {
        throw new Error('PDF generation did not return file data.');
    }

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
