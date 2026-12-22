
import { getDatabase } from '../database/connection';

export interface Product {
    id?: number;
    name: string;
    hsn_sac?: string;
    unit?: string;
    price_paise: number;
    gst_rate_basis_points: number;
}

function validateProduct(product: Product) {
    if (!product.name.trim()) {
        throw new Error('Product name is required');
    }

    if (
        !Number.isSafeInteger(product.price_paise) ||
        product.price_paise < 0
    ) {
        throw new Error('Invalid product price');
    }

    if (
        !Number.isInteger(product.gst_rate_basis_points) ||
        product.gst_rate_basis_points < 0 ||
        product.gst_rate_basis_points > 10000
    ) {
        throw new Error('Invalid GST rate');
    }
}

// ADD PRODUCT
export async function addProduct(product: Product) {
    const db = await getDatabase();

    validateProduct(product);

    const result = await db.runAsync(
        `INSERT INTO products (
            name,
            hsn_sac,
            unit,
            price_paise,
            gst_rate_basis_points
        )
        VALUES (?, ?, ?, ?, ?)`,
        product.name.trim(),
        product.hsn_sac?.trim() || null,
        product.unit?.trim() || 'PCS',
        product.price_paise,
        product.gst_rate_basis_points
    );

    return result.lastInsertRowId;
}

// GET ALL PRODUCTS
export async function getProducts(): Promise<Product[]> {
    const db = await getDatabase();

    return db.getAllAsync<Product>(
        `SELECT *
         FROM products
         ORDER BY name COLLATE NOCASE ASC`
    );
}

// GET PRODUCT BY ID
export async function getProductById(
    id: number
): Promise<Product | null> {
    const db = await getDatabase();

    return db.getFirstAsync<Product>(
        'SELECT * FROM products WHERE id = ?',
        id
    );
}

// UPDATE PRODUCT
export async function updateProduct(
    id: number,
    product: Product
) {
    const db = await getDatabase();

    validateProduct(product);

    const result = await db.runAsync(
        `UPDATE products
         SET
            name = ?,
            hsn_sac = ?,
            unit = ?,
            price_paise = ?,
            gst_rate_basis_points = ?
         WHERE id = ?`,
        product.name.trim(),
        product.hsn_sac?.trim() || null,
        product.unit?.trim() || 'PCS',
        product.price_paise,
        product.gst_rate_basis_points,
        id
    );

    if (result.changes === 0) {
        throw new Error('Product not found');
    }
}

// DELETE PRODUCT
export async function deleteProduct(id: number) {
    const db = await getDatabase();

    const usage = await db.getFirstAsync<{
        total: number;
    }>(
        `SELECT COUNT(*) AS total
         FROM invoice_items
         WHERE product_id = ?`,
        id
    );

    if ((usage?.total ?? 0) > 0) {
        throw new Error(
            'This product is used in an invoice and cannot be deleted.'
        );
    }

    const result = await db.runAsync(
        'DELETE FROM products WHERE id = ?',
        id
    );

    if (result.changes === 0) {
        throw new Error('Product not found');
    }
}

// SEARCH PRODUCTS
export async function searchProducts(
    query: string
): Promise<Product[]> {
    const db = await getDatabase();

    const searchTerm = `%${query.trim()}%`;

    return db.getAllAsync<Product>(
        `SELECT *
         FROM products
         WHERE name LIKE ?
            OR hsn_sac LIKE ?
         ORDER BY name COLLATE NOCASE ASC`,
        searchTerm,
        searchTerm
    );
}
