
import * as SQLite from 'expo-sqlite';
import { DATABASE_SCHEMA } from './schema';

let database: SQLite.SQLiteDatabase | null = null;

const DATABASE_VERSION = 5;

async function runMigrations(db: SQLite.SQLiteDatabase) {
    const result = await db.getFirstAsync<{
        user_version: number;
    }>('PRAGMA user_version;');

    let currentVersion = result?.user_version ?? 0;

    // VERSION 1: Initial database schema
    if (currentVersion < 1) {
        await db.execAsync(DATABASE_SCHEMA);
        await db.execAsync('PRAGMA user_version = 1;');

        currentVersion = 1;
        console.log('Database migrated to version 1');
    }

    // VERSION 2: Business and invoice details
    if (currentVersion < 2) {
        try {
            await db.execAsync('BEGIN TRANSACTION;');

            await db.execAsync(`
                ALTER TABLE business_settings
                ADD COLUMN owner_name TEXT;

                ALTER TABLE business_settings
                ADD COLUMN email TEXT;

                ALTER TABLE business_settings
                ADD COLUMN logo_uri TEXT;

                ALTER TABLE business_settings
                ADD COLUMN signature_uri TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_business_name TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_gstin TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_address TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_phone TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_email TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_state_code TEXT;

                ALTER TABLE invoices
                ADD COLUMN customer_phone TEXT;

                ALTER TABLE invoices
                ADD COLUMN customer_state_code TEXT;

                ALTER TABLE invoices
                ADD COLUMN place_of_supply_state_code TEXT;

                ALTER TABLE invoices
                ADD COLUMN cancelled_at TEXT;

                ALTER TABLE invoices
                ADD COLUMN cancellation_reason TEXT;
            `);

            await db.execAsync('PRAGMA user_version = 2;');
            await db.execAsync('COMMIT;');

            currentVersion = 2;
            console.log('Database migrated to version 2');
        } catch (error) {
            await db.execAsync('ROLLBACK;');
            throw error;
        }
    }

    // VERSION 3: Business bank details
    if (currentVersion < 3) {
        try {
            await db.execAsync('BEGIN TRANSACTION;');

            await db.execAsync(`
                ALTER TABLE business_settings
                ADD COLUMN bank_name TEXT;

                ALTER TABLE business_settings
                ADD COLUMN account_holder TEXT;

                ALTER TABLE business_settings
                ADD COLUMN account_number TEXT;

                ALTER TABLE business_settings
                ADD COLUMN ifsc_code TEXT;
            `);

            await db.execAsync('PRAGMA user_version = 3;');
            await db.execAsync('COMMIT;');

            currentVersion = 3;
            console.log('Database migrated to version 3');
        } catch (error) {
            await db.execAsync('ROLLBACK;');
            throw error;
        }
    }

    // VERSION 4: Bank details snapshot for invoices
    if (currentVersion < 4) {
        try {
            await db.execAsync('BEGIN TRANSACTION;');

            await db.execAsync(`
                ALTER TABLE invoices
                ADD COLUMN supplier_bank_name TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_account_holder TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_account_number TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_ifsc_code TEXT;
            `);

            await db.execAsync('PRAGMA user_version = 4;');
            await db.execAsync('COMMIT;');

            currentVersion = 4;
            console.log('Database migrated to version 4');
        } catch (error) {
            await db.execAsync('ROLLBACK;');
            throw error;
        }
    }

    // VERSION 5: UPI details and invoice snapshots
    if (currentVersion < 5) {
        try {
            await db.execAsync('BEGIN TRANSACTION;');

            await db.execAsync(`
                ALTER TABLE business_settings
                ADD COLUMN upi_id TEXT;

                ALTER TABLE business_settings
                ADD COLUMN upi_payee_name TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_upi_id TEXT;

                ALTER TABLE invoices
                ADD COLUMN supplier_upi_payee_name TEXT;
            `);

            await db.execAsync('PRAGMA user_version = 5;');
            await db.execAsync('COMMIT;');

            currentVersion = 5;
            console.log('Database migrated to version 5');
        } catch (error) {
            await db.execAsync('ROLLBACK;');
            throw error;
        }
    }

    if (currentVersion !== DATABASE_VERSION) {
        throw new Error(
            `Database version mismatch. Expected ${DATABASE_VERSION}, got ${currentVersion}.`
        );
    }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
    if (database) {
        return database;
    }

    const db = await SQLite.openDatabaseAsync('fathergst.db');

    await db.execAsync('PRAGMA foreign_keys = ON;');

    await runMigrations(db);

    database = db;

    console.log('FatherGST database initialized');

    return database;
}
