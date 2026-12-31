import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { config } from '../config.js';

const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

// Columns added after the first release. Applied to both new and existing databases:
// [table, column, definition]
const COLUMN_UPGRADES = [
    // The full party form on Website Enquiry
    ['website_enquiries', 'company', 'VARCHAR(255) NULL'],
    ['website_enquiries', 'nickname', 'VARCHAR(150) NULL'],
    ['website_enquiries', 'whatsapp', 'TEXT NULL'],
    ['website_enquiries', 'email', 'TEXT NULL'],
    ['website_enquiries', 'website', 'TEXT NULL'],
    ['website_enquiries', 'address', 'TEXT NULL'],
    ['website_enquiries', 'state', 'VARCHAR(100) NULL'],
    ['website_enquiries', 'visited_by', 'VARCHAR(150) NULL'],
    ['website_enquiries', 'visits', 'TEXT NULL'],
    ['website_enquiries', 'notes', 'TEXT NULL'],
    ['website_enquiries', 'files_count', 'INT NULL'],
    ['salespersons', 'notes', 'TEXT NULL'],
    ['salespersons', 'whatsapp', 'VARCHAR(255) NULL'],
    // Position in the Salespersons list (lowest first; empty = after the numbered ones, by name).
    ['salespersons', 'sort_order', 'INT NULL'],
    // The salesperson this one works under (their id), e.g. Uma and Renu under Pooja.
    ['salespersons', 'team_lead', 'VARCHAR(40) NULL'],
    // 1 = no card on the Salespersons page (still a salesperson everywhere else).
    ['salespersons', 'hidden', 'TINYINT(1) NULL'],
    ['salespersons', 'photo', 'MEDIUMTEXT NULL'],
    ['parties', 'alternative_names', 'VARCHAR(255) NULL'],
    ['parties', 'country', "VARCHAR(100) NOT NULL DEFAULT 'India'"],
    ['machines', 'purchase_status', "VARCHAR(20) NOT NULL DEFAULT 'Purchased'"],
    ['quotations', 'discount', 'DECIMAL(14,2) NOT NULL DEFAULT 0'],
    ['quotations', 'validity_date', 'DATE NULL'],
    ['quotations', 'warranty', 'TEXT NULL'],
    ['quotations', 'installation_terms', 'TEXT NULL'],
    ['quotations', 'bank_details', 'TEXT NULL'],
    // Which of our companies the quotation is from (company.id). NULL = the main company (1).
    ['quotations', 'company_id', 'TINYINT NULL'],
    // Detailed format: { heading, sections: [{ title, text }], optional: [{ name, amount }] }. NULL = short format.
    ['quotations', 'details', 'MEDIUMTEXT NULL'],
    ['events', 'event_time', 'VARCHAR(5) NULL'],
    ['events', 'salesperson_id', 'VARCHAR(40) NULL'],
    ['events', 'notes', 'TEXT NULL'],
    ['calls', 'nickname', 'VARCHAR(150) NULL'],
    ['calls', 'machine_number', 'VARCHAR(100) NULL'],
    ['calls', 'address', 'TEXT NULL'],
    ['calls', 'requirement', 'TEXT NULL'],
    // The day the party came to visit (Salespersons > Add client).
    ['calls', 'visit_date', 'DATE NULL'],
    // The client's website(s), comma separated.
    ['calls', 'website', 'VARCHAR(500) NULL'],
    // Who visited the client (a salesperson or anyone else).
    ['calls', 'visited_by', 'VARCHAR(150) NULL'],
    // Photos / PDFs of the price (quotation, price list) for this client: JSON list of data URLs.
    ['calls', 'price_images', 'LONGTEXT NULL'],
    ['calls', 'sir_images', 'LONGTEXT NULL'],
    ['party_visits', 'sno', 'INT NULL'],
    // The salesperson a party visit is assigned to (their name).
    ['party_visits', 'salesperson', 'VARCHAR(150) NULL'],
    ['visiting_cards', 'details', 'TEXT NULL'],
    ['visiting_cards', 'nickname', 'VARCHAR(150) NULL'],
    // The salesperson who visited the party (their name).
    ['visiting_cards', 'salesperson', 'VARCHAR(150) NULL'],
    // How the card was added: 'photo' (uploaded) or 'form' (typed or imported). NULL = added before this existed.
    ['visiting_cards', 'source', 'VARCHAR(10) NULL'],
    // The user who added the record: a role can be limited to editing only its own. NULL = added before this existed.
    ['parties', 'created_by', 'VARCHAR(40) NULL'],
    ['machines', 'created_by', 'VARCHAR(40) NULL'],
    ['quotations', 'created_by', 'VARCHAR(40) NULL'],
    ['events', 'created_by', 'VARCHAR(40) NULL'],
    ['calls', 'created_by', 'VARCHAR(40) NULL'],
    ['website_enquiries', 'created_by', 'VARCHAR(40) NULL'],
    ['party_visits', 'created_by', 'VARCHAR(40) NULL'],
    ['salespersons', 'created_by', 'VARCHAR(40) NULL'],
    // Company Team page: { Owners: [...], Technical: [...], ... } as JSON. NULL = the built-in list.
    ['company', 'team', 'LONGTEXT NULL']
];

// Columns made longer after the first release: [table, column, length, definition]
// (calls hold several numbers / emails, comma separated).
const COLUMN_WIDENINGS = [
    ['calls', 'mobile', 255, 'VARCHAR(255) NULL'],
    ['calls', 'whatsapp', 255, 'VARCHAR(255) NULL'],
    ['calls', 'email', 500, 'VARCHAR(500) NULL'],
    ['calls', 'machine_interest', 500, 'VARCHAR(500) NULL'],
    // Was one DATE; now every day the party came: "2026-11-02, 2026-12-10".
    ['calls', 'visit_date', 500, 'VARCHAR(500) NULL'],
    ['parties', 'alternative_mobile', 255, 'VARCHAR(255) NULL'],
    ['parties', 'whatsapp_number', 255, 'VARCHAR(255) NULL'],
    ['parties', 'email', 500, 'VARCHAR(500) NULL'],
    ['party_visits', 'mobile', 255, 'VARCHAR(255) NOT NULL'],
    ['party_visits', 'whatsapp', 255, 'VARCHAR(255) NULL'],
    ['party_visits', 'email', 500, 'VARCHAR(500) NULL'],
    ['website_enquiries', 'contact_no', 255, 'VARCHAR(255) NULL'],
    ['salespersons', 'mobile', 255, 'VARCHAR(255) NOT NULL'],
    ['salespersons', 'whatsapp', 255, 'VARCHAR(255) NULL'],
    ['salespersons', 'email', 500, 'VARCHAR(500) NULL'],
    ['quotations', 'mobile', 255, 'VARCHAR(255) NULL'],
    ['company', 'email', 500, 'VARCHAR(500) NULL']
];

async function applyColumnWidenings(conn, database) {
    for (const [table, column, length, definition] of COLUMN_WIDENINGS) {
        const [rows] = await conn.query(
            'SELECT CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
            [database, table, column]
        );
        if (rows.length && Number(rows[0].len) < length) {
            await conn.query(`ALTER TABLE \`${table}\` MODIFY COLUMN \`${column}\` ${definition}`);
        }
    }
}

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
        await applyColumnWidenings(conn, database);
        await numberOldVisits(conn);
        await syncDefaultSalesTeam(conn);
    } finally {
        await conn.end();
    }
}
