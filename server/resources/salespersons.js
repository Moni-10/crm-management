import { createCrud } from '../lib/crud.js';
import { pool } from '../db/pool.js';

export const salespersonFields = [
    { key: 'fullName', col: 'full_name', required: true },
    { key: 'nickname', col: 'nickname' },
    { key: 'mobile', col: 'mobile', required: true },
    { key: 'whatsapp', col: 'whatsapp' },
    { key: 'email', col: 'email' },
    { key: 'department', col: 'department' },
    { key: 'employeeId', col: 'employee_id' },
    { key: 'photo', col: 'photo' },
    { key: 'notes', col: 'notes' },
    { key: 'sortOrder', col: 'sort_order', type: 'int' },
    { key: 'teamLead', col: 'team_lead' }, // id of the salesperson this one works under
    { key: 'hidden', col: 'hidden', type: 'int' } // 1 = no card on the Salespersons page
];

const base = createCrud({
    searchCols: ['t.full_name', 't.nickname', 't.mobile', 't.whatsapp', 't.email', 't.employee_id', 't.department'],
    table: 'salespersons',
    entity: 'salesperson',
    nameOf: (r) => r.fullName,
    fields: salespersonFields,
    orderBy: 't.sort_order IS NULL, t.sort_order, t.full_name'
});

// Employee IDs are given by the server and never change.
// Numbers the Company Team list already uses (EMP001-002 owners, 1xx technical, 2xx sales, 3xx accounts)
// are skipped, so a new salesperson never gets someone else's ID.
const TEAM_NUMBERS = new Set([1, 2, 101, 102, 103, 104, 105, ...Array.from({ length: 12 }, (_, i) => 201 + i), 301]);
const empNumber = (value) => { const m = /^EMP0*(\d+)$/i.exec(String(value || '').trim()); return m ? Number(m[1]) : null; };

async function nextEmployeeId() {
    const [rows] = await pool.query('SELECT employee_id FROM salespersons WHERE employee_id IS NOT NULL');
    const used = new Set([...TEAM_NUMBERS, ...rows.map((r) => empNumber(r.employee_id)).filter((n) => n != null)]);
    let n = Math.max(200, ...rows.map((r) => empNumber(r.employee_id)).filter((n) => n != null)) + 1;
    while (used.has(n)) n += 1;
    return `EMP${String(n).padStart(3, '0')}`;
}

export const salespersons = {
    ...base,
    async create(body, options) {
        return base.create({ ...body, employeeId: await nextEmployeeId() }, options);
    },
    async update(id, body, options) {
        const { employeeId: _ignored, ...rest } = body || {};
        const [[current] = []] = await pool.query('SELECT employee_id FROM salespersons WHERE id = ?', [id]);
        // Only a salesperson saved before IDs existed gets one now.
        const extra = current && !current.employee_id ? { employeeId: await nextEmployeeId() } : {};
        return base.update(id, { ...rest, ...extra }, options);
    },
    async bulkCreate(records, options) {
        return base.bulkCreate.call(this, records, options);
    }
};
