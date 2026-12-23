import { getDatabase } from '../database/connection';
import type { Customer } from './customer.service';
import type { SupplyType } from '../utils/gst';
import {
    calculateGST,
    normalizeStateCode
} from '../utils/gst';

export interface InvoiceItemInput {
    product_id: number;
    product_name: string;
    hsn_sac?: string;
    quantity: number;
    unit_price_paise: number;
    gst_rate_basis_points: number;
}

export interface CreateInvoiceInput {
    customer: Customer;
    invoice_date: string;
    place_of_supply_state_code: string;
    supply_type: SupplyType;
    items: InvoiceItemInput[];
}

export interface InvoiceSummary {
    id: number;
    invoice_number: string;
    customer_name: string;
    invoice_date: string;
    total_paise: number;
    status: 'DRAFT' | 'ISSUED' | 'CANCELLED';
}

export interface InvoiceItemRecord {
    id: number;
    product_id: number | null;
    product_name: string;
    hsn_sac: string | null;
    unit: string;
    quantity: number;
    unit_price_paise: number;
    gst_rate_basis_points: number;
    taxable_amount_paise: number;
    cgst_paise: number;
    sgst_paise: number;
    igst_paise: number;
    total_paise: number;
}

export interface InvoiceRecord extends InvoiceSummary {
    customer_id: number | null;
    customer_gstin: string | null;
    customer_address: string | null;
    customer_phone: string | null;
    customer_state_code: string | null;
    place_of_supply_state_code: string;
    supply_type: SupplyType;
    taxable_amount_paise: number;
    cgst_paise: number;
    sgst_paise: number;
    igst_paise: number;
    price_includes_gst: number;

    supplier_business_name: string | null;
    supplier_gstin: string | null;
    supplier_address: string | null;
    supplier_phone: string | null;
    supplier_email: string | null;
    supplier_state_code: string | null;
    supplier_bank_name: string | null;
    supplier_account_holder: string | null;
    supplier_account_number: string | null;
    supplier_ifsc_code: string | null;
    supplier_upi_id: string | null;
    supplier_upi_payee_name: string | null;

    cancelled_at: string | null;
    cancellation_reason: string | null;
    items: InvoiceItemRecord[];
}

interface BusinessSettingsRow {
    business_name: string;
    gstin: string | null;
    address: string | null;
    state_code: string | null;
    phone: string | null;
    email: string | null;
    bank_name: string | null;
    account_holder: string | null;
    account_number: string | null;
    ifsc_code: string | null;
    upi_id: string | null;
    upi_payee_name: string | null;
    invoice_prefix: string | null;
    next_invoice_number: number | null;
}

interface CustomerRow {
    id: number;
    name: string;
    gstin: string | null;
    address: string | null;
    phone: string | null;
    state_code: string | null;
}

interface InvoiceTotals {
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
}

interface ValidatedInvoiceInput {
    customerId: number;
    placeOfSupply: string;
}

function isValidInvoiceDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

function validateInvoiceInput(
    input: CreateInvoiceInput
): ValidatedInvoiceInput {
    const customerId = input.customer?.id;

    if (
        typeof customerId !== 'number' ||
        !Number.isInteger(customerId) ||
        customerId <= 0
    ) {
        throw new Error('A saved customer is required to create an invoice.');
    }

    if (!isValidInvoiceDate(input.invoice_date)) {
        throw new Error('Invoice date must be a valid YYYY-MM-DD date.');
    }

    const placeOfSupply = normalizeStateCode(
        input.place_of_supply_state_code
    );

    if (!placeOfSupply) {
        throw new Error('Place of Supply must be a valid GST state code.');
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
        throw new Error('At least one invoice item is required.');
    }

    for (const item of input.items) {
        if (
            !Number.isInteger(item.product_id) ||
            item.product_id <= 0
        ) {
            throw new Error('Invoice item has an invalid product ID.');
        }

        if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
            throw new Error('Invoice item quantity must be greater than zero.');
        }

        if (
            !Number.isFinite(item.unit_price_paise) ||
            item.unit_price_paise < 0
        ) {
            throw new Error('Invoice item has an invalid unit price.');
        }

        if (
            !Number.isFinite(item.gst_rate_basis_points) ||
            item.gst_rate_basis_points < 0
        ) {
            throw new Error('Invoice item has an invalid GST rate.');
        }
    }

    return {
        customerId,
        placeOfSupply
    };
}

function calculateInvoiceTotals(
    items: InvoiceItemInput[],
    supplyType: SupplyType
) {
    const totals: InvoiceTotals = {
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        total: 0
    };

    const calculatedItems = items.map(item => {
        const calculation = calculateGST(
            item.quantity,
            item.unit_price_paise,
            item.gst_rate_basis_points,
            supplyType
        );

        totals.taxable += calculation.taxableAmountPaise;
        totals.cgst += calculation.cgstPaise;
        totals.sgst += calculation.sgstPaise;
        totals.igst += calculation.igstPaise;
        totals.total += calculation.totalAmountPaise;

        return {
            ...item,
            calculation
        };
    });

    return { totals, calculatedItems };
}

export async function createInvoice(input: CreateInvoiceInput) {
    const { customerId, placeOfSupply } =
        validateInvoiceInput(input);

    const db = await getDatabase();
    let invoiceNumber = '';

    await db.withTransactionAsync(async () => {
        const [business, customer] = await Promise.all([
            db.getFirstAsync<BusinessSettingsRow>(
                'SELECT * FROM business_settings WHERE id = 1'
            ),
            db.getFirstAsync<CustomerRow>(
                'SELECT * FROM customers WHERE id = ?',
                customerId
            )
        ]);

        if (!business) {
            throw new Error('Business settings must be saved before invoicing.');
        }

        if (!customer) {
            throw new Error('The selected customer no longer exists.');
        }

        const supplierState = normalizeStateCode(business.state_code);

        if (!supplierState) {
            throw new Error('Business state code is required to create an invoice.');
        }

        const supplyType: SupplyType =
            supplierState === placeOfSupply
                ? 'INTRA_STATE'
                : 'INTER_STATE';

        if (input.supply_type !== supplyType) {
            throw new Error(
                'Supply type does not match the business and customer states.'
            );
        }

        const { totals, calculatedItems } = calculateInvoiceTotals(
            input.items,
            supplyType
        );

        const sequence = business.next_invoice_number ?? 1;
        const prefix = business.invoice_prefix?.trim() || 'INV';

        if (!Number.isSafeInteger(sequence) || sequence < 1) {
            throw new Error('The next invoice number is invalid.');
        }

        invoiceNumber = `${prefix}-${String(sequence).padStart(4, '0')}`;

        const reservation = await db.runAsync(
            `UPDATE business_settings
             SET next_invoice_number = ?
             WHERE id = 1 AND next_invoice_number = ?`,
            sequence + 1,
            sequence
        );

        if (reservation.changes !== 1) {
            throw new Error(
                'Unable to reserve the next invoice number. Please try again.'
            );
        }

        const invoiceResult = await db.runAsync(
            `INSERT INTO invoices (
                invoice_number,
                customer_id,
                customer_name,
                customer_gstin,
                customer_address,
                customer_phone,
                customer_state_code,
                invoice_date,
                place_of_supply_state_code,
                supply_type,
                taxable_amount_paise,
                cgst_paise,
                sgst_paise,
                igst_paise,
                total_paise,
                price_includes_gst,
                supplier_business_name,
                supplier_gstin,
                supplier_address,
                supplier_phone,
                supplier_email,
                supplier_state_code,
                supplier_bank_name,
                supplier_account_holder,
                supplier_account_number,
                supplier_ifsc_code,
                supplier_upi_id,
                supplier_upi_payee_name
            )
            VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )`,
            invoiceNumber,
            customer.id,
            customer.name,
            customer.gstin,
            customer.address,
            customer.phone,
            customer.state_code,
            input.invoice_date,
            placeOfSupply,
            supplyType,
            totals.taxable,
            totals.cgst,
            totals.sgst,
            totals.igst,
            totals.total,
            1,
            business.business_name,
            business.gstin,
            business.address,
            business.phone,
            business.email,
            business.state_code,
            business.bank_name,
            business.account_holder,
            business.account_number,
            business.ifsc_code,
            business.upi_id,
            business.upi_payee_name
        );

        for (const item of calculatedItems) {
            await db.runAsync(
                `INSERT INTO invoice_items (
                    invoice_id,
                    product_id,
                    product_name,
                    hsn_sac,
                    quantity,
                    unit_price_paise,
                    gst_rate_basis_points,
                    taxable_amount_paise,
                    cgst_paise,
                    sgst_paise,
                    igst_paise,
                    total_paise
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                invoiceResult.lastInsertRowId,
                item.product_id,
                item.product_name,
                item.hsn_sac ?? null,
                item.quantity,
                item.unit_price_paise,
                item.gst_rate_basis_points,
                item.calculation.taxableAmountPaise,
                item.calculation.cgstPaise,
                item.calculation.sgstPaise,
                item.calculation.igstPaise,
                item.calculation.totalAmountPaise
            );
        }
    });

    return { invoiceNumber };
}

export async function updateDraftInvoice(
    id: number,
    input: CreateInvoiceInput
): Promise<{ invoiceNumber: string }> {
    if (!Number.isInteger(id) || id <= 0) {
        throw new Error('Invalid draft invoice ID.');
    }

    const { customerId, placeOfSupply } =
        validateInvoiceInput(input);

    const db = await getDatabase();
    let invoiceNumber = '';

    await db.withTransactionAsync(async () => {
        const [existing, business, customer] = await Promise.all([
            db.getFirstAsync<{
                invoice_number: string;
                status: string;
            }>(
                'SELECT invoice_number, status FROM invoices WHERE id = ?',
                id
            ),
            db.getFirstAsync<BusinessSettingsRow>(
                'SELECT * FROM business_settings WHERE id = 1'
            ),
            db.getFirstAsync<CustomerRow>(
                'SELECT * FROM customers WHERE id = ?',
                customerId
            )
        ]);

        if (!existing || existing.status !== 'DRAFT') {
            throw new Error('Only existing draft invoices can be edited.');
        }

        if (!business) {
            throw new Error('Business settings could not be loaded.');
        }

        if (!customer) {
            throw new Error('The selected customer no longer exists.');
        }

        const supplierState = normalizeStateCode(business.state_code);

        if (!supplierState) {
            throw new Error('Business state code is required.');
        }

        const supplyType: SupplyType =
            supplierState === placeOfSupply
                ? 'INTRA_STATE'
                : 'INTER_STATE';

        if (input.supply_type !== supplyType) {
            throw new Error(
                'Supply type does not match the business and customer states.'
            );
        }

        const { totals, calculatedItems } = calculateInvoiceTotals(
            input.items,
            supplyType
        );

        const result = await db.runAsync(
            `UPDATE invoices SET
                customer_id = ?,
                customer_name = ?,
                customer_gstin = ?,
                customer_address = ?,
                customer_phone = ?,
                customer_state_code = ?,
                invoice_date = ?,
                place_of_supply_state_code = ?,
                supply_type = ?,
                taxable_amount_paise = ?,
                cgst_paise = ?,
                sgst_paise = ?,
                igst_paise = ?,
                total_paise = ?,
                price_includes_gst = 1
             WHERE id = ? AND status = 'DRAFT'`,
            customer.id,
            customer.name,
            customer.gstin,
            customer.address,
            customer.phone,
            customer.state_code,
            input.invoice_date,
            placeOfSupply,
            supplyType,
            totals.taxable,
            totals.cgst,
            totals.sgst,
            totals.igst,
            totals.total,
            id
        );

        if (result.changes !== 1) {
            throw new Error('Unable to update this draft invoice.');
        }

        await db.runAsync(
            'DELETE FROM invoice_items WHERE invoice_id = ?',
            id
        );

        for (const item of calculatedItems) {
            await db.runAsync(
                `INSERT INTO invoice_items (
                    invoice_id,
                    product_id,
                    product_name,
                    hsn_sac,
                    quantity,
                    unit_price_paise,
                    gst_rate_basis_points,
                    taxable_amount_paise,
                    cgst_paise,
                    sgst_paise,
                    igst_paise,
                    total_paise
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                id,
                item.product_id,
                item.product_name,
                item.hsn_sac ?? null,
                item.quantity,
                item.unit_price_paise,
                item.gst_rate_basis_points,
                item.calculation.taxableAmountPaise,
                item.calculation.cgstPaise,
                item.calculation.sgstPaise,
                item.calculation.igstPaise,
                item.calculation.totalAmountPaise
            );
        }

        invoiceNumber = existing.invoice_number;
    });

    return { invoiceNumber };
}

export async function getInvoices(): Promise<InvoiceSummary[]> {
    const db = await getDatabase();

    return db.getAllAsync<InvoiceSummary>(
        `SELECT
            id,
            invoice_number,
            customer_name,
            invoice_date,
            total_paise,
            status
         FROM invoices
         ORDER BY invoice_date DESC, id DESC`
    );
}

export async function getInvoiceById(
    id: number
): Promise<InvoiceRecord | null> {
    const db = await getDatabase();

    const invoice = await db.getFirstAsync<Omit<InvoiceRecord, 'items'>>(
        'SELECT * FROM invoices WHERE id = ?',
        id
    );

    if (!invoice) {
        return null;
    }

    const items = await db.getAllAsync<InvoiceItemRecord>(
        `SELECT
            ii.*,
            COALESCE(p.unit, 'PCS') AS unit
         FROM invoice_items ii
         LEFT JOIN products p ON p.id = ii.product_id
         WHERE ii.invoice_id = ?
         ORDER BY ii.id ASC`,
        id
    );

    return { ...invoice, items };
}

export async function issueInvoice(id: number): Promise<void> {
    const db = await getDatabase();

    const result = await db.runAsync(
        `UPDATE invoices
         SET status = 'ISSUED'
         WHERE id = ? AND status = 'DRAFT'`,
        id
    );

    if (result.changes === 0) {
        throw new Error('Only draft invoices can be issued.');
    }
}

export async function cancelInvoice(
    id: number,
    reason: string
): Promise<void> {
    const normalizedReason = reason.trim();

    if (!normalizedReason) {
        throw new Error('A cancellation reason is required.');
    }

    const db = await getDatabase();

    const result = await db.runAsync(
        `UPDATE invoices
         SET
            status = 'CANCELLED',
            cancelled_at = CURRENT_TIMESTAMP,
            cancellation_reason = ?
         WHERE id = ? AND status = 'ISSUED'`,
        normalizedReason,
        id
    );

    if (result.changes === 0) {
        throw new Error('Only issued invoices can be cancelled.');
    }
}