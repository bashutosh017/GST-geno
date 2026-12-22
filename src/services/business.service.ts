
import { getDatabase } from '../database/connection';
import {
    getGSTINStateCode,
    isValidGSTIN,
    isValidInvoicePrefix,
    normalizeStateCode
} from '../utils/gst';

export interface BusinessSettings {
    id?: number;

    business_name: string;
    owner_name?: string;
    gstin?: string;
    address?: string;
    state_code?: string;
    phone?: string;
    email?: string;

    logo_uri?: string;
    signature_uri?: string;

    bank_name?: string;
    account_holder?: string;
    account_number?: string;
    ifsc_code?: string;

    upi_id?: string;
    upi_payee_name?: string;

    invoice_prefix?: string;
    next_invoice_number?: number;
}

export async function saveBusinessSettings(
    business: BusinessSettings
) {
    const db = await getDatabase();

    if (!business.business_name.trim()) {
        throw new Error('Business name is required');
    }

    const gstin = business.gstin?.trim().toUpperCase() || '';

    if (!isValidGSTIN(gstin)) {
        throw new Error('Enter a valid 15-character GSTIN.');
    }

    const stateCode = normalizeStateCode(
        business.state_code?.trim() || getGSTINStateCode(gstin)
    );

    if (business.state_code?.trim() && !stateCode) {
        throw new Error('Enter a valid GST state code.');
    }

    if (gstin && stateCode && gstin.slice(0, 2) !== stateCode) {
        throw new Error('Business state code must match the GSTIN.');
    }

    const prefix = business.invoice_prefix?.trim() || 'INV';

    if (!isValidInvoicePrefix(prefix)) {
        throw new Error(
            'Invoice prefix: up to 11 letters, numbers, - or /. No spaces.'
        );
    }

    await db.runAsync(
        `INSERT INTO business_settings (
            id,
            business_name,
            owner_name,
            gstin,
            address,
            state_code,
            phone,
            email,
            logo_uri,
            signature_uri,
            bank_name,
            account_holder,
            account_number,
            ifsc_code,
            upi_id,
            upi_payee_name,
            invoice_prefix,
            next_invoice_number
        )
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            business_name = excluded.business_name,
            owner_name = excluded.owner_name,
            gstin = excluded.gstin,
            address = excluded.address,
            state_code = excluded.state_code,
            phone = excluded.phone,
            email = excluded.email,
            logo_uri = excluded.logo_uri,
            signature_uri = excluded.signature_uri,
            bank_name = excluded.bank_name,
            account_holder = excluded.account_holder,
            account_number = excluded.account_number,
            ifsc_code = excluded.ifsc_code,
            upi_id = excluded.upi_id,
            upi_payee_name = excluded.upi_payee_name,
            invoice_prefix = excluded.invoice_prefix`,
        business.business_name.trim(),
        business.owner_name?.trim() || null,
        gstin || null,
        business.address?.trim() || null,
        stateCode || null,
        business.phone?.trim() || null,
        business.email?.trim() || null,
        business.logo_uri || null,
        business.signature_uri || null,
        business.bank_name?.trim() || null,
        business.account_holder?.trim() || null,
        business.account_number?.trim() || null,
        business.ifsc_code?.trim().toUpperCase() || null,
        business.upi_id?.trim() || null,
        business.upi_payee_name?.trim() || null,
        prefix,
        business.next_invoice_number ?? 1
    );
}

export async function getBusinessSettings() {
    const db = await getDatabase();

    return db.getFirstAsync<BusinessSettings>(
        'SELECT * FROM business_settings WHERE id = 1'
    );
}
