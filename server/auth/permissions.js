// What a role can be allowed to do. Settings > Roles draws its table from SECTIONS, and the routes check the same rules.
//   view, add, delete, upload: true | false        edit: 'all' | 'own' | false ('own' = only records the user added)
const ALL_ACTIONS = ['view', 'add', 'edit', 'delete', 'upload'];

export const SECTIONS = [
    { key: 'parties', label: 'Parties & machines', actions: ALL_ACTIONS },
    { key: 'salespersons', label: 'Salespersons', actions: ALL_ACTIONS },
    { key: 'visits', label: 'Party Visit Details', actions: ALL_ACTIONS },
    { key: 'enquiries', label: 'Website Enquiry', actions: ALL_ACTIONS },
    { key: 'websites', label: 'Websites', actions: ['view', 'add', 'edit', 'delete'] },
    { key: 'cards', label: 'Visiting Cards', actions: ALL_ACTIONS },
    { key: 'calls', label: 'Calling Data', actions: ALL_ACTIONS },
    { key: 'quotations', label: 'Quotations & price lists', actions: ['view', 'add', 'edit', 'delete'] },
    { key: 'events', label: 'Follow-ups & calendar', actions: ['view', 'add', 'edit', 'delete'] },
    { key: 'importedData', label: 'New & Old Party Data', actions: ['view'], hint: 'Only admins can change it' },
    { key: 'reports', label: 'Reports', actions: ['view'], hint: 'Covers only the sections this role can see' },
    { key: 'backup', label: 'Download backup', actions: ['view'], hint: 'The file holds all data, even hidden sections' }
];

// API resource -> section. Machines are part of a party, so they follow the party rules; quotation formats
// and price lists follow the quotation rules.
const SECTION_OF = { machines: 'parties', 'quotation-library': 'quotations', 'price-lists': 'quotations' };
export const sectionOf = (resource) => SECTION_OF[resource] || resource;

const memberRecords = { view: true, add: true, edit: 'own', delete: false, upload: false };

// The built-in Member role as it is first created. After that, admins change it in Settings > Roles.
export const MEMBER_DEFAULTS = {
    parties: memberRecords,
    salespersons: { view: true },
    visits: memberRecords,
    enquiries: memberRecords,
    websites: memberRecords,
    cards: memberRecords,
    calls: memberRecords,
    quotations: memberRecords,
    events: memberRecords,
    importedData: { view: true },
    reports: { view: true },
    backup: { view: true }
};

// Keeps only known sections and actions. A section that cannot be seen allows nothing.
export function cleanPermissions(input) {
    const result = {};
    for (const { key, actions } of SECTIONS) {
        const given = input?.[key];
        const view = given?.view === true;
        result[key] = {};
        for (const action of actions) {
            if (action === 'edit') result[key].edit = view && ['own', 'all'].includes(given.edit) ? given.edit : false;
            else result[key][action] = view && given[action] === true;
        }
    }
    return result;
}

// For 'edit' pass the record: a role limited to its own records is checked against it.
export function can(user, section, action, record) {
    if (user?.role === 'admin') return true;
    const allowed = user?.permissions?.[section];
    if (!allowed?.view) return false;
    if (action === 'edit' && allowed.edit === 'own') return Boolean(record?.createdBy) && record.createdBy === user.id;
    return Boolean(allowed[action]);
}
