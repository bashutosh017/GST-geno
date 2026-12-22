
export type SupplyType = 'INTRA_STATE' | 'INTER_STATE';

const STATE_NAMES: Record<string, string> = {
    '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab',
    '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi',
    '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
    '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
    '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam',
    '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha',
    '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '25': 'Daman and Diu', '26': 'Dadra and Nagar Haveli and Daman and Diu',
    '27': 'Maharashtra', '28': 'Andhra Pradesh (old)', '29': 'Karnataka',
    '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
    '34': 'Puducherry', '35': 'Andaman and Nicobar Islands',
    '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
    '97': 'Other Territory', '99': 'Centre Jurisdiction'
};

const GST_STATE_CODES = new Set(Object.keys(STATE_NAMES));

export function formatState(code: string | null | undefined): string {
    const name = code ? STATE_NAMES[code] : undefined;
    return name ? `${code} - ${name}` : code || '';
}

// Rule 46(b): at most 16 letters, numbers, hyphens or slashes.
export const MAX_INVOICE_PREFIX_LENGTH = 11;

export function isValidInvoicePrefix(prefix: string): boolean {
    return /^[A-Za-z0-9/-]+$/.test(prefix) &&
        prefix.length <= MAX_INVOICE_PREFIX_LENGTH;
}

export function formatInvoiceNumber(prefix: string, sequence: number): string {
    const invoiceNumber = `${prefix}-${String(sequence).padStart(4, '0')}`;

    if (!/^[A-Za-z0-9/-]{1,16}$/.test(invoiceNumber)) {
        throw new Error(
            'Invoice numbers allow 16 characters: letters, numbers, - and /. ' +
            'Change the invoice prefix in Business Profile.'
        );
    }

    return invoiceNumber;
}

export function normalizeStateCode(
    value: string | null | undefined
): string | null {
    const trimmed = value?.trim();

    if (!trimmed || !/^\d{1,2}$/.test(trimmed)) {
        return null;
    }

    const normalized = trimmed.padStart(2, '0');

    return GST_STATE_CODES.has(normalized) ? normalized : null;
}

export function isValidGSTIN(value: string | null | undefined): boolean {
    if (!value?.trim()) {
        return true;
    }

    const gstin = value.trim().toUpperCase();

    return (
        /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin) &&
        normalizeStateCode(gstin.slice(0, 2)) !== null
    );
}

export function getGSTINStateCode(
    value: string | null | undefined
): string | null {
    if (!value?.trim() || !isValidGSTIN(value)) {
        return null;
    }

    return normalizeStateCode(value.trim().slice(0, 2));
}

export interface GSTCalculation {
    taxableAmountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
    totalAmountPaise: number;
}

export function calculateGST(
    quantity: number,
    unitPricePaise: number,
    gstRateBasisPoints: number,
    supplyType: SupplyType
): GSTCalculation {

    if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error('Quantity must be greater than zero');
    }

    if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
        throw new Error('Invalid product price');
    }

    if (
        !Number.isInteger(gstRateBasisPoints) ||
        gstRateBasisPoints < 0 ||
        gstRateBasisPoints > 10000
    ) {
        throw new Error('Invalid GST rate');
    }

    const totalAmountPaise = Math.round(
        quantity * unitPricePaise
    );

    let taxableAmountPaise: number;
    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;

    if (supplyType === 'INTRA_STATE') {
        // CGST and SGST must match, so round one half and reuse it.
        cgstPaise = Math.round(
            totalAmountPaise * gstRateBasisPoints /
            (10000 + gstRateBasisPoints) / 2
        );
        sgstPaise = cgstPaise;
        taxableAmountPaise = totalAmountPaise - cgstPaise - sgstPaise;
    } else {
        taxableAmountPaise = Math.round(
            totalAmountPaise * 10000 / (10000 + gstRateBasisPoints)
        );
        igstPaise = totalAmountPaise - taxableAmountPaise;
    }

    const totalTaxPaise = cgstPaise + sgstPaise + igstPaise;

    return {
        taxableAmountPaise,
        cgstPaise,
        sgstPaise,
        igstPaise,
        totalTaxPaise,
        totalAmountPaise
    };
}
