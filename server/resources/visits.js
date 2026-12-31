import { createCrud } from '../lib/crud.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Dates in uploaded sheets: 2026-12-14, 14-12-2026, 14/12/26, 14 Dec 2026 -> 2026-12-14. Null when not a real date.
export function parseSheetDate(value) {
    const text = String(value ?? '').trim();
    // Some Excel date cells arrive as their serial number: days since 30-12-1899.
    if (/^\d{5}(\.\d+)?$/.test(text)) return new Date(Date.UTC(1899, 11, 30 + Math.floor(Number(text)))).toISOString().slice(0, 10);
    let year, month, day;
    let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
    if (match) {
        [, year, month, day] = match;
    } else {
        match = /^(\d{1,2})[-/.\s]+(\d{1,2}|[a-z]{3,9})[-/.,\s]+(\d{4}|\d{2})$/i.exec(text);
        if (!match) return null;
        [, day, month, year] = match;
        if (!/^\d/.test(month)) month = MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1;
        if (year.length === 2) year = `20${year}`;
    }
    const date = new Date(Date.UTC(+year, +month - 1, +day));
    if (date.getUTCFullYear() !== +year || date.getUTCMonth() !== +month - 1 || date.getUTCDate() !== +day) return null;
    return date.toISOString().slice(0, 10);
}

// 2:05 pm, 14:05, 14:05:00 -> 14:05. Null when not a real time.
export function parseSheetTime(value) {
    // Some Excel time cells arrive as a fraction of a day: 0.5 is 12:00. (2.05 pm and 14.05 are times, 0.5868 is not.)
    if (/^0?\.\d+$/.test(String(value ?? '').trim())) {
        const total = Math.round(Number(value) * 1440) % 1440;
        return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    }
    const match = /^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?m?\.?$/i.exec(String(value ?? '').trim());
    if (!match || (match[2] === undefined && !match[3])) return null;
    let hours = Number(match[1]);
    const minutes = Number(match[2] || 0);
    if (match[3]) {
        if (hours < 1 || hours > 12) return null;
        hours = (hours % 12) + (match[3].toLowerCase() === 'p' ? 12 : 0);
    }
    if (hours > 23 || minutes > 59) return null;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

// Field keys match the Party Visit Details page (src/pages/PartyVisits).
export const visits = createCrud({
    table: 'party_visits',
    entity: 'party visit',
    nameOf: (r) => r.name,
    fields: [
        { key: 'sno', col: 'sno', type: 'int' },
        { key: 'name', col: 'name', required: true },
        { key: 'salesperson', col: 'salesperson' }, // the salesperson this visit is assigned to (name)
        { key: 'date', col: 'visit_date', type: 'date', required: true },
        { key: 'time', col: 'visit_time' },
        { key: 'mobile', col: 'mobile', required: true },
        { key: 'whatsapp', col: 'whatsapp' },
        { key: 'email', col: 'email' },
        { key: 'location', col: 'location' },
        { key: 'photo', col: 'photo' } // small JPEG as a data URL
    ],
    orderBy: 't.created_at DESC, t.visit_date DESC, t.visit_time DESC, t.sno DESC',
    searchCols: ['t.name', 't.salesperson', 't.mobile', 't.whatsapp', 't.email', 't.location'],
    // The serial number is given once and never changes.
    afterSave: (conn, id) => conn.query(
        `UPDATE party_visits SET sno = (SELECT n FROM (SELECT COALESCE(MAX(sno), 0) + 1 AS n FROM party_visits) AS last)
         WHERE id = ? AND sno IS NULL`,
        [id]
    ),
    prepareImport: async (records) => records.map((record) => {
        const date = parseSheetDate(record.date);
        if (!date) return { error: record.date ? `"${record.date}" is not a valid date. Write it as 14-12-2026` : 'Date is required' };
        const time = record.time ? parseSheetTime(record.time) : '';
        if (time === null) return { error: `"${record.time}" is not a valid time. Write it as 2:05 pm` };
        return { record: { ...record, date, time } };
    })
});
