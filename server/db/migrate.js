import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { config } from '../config.js';

const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

// Columns added after the first release. Applied to both new and existing databases:
// [table, column, definition]
const COLUMN_UPGRADES = [
    ['salespersons', 'notes', 'TEXT NULL'],
    ['salespersons', 'whatsapp', 'VARCHAR(20) NULL'],
    ['salespersons', 'photo', 'MEDIUMTEXT NULL'],
    ['parties', 'alternative_names', 'VARCHAR(255) NULL'],
    ['parties', 'country', "VARCHAR(100) NOT NULL DEFAULT 'India'"],
    ['machines', 'purchase_status', "VARCHAR(20) NOT NULL DEFAULT 'Purchased'"],
    ['quotations', 'discount', 'DECIMAL(14,2) NOT NULL DEFAULT 0'],
    ['quotations', 'validity_date', 'DATE NULL'],
    ['quotations', 'warranty', 'TEXT NULL'],
    ['quotations', 'installation_terms', 'TEXT NULL'],
    ['quotations', 'bank_details', 'TEXT NULL'],
    ['events', 'event_time', 'VARCHAR(5) NULL'],
    ['events', 'salesperson_id', 'VARCHAR(40) NULL'],
    ['events', 'notes', 'TEXT NULL'],
    ['calls', 'nickname', 'VARCHAR(150) NULL'],
    ['calls', 'machine_number', 'VARCHAR(100) NULL'],
    ['calls', 'address', 'TEXT NULL'],
    ['calls', 'requirement', 'TEXT NULL'],
    ['party_visits', 'sno', 'INT NULL'],
    ['visiting_cards', 'details', 'TEXT NULL'],
    // The user who added the record: a role can be limited to editing only its own. NULL = added before this existed.
    ['parties', 'created_by', 'VARCHAR(40) NULL'],
    ['machines', 'created_by', 'VARCHAR(40) NULL'],
    ['quotations', 'created_by', 'VARCHAR(40) NULL'],
    ['events', 'created_by', 'VARCHAR(40) NULL'],
    ['calls', 'created_by', 'VARCHAR(40) NULL'],
    ['website_enquiries', 'created_by', 'VARCHAR(40) NULL'],
    ['party_visits', 'created_by', 'VARCHAR(40) NULL'],
    ['salespersons', 'created_by', 'VARCHAR(40) NULL']
];

async function applyColumnUpgrades(conn, database) {
    for (const [table, column, definition] of COLUMN_UPGRADES) {
        const [rows] = await conn.query(
            'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
            [database, table, column]
        );
        if (rows.length === 0) {
            await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        }
    }
}

// Visits saved before serial numbers existed get the next free ones, oldest entry first.
async function numberOldVisits(conn) {
    await conn.query(
        `UPDATE party_visits v
         JOIN (
             SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) + (SELECT COALESCE(MAX(sno), 0) FROM party_visits) AS n
             FROM party_visits WHERE sno IS NULL
         ) AS numbered ON numbered.id = v.id
         SET v.sno = numbered.n`
    );
}

// Keep the default salesperson records aligned with the Sales Department team.
// Existing IDs are preserved so parties already assigned to the sample records stay assigned.
async function syncDefaultSalesTeam(conn) {
    const renames = [
        ['Rahul Sharma', 'Jaspal', 'Jaspal', 'jaspal@mmw.in'],
        ['Amit Verma', 'Pooja', 'Pooja', 'pooja@mmw.in'],
        ['Priya Singh', 'Aman', 'Aman', 'aman@mmw.in'],
        ['Karan Malhotra', 'Neha Khan', 'Neha', 'neha.khan@mmw.in'],
        ['Sunita Rao', 'Neha Mishra', 'Neha', 'neha.mishra@mmw.in'],
        ['Vikram Chauhan', 'Muskan', 'Muskan', 'muskan@mmw.in']
    ];
    for (const [oldName, fullName, nickname, email] of renames) {
        await conn.query(
            'UPDATE salespersons SET full_name = ?, nickname = ?, email = ?, department = ?, updated_at = NOW() WHERE full_name = ?',
            [fullName, nickname, email, 'Sales', oldName]
        );
    }
    // Salespersons are no longer added here on every start: that brought back people an admin had removed.
    // The team is managed from the Salespersons page.
}

// Creates the database and all tables if they do not exist yet, then upgrades older databases.
export async function migrate() {
    const { database, ...serverConfig } = config.db;
    const conn = await mysql.createConnection({ ...serverConfig, multipleStatements: true });
    try {
        await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
        await conn.query(`USE \`${database}\``);
        await conn.query(schema);
        await applyColumnUpgrades(conn, database);
        await numberOldVisits(conn);
        await syncDefaultSalesTeam(conn);
    } finally {
        await conn.end();
    }
}
