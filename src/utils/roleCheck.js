export const isAdmin = (user) => user?.role === 'admin';
export const isMember = (user) => user?.role === 'member';
export const canEdit = (user) => isAdmin(user);
export const canDelete = (user) => isAdmin(user);
export const canCreate = (user) => isAdmin(user);
