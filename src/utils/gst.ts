
export type SupplyType = 'INTRA_STATE' | 'INTER_STATE';

const GST_STATE_CODES = new Set([
    ...Array.from({ length: 38 }, (_, index) =>
        String(index + 1).padStart(2, '0')
    ),
    '97',
    '99'
]);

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

    const taxableAmountPaise = Math.round(
        totalAmountPaise * 10000 / (10000 + gstRateBasisPoints)
    );
    const totalTaxPaise = totalAmountPaise - taxableAmountPaise;

    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;

    if (supplyType === 'INTRA_STATE') {
        cgstPaise = Math.floor(totalTaxPaise / 2);
        sgstPaise = totalTaxPaise - cgstPaise;
    } else {
        igstPaise = totalTaxPaise;
    }

    return {
        taxableAmountPaise,
        cgstPaise,
        sgstPaise,
        igstPaise,
        totalTaxPaise,
        totalAmountPaise
    };
}
