import { http } from './client';

// One small client per backend resource: list / get / create / update / remove.
const createResourceApi = (name) => ({
    list: () => http.get(`/${name}`),
    get: (id) => http.get(`/${name}/${encodeURIComponent(id)}`),
    create: (data) => http.post(`/${name}`, data),
    update: (data) => http.put(`/${name}/${encodeURIComponent(data.id)}`, data),
    remove: (id) => http.delete(`/${name}/${encodeURIComponent(id)}`),
    // -> { created, failed, errors: [{ row, message }] }
    bulkCreate: (records) => http.post(`/${name}/bulk`, { records })
});

export const salespersonsApi = createResourceApi('salespersons');
export const partiesApi = createResourceApi('parties');
export const machinesApi = createResourceApi('machines');
export const quotationsApi = createResourceApi('quotations');
export const eventsApi = createResourceApi('events');
export const enquiriesApi = createResourceApi('enquiries');
export const visitsApi = createResourceApi('visits');
export const websitesApi = createResourceApi('websites');
// Visiting cards; scan() reads the details from the card photos (data URLs) -> { name, company, phones, ... }
export const ourWebsitesApi = createResourceApi('our-websites');
export const cardsApi = {
    ...createResourceApi('cards'),
    scan: (images) => http.post('/cards/scan', images)
};
// Calling Data can hold very large sheets: search/filter/paging run on the server.
export const callsApi = {
    ...createResourceApi('calls'),
    // -> { items, total, page, pageSize, cities }
    query: (params) => {
        const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
        return http.get(`/calls/query?${qs}`);
    },
    // Fast bulk insert for Excel uploads; firstRow numbers the rows in error messages. -> { created, failed, errors }
    importRows: (records, firstRow = 1) => http.post('/calls/import', { records, offset: firstRow - 1 })
};

// -> { salespersons: [], parties: [], machines: [], quotations: [], events: [] }
export const searchApi = {
    search: (query, limit = 5) => http.get(`/search?q=${encodeURIComponent(query)}&limit=${limit}`)
};

export const healthApi = {
    check: () => http.get('/health', { auth: false })
};

// -> [{ id, type, description, createdAt }], newest first
export const activityApi = {
    recent: (limit = 10) => http.get(`/activity?limit=${limit}`)
};

export const authApi = {
    login: (email, password) => http.post('/auth/login', { email, password }, { auth: false }),
    me: () => http.get('/auth/me'),
    updateProfile: (name) => http.put('/auth/profile', { name }),
    changeEmail: (email, currentPassword) => http.post('/auth/change-email', { email, currentPassword }),
    changePassword: (currentPassword, newPassword) => http.post('/auth/change-password', { currentPassword, newPassword })
};

// The company's own details. Reading is public; updating needs an admin.
export const companyApi = {
    get: () => http.get('/company', { auth: false }),
    update: (details) => http.put('/company', details),
    // All our companies (quotation letterheads) -> [{ id, name, shortName, ... }]
    list: () => http.get('/companies'),
    // Company Team page -> { team: { Owners: [...], Technical: [...], ... } | null }
    getTeam: () => http.get('/company/team'),
    saveTeam: (team) => http.put('/company/team', { team })
};

// Admin-only data tools
export const adminApi = {
    dataStatus: () => http.get('/admin/data-status'),
    loadSampleData: () => http.post('/admin/sample-data', {}),
    clearData: (password) => http.post('/admin/clear-data', { password }),
    // User management
    listUsers: () => http.get('/admin/users'),
    createUser: (data) => http.post('/admin/users', data),
    updateUser: (id, data) => http.put(`/admin/users/${encodeURIComponent(id)}`, data),
    resetUserPassword: (id, password) => http.post(`/admin/users/${encodeURIComponent(id)}/reset-password`, { password }),
    deleteUser: (id) => http.delete(`/admin/users/${encodeURIComponent(id)}`),
    // Roles: each call answers { id, roles, sections }
    listRoles: () => http.get('/admin/roles'),
    createRole: (data) => http.post('/admin/roles', data),
    updateRole: (id, data) => http.put(`/admin/roles/${encodeURIComponent(id)}`, data),
    deleteRole: (id) => http.delete(`/admin/roles/${encodeURIComponent(id)}`)
};

export const backupApi = {
    export: () => http.get('/backup'),
    import: (data) => http.post('/backup/import', data)
};

export const importedDataApi = {
    query: (params) => {
        const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
        return http.get(`/import-data?${qs}`);
    },
    // Unique values of one column for the Excel-style filter. -> { values: [{ value, count }], truncated }
    distinct: (params) => {
        const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
        return http.get(`/import-data/distinct?${qs}`);
    },
    // options: { offset } for part of a big sheet, { append: true } to add rows to an existing sheet
    import: (sheetName, rows, options = {}) => http.post('/import-data/import', { sheetName, rows, ...options }),
    deleteSheet: (sheetName) => http.delete(`/import-data/sheet/${encodeURIComponent(sheetName)}`),
    // Change one column in many rows: { column, mode: 'set'|'replace', find, value, ids? | q/sheetName/filters, dryRun }
    bulkUpdate: (body) => http.post('/import-data/bulk-update', body)
};
