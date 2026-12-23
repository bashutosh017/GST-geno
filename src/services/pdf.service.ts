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

interface TaxSummaryRow {
    hsn: string;
    taxablePaise: number;
    rateBasisPoints: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
}

export async function generateInvoicePdf(invoiceId: number) {
    const invoice = await getInvoiceById(invoiceId);

    if (!invoice) throw new Error('Invoice not found.');
    if (invoice.items.length === 0) throw new Error('This invoice has no items.');

    const itemsHtml = invoice.items.map((item, index) => {
        const unit = cleanUnit(item.unit);
        const taxableUnitPaise = item.quantity > 0
            ? Math.round(item.taxable_amount_paise / item.quantity)
            : item.taxable_amount_paise;

        return `
            <tr>
                <td class="center">${index + 1}</td>
                <td class="goods-name">${escapeHtml(item.product_name)}</td>
                <td class="center">${escapeHtml(item.hsn_sac || '-')}</td>
                <td class="center">${formatQuantity(item.quantity)} ${escapeHtml(unit)}</td>
                <td class="right">${formatRupees(item.unit_price_paise)}</td>
                <td class="right">${formatRupees(taxableUnitPaise)}</td>
                <td class="center">${escapeHtml(unit)}</td>
                <td class="right">${formatRupees(item.taxable_amount_paise + item.cgst_paise + item.sgst_paise + item.igst_paise)}</td>
            </tr>
        `;
    }).join('');

    const totalQuantityHtml = invoice.items
        .map(item => `${formatQuantity(item.quantity)} ${cleanUnit(item.unit)}`)
        .join(', ');

    const taxMap = new Map<string, TaxSummaryRow>();
    for (const item of invoice.items) {
        const hsn = item.hsn_sac?.trim() || '-';
        const key = `${hsn}|${item.gst_rate_basis_points}`;
        const existing = taxMap.get(key);

        if (existing) {
            existing.taxablePaise += item.taxable_amount_paise;
            existing.cgstPaise += item.cgst_paise;
            existing.sgstPaise += item.sgst_paise;
            existing.igstPaise += item.igst_paise;
        } else {
            taxMap.set(key, {
                hsn,
                taxablePaise: item.taxable_amount_paise,
                rateBasisPoints: item.gst_rate_basis_points,
                cgstPaise: item.cgst_paise,
                sgstPaise: item.sgst_paise,
                igstPaise: item.igst_paise
            });
        }
    }

    const taxRows = Array.from(taxMap.values()).map(row => {
        const totalTax = row.cgstPaise + row.sgstPaise + row.igstPaise;

        if (invoice.supply_type === 'INTRA_STATE') {
            const splitRate = row.rateBasisPoints / 200;
            return `
                <tr>
                    <td>${escapeHtml(row.hsn)}</td>
                    <td class="right">${formatRupees(row.taxablePaise)}</td>
                    <td class="center">${formatGSTRate(Math.round(splitRate * 100))}</td>
                    <td class="right">${formatRupees(row.cgstPaise)}</td>
                    <td class="center">${formatGSTRate(Math.round(splitRate * 100))}</td>
                    <td class="right">${formatRupees(row.sgstPaise)}</td>
                    <td class="right">${formatRupees(totalTax)}</td>
                </tr>
            `;
        }

        const fullRate = row.rateBasisPoints / 100;
        return `
            <tr>
                <td>${escapeHtml(row.hsn)}</td>
                <td class="right">${formatRupees(row.taxablePaise)}</td>
                <td class="center">${formatGSTRate(Math.round(fullRate * 100))}</td>
                <td class="right">${formatRupees(row.igstPaise)}</td>
                <td class="right">${formatRupees(totalTax)}</td>
            </tr>
        `;
    }).join('');

    const taxTable = invoice.supply_type === 'INTRA_STATE'
        ? `
            <table class="tax-table">
                <thead>
                    <tr>
                        <th rowspan="2">HSN/SAC</th>
                        <th rowspan="2">Taxable Value</th>
                        <th colspan="2">CGST</th>
                        <th colspan="2">SGST/UTGST</th>
                        <th rowspan="2">Total Tax Amount</th>
                    </tr>
                    <tr>
                        <th>Rate</th><th>Amount</th>
                        <th>Rate</th><th>Amount</th>
                    </tr>
                </thead>
                <tbody>
                    ${taxRows}
                    <tr class="tax-total">
                        <td>Total</td>
                        <td class="right">${formatRupees(invoice.taxable_amount_paise)}</td>
                        <td></td>
                        <td class="right">${formatRupees(invoice.cgst_paise)}</td>
                        <td></td>
                        <td class="right">${formatRupees(invoice.sgst_paise)}</td>
                        <td class="right">${formatRupees(invoice.cgst_paise + invoice.sgst_paise)}</td>
                    </tr>
                </tbody>
            </table>
        `
        : `
            <table class="tax-table">
                <thead>
                    <tr>
                        <th>HSN/SAC</th>
                        <th>Taxable Value</th>
                        <th>IGST Rate</th>
                        <th>IGST Amount</th>
                        <th>Total Tax Amount</th>
                    </tr>
                </thead>
                <tbody>
                    ${taxRows}
                    <tr class="tax-total">
                        <td>Total</td>
                        <td class="right">${formatRupees(invoice.taxable_amount_paise)}</td>
                        <td></td>
                        <td class="right">${formatRupees(invoice.igst_paise)}</td>
                        <td class="right">${formatRupees(invoice.igst_paise)}</td>
                    </tr>
                </tbody>
            </table>
        `;

    const supplierAddress = [
        invoice.supplier_address,
        invoice.supplier_phone ? `Phone: ${invoice.supplier_phone}` : null,
        invoice.supplier_email ? `E-Mail: ${invoice.supplier_email}` : null
    ].filter((value): value is string => Boolean(value)).join('<br>');

    const customerAddress = [
        invoice.customer_address,
        invoice.customer_phone ? `Phone: ${invoice.customer_phone}` : null
    ].filter((value): value is string => Boolean(value)).join('<br>');

    // Whatever separates the stored total from the line amounts, so the
    // printed rows always add up to the total (and to the QR amount).
    const roundOffPaise = invoice.total_paise - (invoice.taxable_amount_paise +
        invoice.cgst_paise + invoice.sgst_paise + invoice.igst_paise);

    const businessName = escapeHtml(invoice.supplier_business_name || 'Business');
    const stateName = invoice.supplier_state_code
        ? `State Name : ${escapeHtml(invoice.supplier_state_code)}`
        : '';
    const customerState = invoice.customer_state_code
        ? `State Name : ${escapeHtml(invoice.customer_state_code)}`
        : invoice.place_of_supply_state_code
            ? `State Name : Code : ${escapeHtml(invoice.place_of_supply_state_code)}`
            : '';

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
            width: 110
        });
        qrHtml = `${svg}<div>Scan to pay ₹ ${formatRupees(invoice.total_paise)} by UPI</div>`;
    } else if (upiId && invoice.status !== 'ISSUED') {
        qrHtml = `<strong>${escapeHtml(invoice.status)}: do not pay</strong>`;
    }

    const bankLines = ([
        ['Bank Name', invoice.supplier_bank_name],
        ['Account Holder', invoice.supplier_account_holder],
        ['Account Number', invoice.supplier_account_number],
        ['IFSC Code', invoice.supplier_ifsc_code],
        ['UPI ID', upiId]
    ] as [string, string | null][])
        .filter(([, value]) => Boolean(value))
        .map(([label, value]) => `<div>${label}: <strong>${escapeHtml(value)}</strong></div>`)
        .join('');

    const paymentHtml = bankLines ? `
        <table class="payment-table no-break">
            <tr>
                <td class="bank"><div class="declaration-title">Bank Details</div>${bankLines}</td>
                <td class="qr">${qrHtml}</td>
            </tr>
        </table>
    ` : '';

    const html = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            @page { size: A4 portrait; margin: 7mm; }
            * { box-sizing: border-box; }
            body {
                margin: 0;
                color: #111;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 8.5px;
            }
            .invoice {
                width: 100%;
                border: 1px solid #4b4b4b;
            }
            .title {
                height: 28px;
                padding-top: 8px;
                font-size: 15px;
                font-weight: 700;
                text-align: center;
            }
            table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
            }
            .header-table td,
            .items-table th,
            .items-table td,
            .tax-table th,
            .tax-table td,
            .tax-words,
            .sign-table td {
                border: 1px solid #777;
            }
            .header-table td {
                height: 24px;
                padding: 5px 7px;
                vertical-align: top;
            }
            .supplier { width: 58%; }
            .meta { width: 42%; }
            .supplier-name {
                font-size: 10.5px;
                font-weight: 700;
                margin-bottom: 3px;
            }
            .supplier-address,
            .party-address {
                line-height: 1.25;
            }
            .meta-table td {
                width: 50%;
                height: 32px;
                border: 0;
                border-right: 1px solid #777;
                border-bottom: 1px solid #777;
                padding: 4px 6px;
            }
            .meta-table tr:last-child td { border-bottom: 0; }
            .meta-table td:last-child { border-right: 0; }
            .meta-label { display: block; margin-bottom: 2px; }
            .customer-table td {
                height: 52px;
                padding: 5px 7px;
                vertical-align: top;
            }
            .customer-table .ship { width: 58%; }
            .customer-table .buyer { width: 42%; }
            .party-title { font-weight: 700; margin-bottom: 4px; }
            .items-table th,
            .tax-table th {
                background: #fff;
                font-weight: 700;
                text-align: center;
            }
            .items-table th,
            .items-table td {
                padding: 4px 3px;
                overflow-wrap: anywhere;
                vertical-align: middle;
            }
            .items-table th { height: 30px; }
            .items-table tbody tr:first-child td { height: 38px; }
            .items-table .item-lines td {
                height: 46px;
                border-top: 0;
            }
            .items-table .goods-name {
                text-transform: uppercase;
                font-weight: 700;
            }
            .items-table .total-row td {
                height: 26px;
                font-weight: 700;
            }
            .center { text-align: center; }
            .right { text-align: right; }
            .amount-words {
                padding: 7px;
                height: 44px;
                vertical-align: middle !important;
            }
            .amount-words .label {
                display: block;
                margin-bottom: 4px;
            }
            .amount-words strong { font-weight: 700; }
            .eoe {
                text-align: right;
                font-style: italic;
            }
            .tax-table {
                font-size: 8px;
            }
            .tax-table th,
            .tax-table td {
                height: 23px;
                padding: 3px 4px;
            }
            .tax-table .tax-total td { font-weight: 700; }
            .tax-words {
                height: 28px;
                padding: 5px 7px;
            }
            .payment-table td {
                border: 1px solid #777;
                padding: 6px 7px;
                vertical-align: top;
                line-height: 1.5;
            }
            .payment-table .bank { width: 58%; }
            .payment-table .qr { width: 42%; text-align: center; }
            .payment-table svg { width: 110px; height: 110px; }
            .sign-table td {
                height: 72px;
                padding: 6px 7px;
                vertical-align: bottom;
            }
            .sign-table .left-sign { width: 58%; }
            .sign-table .right-sign { width: 42%; text-align: right; }
            .signature-copy { margin-bottom: 30px; }
            .declaration-title { font-weight: 700; margin-bottom: 5px; }
            .declaration-copy { line-height: 1.25; }
            .jurisdiction {
                height: 18px;
                padding-top: 5px;
                text-align: center;
                font-weight: 700;
            }
            .no-break { page-break-inside: avoid; }
        </style>
    </head>
    <body>
        <div class="invoice">
            <div class="title">TAX INVOICE</div>

            <table class="header-table">
                <tr>
                    <td class="supplier">
                        <div class="supplier-name">${businessName}</div>
                        ${supplierAddress ? `<div class="supplier-address">${supplierAddress}</div>` : ''}
                        ${invoice.supplier_gstin ? `<div>GSTIN/UIN: ${escapeHtml(invoice.supplier_gstin)}</div>` : ''}
                        ${stateName ? `<div>${stateName}</div>` : ''}
                    </td>
                    <td class="meta">
                        <table class="meta-table">
                            <tr>
                                <td><span class="meta-label">Invoice No.</span><strong>${escapeHtml(invoice.invoice_number)}</strong></td>
                                <td><span class="meta-label">Dated</span><strong>${formatDate(invoice.invoice_date)}</strong></td>
                            </tr>
                            <tr>
                                <td><span class="meta-label">Reference No. &amp; Date.</span><strong>${escapeHtml(invoice.invoice_number)} dt. ${formatDate(invoice.invoice_date)}</strong></td>
                                <td><span class="meta-label">Other References</span></td>
                            </tr>
                            <tr>
                                <td colspan="2" style="border-right:0;height:42px">
                                    <span class="meta-label">Invoice Status</span>
                                    <strong>${escapeHtml(invoice.status)}</strong>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
            </table>

            <table class="customer-table">
                <tr>
                    <td class="ship">
                        <div class="party-title">Consignee (Ship to)</div>
                        <strong>${escapeHtml(invoice.customer_name)}</strong>
                        ${customerAddress ? `<div class="party-address">${customerAddress}</div>` : ''}
                        ${customerState ? `<div>${customerState}</div>` : ''}
                        <div>Terms of Delivery / Notes</div>
                    </td>
                    <td rowspan="2"></td>
                </tr>
                <tr>
                    <td class="buyer">
                        <div class="party-title">Buyer (Bill to)</div>
                        <strong>${escapeHtml(invoice.customer_name)}</strong>
                        ${customerAddress ? `<div class="party-address">${customerAddress}</div>` : ''}
                        ${customerState ? `<div>${customerState}</div>` : ''}
                    </td>
                </tr>
            </table>

            <table class="items-table">
                <thead>
                    <tr>
                        <th style="width:7%">Sl<br>No.</th>
                        <th style="width:24%">Description of Goods</th>
                        <th style="width:10%">HSN/SAC</th>
                        <th style="width:10%">Quantity</th>
                        <th style="width:10%">Rate (Incl. of Tax)</th>
                        <th style="width:10%">Rate</th>
                        <th style="width:7%">per</th>
                        <th style="width:22%">Amount</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsHtml}
                    <tr class="item-lines">
                        <td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
                    </tr>
                    ${invoice.supply_type === 'INTRA_STATE' ? `
                        <tr>
                            <td></td><td class="right"><strong>CGST</strong></td><td colspan="5"></td>
                            <td class="right">${formatRupees(invoice.cgst_paise)}</td>
                        </tr>
                        <tr>
                            <td></td><td class="right"><strong>SGST</strong></td><td colspan="5"></td>
                            <td class="right">${formatRupees(invoice.sgst_paise)}</td>
                        </tr>
                    ` : `
                        <tr>
                            <td></td><td class="right"><strong>IGST</strong></td><td colspan="5"></td>
                            <td class="right">${formatRupees(invoice.igst_paise)}</td>
                        </tr>
                    `}
                    <tr>
                        <td></td><td class="right"><strong>Rounded Off</strong></td><td colspan="5"></td>
                        <td class="right">${formatRupees(roundOffPaise)}</td>
                    </tr>
                    <tr class="total-row">
                        <td colspan="3" class="right">Total</td>
                        <td class="center">${escapeHtml(totalQuantityHtml)}</td>
                        <td colspan="3"></td>
                        <td class="right">₹ ${formatRupees(invoice.total_paise)}</td>
                    </tr>
                </tbody>
            </table>

            <table>
                <tr>
                    <td class="amount-words">
                        <span class="label">Amount Chargeable (in words)</span>
                        <strong>${escapeHtml(amountInWords(invoice.total_paise))}</strong>
                    </td>
                    <td style="width:20%;border:1px solid #777;border-left:0" class="amount-words eoe">E. &amp; O.E</td>
                </tr>
            </table>

            ${taxTable}

            <div class="tax-words">
                <strong>Tax Amount (in words) :</strong>
                ${escapeHtml(amountInWords(invoice.cgst_paise + invoice.sgst_paise + invoice.igst_paise))}
            </div>

            ${paymentHtml}

            <table class="sign-table no-break">
                <tr>
                    <td class="left-sign">
                        <strong>Company's PAN:</strong>
                        ${invoice.supplier_gstin ? escapeHtml(invoice.supplier_gstin.slice(2, 12)) : '-'}
                        <div style="margin-top:12px" class="declaration-title">Declaration</div>
                        <div class="declaration-copy">
                            We declare that this invoice shows the actual price of the goods
                            described and that all particulars are true and correct.
                        </div>
                    </td>
                    <td class="right-sign">
                        <div>for ${businessName}</div>
                        <div class="signature-copy"></div>
                        <strong>Authorised Signatory</strong>
                    </td>
                </tr>
            </table>
            <div class="jurisdiction">SUBJECT TO ASKA JURISDICTION</div>
        </div>
    </body>
    </html>
    `;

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
