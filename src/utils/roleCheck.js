// Mirrors server/auth/permissions.js. The server has the final say; this only decides which pages and buttons show.
// What each role may do is set in Settings > Roles. Sections: parties (with machines), salespersons, visits,
// enquiries, websites, cards, calls, quotations, events, importedData, reports, backup.
export const isAdmin = (user) => user?.role === 'admin';

const allows = (user, section, action) => {
    if (isAdmin(user)) return true;
    const allowed = user?.permissions?.[section];
    return Boolean(allowed?.view && allowed[action]);
};

export const canView = (user, section) => allows(user, section, 'view');
export const canCreate = (user, section) => allows(user, section, 'add');
export const canDelete = (user, section) => allows(user, section, 'delete');
export const canBulkUpload = (user, section) => allows(user, section, 'upload');

// Some roles may edit only the records they added themselves.
export const canEdit = (user, section, record) => {
    if (!allows(user, section, 'edit')) return false;
    if (isAdmin(user) || user.permissions[section].edit === 'all') return true;
    return Boolean(record?.createdBy) && record.createdBy === user.id;
};
