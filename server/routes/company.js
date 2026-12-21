import { pool } from '../db/pool.js';
import { HttpError, nowSql } from '../lib/mapping.js';
import { logActivity } from '../lib/activity.js';

// The company's own details (letterhead, sidebar, login) are row id = 1. The other rows are our
// other companies: a quotation can be made on the letterhead of any of them.
const MAX_LOGO_CHARS = 1_500_000; // about 1 MB of image data

const DEFAULTS = {
    name: 'Mohindra Mechanical Works',
    short_name: 'MMW',
    tagline: 'Manufacturers of Export Quality :\nPAPER CONVERSION MACHINES & PRINTING MACHINES',
    address: 'UNIT-1, RZ-73, NARSINGH GARDEN, NEW DELHI-18\n(NEAR KHYALA VILLAGE)\nUNIT-II, B-143, Sector-1, DSIIDC, Bawana\nIndl. Area, New delhi-110039',
    phones: '(O) Telefax : 011-25981351\nCell No. : 9312944733\n9999778804\n9999984314',
    email: 'info@mohindraroto.com',
    website: 'www.mohindraroto.com',
    gstin: '07AFOPB9017R1ZU',
    iec: '0596068743',
    logo: null
};

// Added on start when missing; a row that already exists is never changed.
// IEC is left empty where the number we were given is not valid.
const OTHER_COMPANIES = [
    {
        id: 2,
        name: 'Mohindra Engineering Company',
        short_name: 'AMEC',
        tagline: 'Manufacturers & Importers of :\nRotogravure Printing, Flexographic Printing, Lamination Machine,\nCoating Machine, Paper Bag Making, Slitting & Rewinding',
        address: 'Plot No. 414, HSIIDC, Phase-1,\nBarhi, Distt. Sonipat (HR.), PIN-131101',
        phones: 'Cell No. : 9312944733\n9999778804\n25981351',
        gstin: '06AFOPB9017R1ZW'
    },
    {
        id: 3,
        name: "Roto 'N' Print Pack Industries",
        short_name: 'RNPPI',
        tagline: 'Manufacturers & Export Quality\nPAPER CONVERSION MACHINES & PRINTING MACHINES',
        address: 'RZ-73A, Narsingh Garden,\nNear Khyala Village,\nNew Delhi-110018',
        phones: 'Ph. : 9312944733\n9999778804\n9999984314\n011-25981351',
        gstin: '07CQCPS1320M1ZS'
    },
    {
        id: 4,
        name: 'Azad Paper Industries',
        short_name: 'API',
        tagline: 'Mfrs. & Dealers of :\nNEW / OLD PAPER CONVERSION MACHINES & PRINTING MACHINES',
        address: 'RZ-77, NARSINGH GARDEN,\nKHYALA VILLAGE,\nNEW DELHI-18',
        phones: 'Cell No. : 9999778804\n9312944733\nTelefax : 25981351',
        gstin: '07BFLPS5664F1ZZ',
        iec: 'BFLPS5664F'
    }
].map((c) => ({ iec: null, ...c, email: DEFAULTS.email, website: DEFAULTS.website, logo: null }));

const toApi = (row) => ({
    name: row.name,
    shortName: row.short_name || '',
    tagline: row.tagline || '',
    address: row.address || '',
    phones: row.phones || '',
    email: row.email || '',
    website: row.website || '',
    gstin: row.gstin || '',
    iec: row.iec || '',
    logo: row.logo || ''
});

export async function ensureCompanyRow() {
    const [rows] = await pool.query('SELECT id FROM company WHERE id = 1');
    if (rows.length === 0) await pool.query('INSERT INTO company SET ?', [{ id: 1, ...DEFAULTS, updated_at: nowSql() }]);
    for (const company of OTHER_COMPANIES) {
        await pool.query('INSERT IGNORE INTO company SET ?', [{ ...company, updated_at: nowSql() }]);
    }
}

// All our companies, for choosing the letterhead of a quotation. -> [{ id, name, shortName, ... }]
export const listCompanies = async (req, res, next) => {
    try {
        const [rows] = await pool.query('SELECT * FROM company ORDER BY id');
        res.json(rows.map((row) => ({ id: row.id, ...toApi(row) })));
    } catch (error) {
        next(error);
    }
};

async function load() {
    const [rows] = await pool.query('SELECT * FROM company WHERE id = 1');
    return toApi(rows[0] || { ...DEFAULTS });
}

// Anyone may read it (the login screen shows the name and logo); only an admin may change it.
export const readCompany = async (req, res, next) => {
    try {
        res.json(await load());
    } catch (error) {
        next(error);
    }
};

// Company Team page. null until an admin first saves a change; the page then shows its built-in list.
const MAX_TEAM_CHARS = 20_000_000;

export const readTeam = async (req, res, next) => {
    try {
        const [rows] = await pool.query('SELECT team FROM company WHERE id = 1');
        let team = null;
        try { team = rows[0]?.team ? JSON.parse(rows[0].team) : null; } catch { team = null; }
        res.json({ team });
    } catch (error) {
        next(error);
    }
};

export const updateTeam = async (req, res, next) => {
    try {
        const team = req.body?.team;
        if (!team || typeof team !== 'object' || Array.isArray(team) || !Object.values(team).every(Array.isArray)) {
            throw new HttpError(400, 'Invalid team data');
        }
        const json = JSON.stringify(team);
        if (json.length > MAX_TEAM_CHARS) throw new HttpError(400, 'The team photos are too large. Use smaller images');
        await pool.query('UPDATE company SET team = ?, updated_at = ? WHERE id = 1', [json, nowSql()]);
        logActivity('system', `Company team updated by ${req.user.name}`);
        res.json({ team });
    } catch (error) {
        next(error);
    }
};

export const updateCompany = async (req, res, next) => {
    try {
        const body = req.body || {};
        const name = String(body.name || '').trim();
        if (!name) throw new HttpError(400, 'Company name is required');

        const logo = body.logo ? String(body.logo) : null;
        if (logo) {
            if (!/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/.test(logo)) throw new HttpError(400, 'The logo must be a PNG, JPG, WebP or SVG image');
            if (logo.length > MAX_LOGO_CHARS) throw new HttpError(400, 'The logo is too large. Use an image under 1 MB');
        }

        const text = (value) => (value === undefined || value === null ? null : String(value).trim() || null);
        const row = {
            name,
            short_name: String(body.shortName || '').trim().slice(0, 20),
            tagline: text(body.tagline),
            address: text(body.address),
            phones: text(body.phones),
            email: text(body.email),
            website: text(body.website),
            gstin: text(body.gstin),
            iec: text(body.iec),
            logo,
            updated_at: nowSql()
        };
        await pool.query('UPDATE company SET ? WHERE id = 1', [row]);
        logActivity('system', `Company details updated by ${req.user.name}`);
        res.json(await load());
    } catch (error) {
        next(error);
    }
};

