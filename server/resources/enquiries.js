import { createCrud } from '../lib/crud.js';

// Field keys match the Website Enquiry page (src/pages/WebsiteEnquiries).
// Date is free text: besides dates the team writes things like "website 11-12" in it.
export const enquiryFields = [
    { key: 'sno', col: 'sno', type: 'int' },
    { key: 'response', col: 'response' },
    { key: 'date', col: 'enquiry_date' },
    { key: 'name', col: 'name' },
    { key: 'machine', col: 'machine' },
    { key: 'location', col: 'location' },
    { key: 'contactNo', col: 'contact_no' },
    { key: 'salesperson', col: 'salesperson' },
    { key: 'noted', col: 'noted' },
    { key: 'company', col: 'company' },
    { key: 'nickname', col: 'nickname' },
    { key: 'whatsapp', col: 'whatsapp' },
    { key: 'email', col: 'email' },
    { key: 'website', col: 'website' },
    { key: 'address', col: 'address' },
    { key: 'state', col: 'state' },
    { key: 'visitedBy', col: 'visited_by' },
    { key: 'visits', col: 'visits' },
    { key: 'notes', col: 'notes' },
    { key: 'filesCount', col: 'files_count', type: 'int' }
];

// Real Excel date cells arrive as 2026-12-13; the team writes dates as 13-12-2026.
const toSheetDate = (value) => String(value ?? '').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3-$2-$1');

export const enquiries = createCrud({
    table: 'website_enquiries',
    entity: 'website enquiry',
    nameOf: (r) => r.name || r.company || r.contactNo || r.machine || `No. ${r.sno}`,
    fields: enquiryFields,
    orderBy: 't.sno, t.created_at',
    searchCols: ['t.name', 't.company', 't.email', 't.contact_no', 't.machine', 't.location', 't.salesperson'],
    // The serial number is given once and never changes, so it keeps matching the Excel sheet.
    afterSave: (conn, id) => conn.query(
        `UPDATE website_enquiries SET sno = (SELECT n FROM (SELECT COALESCE(MAX(sno), 0) + 1 AS n FROM website_enquiries) AS last)
         WHERE id = ? AND sno IS NULL`,
        [id]
    ),
    prepareImport: async (records) => records.map((record) => ({
        record: { ...record, date: toSheetDate(record.date), noted: toSheetDate(record.noted) }
    }))
});
