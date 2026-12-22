
import { getDatabase } from '../database/connection';
import {
    getGSTINStateCode,
    isValidGSTIN,
    normalizeStateCode
} from '../utils/gst';

export interface Customer {
    id?: number;
    name: string;
    gstin?: string;
    phone?: string;
    address?: string;
    state_code?: string;
}

// VALIDATE CUSTOMER
function validateCustomer(customer: Customer): Customer {
    if (!customer.name.trim()) {
        throw new Error('Customer name is required');
    }

    const gstin = customer.gstin?.trim().toUpperCase() || '';

    if (!isValidGSTIN(gstin)) {
        throw new Error('Enter a valid 15-character GSTIN.');
    }

    const stateCode = normalizeStateCode(
        customer.state_code?.trim() || getGSTINStateCode(gstin)
    );

    if (customer.state_code?.trim() && !stateCode) {
        throw new Error('Enter a valid GST state code.');
    }

    if (gstin && stateCode && gstin.slice(0, 2) !== stateCode) {
        throw new Error('Customer state code must match the GSTIN.');
    }

    return {
        ...customer,
        gstin: gstin || undefined,
        state_code: stateCode || undefined
    };
}

// ADD CUSTOMER
export async function addCustomer(customer: Customer) {
    const db = await getDatabase();

    const validatedCustomer = validateCustomer(customer);

    const result = await db.runAsync(
        `INSERT INTO customers (
            name,
            gstin,
            phone,
            address,
            state_code
        )
        VALUES (?, ?, ?, ?, ?)`,
        validatedCustomer.name.trim(),
        validatedCustomer.gstin || null,
        validatedCustomer.phone?.trim() || null,
        validatedCustomer.address?.trim() || null,
        validatedCustomer.state_code || null
    );

    return result.lastInsertRowId;
}

// GET ALL CUSTOMERS
export async function getCustomers(): Promise<Customer[]> {
    const db = await getDatabase();

    return db.getAllAsync<Customer>(
        `SELECT *
         FROM customers
         ORDER BY name COLLATE NOCASE ASC`
    );
}

// GET CUSTOMER BY ID
export async function getCustomerById(
    id: number
): Promise<Customer | null> {
    const db = await getDatabase();

    return db.getFirstAsync<Customer>(
        `SELECT *
         FROM customers
         WHERE id = ?`,
        id
    );
}

// UPDATE CUSTOMER
export async function updateCustomer(
    id: number,
    customer: Customer
) {
    const db = await getDatabase();

    const validatedCustomer = validateCustomer(customer);

    const result = await db.runAsync(
        `UPDATE customers
         SET
            name = ?,
            gstin = ?,
            phone = ?,
            address = ?,
            state_code = ?
         WHERE id = ?`,
        validatedCustomer.name.trim(),
        validatedCustomer.gstin || null,
        validatedCustomer.phone?.trim() || null,
        validatedCustomer.address?.trim() || null,
        validatedCustomer.state_code || null,
        id
    );

    if (result.changes === 0) {
        throw new Error('Customer not found');
    }
}

// DELETE CUSTOMER
export async function deleteCustomer(id: number) {
    const db = await getDatabase();

    // Protect customers referenced by invoices.
    const usage = await db.getFirstAsync<{
        total: number;
    }>(
        `SELECT COUNT(*) AS total
         FROM invoices
         WHERE customer_id = ?`,
        id
    );

    if ((usage?.total ?? 0) > 0) {
        throw new Error(
            'This customer is linked to existing invoices and cannot be deleted.'
        );
    }

    const result = await db.runAsync(
        `DELETE FROM customers
         WHERE id = ?`,
        id
    );

    if (result.changes === 0) {
        throw new Error('Customer not found');
    }
}

// SEARCH CUSTOMERS
export async function searchCustomers(
    query: string
): Promise<Customer[]> {
    const db = await getDatabase();

    const searchTerm = `%${query.trim()}%`;

    return db.getAllAsync<Customer>(
        `SELECT *
         FROM customers
         WHERE name LIKE ?
            OR phone LIKE ?
            OR gstin LIKE ?
         ORDER BY name COLLATE NOCASE ASC`,
        searchTerm,
        searchTerm,
        searchTerm
    );
}
