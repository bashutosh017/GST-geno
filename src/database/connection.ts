import * as SQLite from 'expo-sqlite';
import { DATABASE_SCHEMA } from './schema';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

const DATABASE_VERSION = 6;

// Columns added after version 1. Adding only the missing ones also repairs
// databases that were half migrated by concurrent startup calls.
const ADDED_COLUMNS: Record<string, string[]> = {
    business_settings: [
        'owner_name TEXT', 'email TEXT', 'logo_uri TEXT', 'signature_uri TEXT',
        'bank_name TEXT', 'account_holder TEXT', 'account_number TEXT',
        'ifsc_code TEXT', 'upi_id TEXT', 'upi_payee_name TEXT'
    ],
    invoices: [
        'supplier_business_name TEXT', 'supplier_gstin TEXT',
        'supplier_address TEXT', 'supplier_phone TEXT', 'supplier_email TEXT',
        'supplier_state_code TEXT', 'customer_phone TEXT',
        'customer_state_code TEXT', 'place_of_supply_state_code TEXT',
        'cancelled_at TEXT', 'cancellation_reason TEXT',
        'supplier_bank_name TEXT', 'supplier_account_holder TEXT',
        'supplier_account_number TEXT', 'supplier_ifsc_code TEXT',
        'supplier_upi_id TEXT', 'supplier_upi_payee_name TEXT',
        'price_includes_gst INTEGER NOT NULL DEFAULT 0'
    ],
    invoice_items: ['unit TEXT']
};

async function addMissingColumns(db: SQLite.SQLiteDatabase) {
    for (const [table, columns] of Object.entries(ADDED_COLUMNS)) {
        const info = await db.getAllAsync<{ name: string }>(
            `PRAGMA table_info(${table})`
        );
        const existing = new Set(info.map(column => column.name));

        for (const column of columns) {
            if (!existing.has(column.split(' ')[0])) {
                await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column};`);
            }
        }
    }
}

// Runs once, inside the version 6 transaction.
const VERSION_6_DATA = `
    -- Invoices whose line totals equal quantity x price used inclusive pricing.
    UPDATE invoices SET price_includes_gst = 1
    WHERE NOT EXISTS (
        SELECT 1 FROM invoice_items AS item
        WHERE item.invoice_id = invoices.id
          AND item.total_paise <>
              CAST(ROUND(item.quantity * item.unit_price_paise) AS INTEGER)
    );

    -- Catalogue prices were saved without GST. They now include it.
    UPDATE products SET price_paise = CAST(ROUND(
        price_paise * (10000 + gst_rate_basis_points) / 10000.0
    ) AS INTEGER);

    -- Payee names cut to the first letter of the business name.
    UPDATE business_settings SET upi_payee_name = business_name
    WHERE length(upi_payee_name) = 1 AND length(business_name) > 1
      AND upi_payee_name = substr(business_name, 1, 1);

    UPDATE invoices SET supplier_upi_payee_name = supplier_business_name
    WHERE length(supplier_upi_payee_name) = 1
      AND length(supplier_business_name) > 1
      AND supplier_upi_payee_name = substr(supplier_business_name, 1, 1);
`;

async function runMigrations(db: SQLite.SQLiteDatabase) {
    const result = await db.getFirstAsync<{
        user_version: number;
    }>('PRAGMA user_version;');

    const currentVersion = result?.user_version ?? 0;

    if (currentVersion > DATABASE_VERSION) {
        throw new Error(
            `Database version ${currentVersion} is newer than this app supports.`
        );
    }

    if (currentVersion === DATABASE_VERSION) {
        return;
    }

    await db.execAsync(DATABASE_SCHEMA);

    try {
        await db.execAsync('BEGIN TRANSACTION;');
        await addMissingColumns(db);
        await db.execAsync(VERSION_6_DATA);
        await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION};`);
        await db.execAsync('COMMIT;');
    } catch (error) {
        await db.execAsync('ROLLBACK;');
        throw error;
    }
}

async function openAndMigrate(): Promise<SQLite.SQLiteDatabase> {
    const db = await SQLite.openDatabaseAsync('fathergst.db');

    await db.execAsync('PRAGMA foreign_keys = ON;');
    await runMigrations(db);

    return db;
}

// Callers share one promise, so migrations run only once.
export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
    databasePromise ??= openAndMigrate().catch(error => {
        databasePromise = null;
        throw error;
    });

    return databasePromise;
}
