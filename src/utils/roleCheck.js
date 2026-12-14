// Mirrors the server rules (server/routes/crud.js). The server has the final say; this only decides which buttons show.
export const isAdmin = (user) => user?.role === 'admin';
export const isMember = (user) => user?.role === 'member';
// Parties, machines, quotations, events and calls: everyone adds, members edit only what they added.
export const canCreate = (user) => isAdmin(user) || isMember(user);
export const canEdit = (user, record) => isAdmin(user) || (isMember(user) && Boolean(user.id) && record?.createdBy === user.id);
// Admin only.
export const canDelete = (user) => isAdmin(user);
export const canBulkUpload = (user) => isAdmin(user);
export const canManageSalespersons = (user) => isAdmin(user);
