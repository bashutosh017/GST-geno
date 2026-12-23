// A unit is a label such as BAG, KG or PCS, never a count. Leading numbers
// (for example "80" or "100 pcs" typed as a unit) would print next to the
// quantity and read as a second quantity.
export function cleanUnit(value: string | null | undefined): string {
    const unit = String(value ?? '').replace(/^[\d.,\s]+/, '').trim().toUpperCase();
    return unit || 'PCS';
}
