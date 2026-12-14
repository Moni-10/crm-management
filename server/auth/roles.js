import crypto from 'node:crypto';
import { pool } from '../db/pool.js';
import { HttpError, nowSql } from '../lib/mapping.js';
import { cleanPermissions, MEMBER_DEFAULTS } from './permissions.js';

// Admin is not stored: it always has full access and cannot be changed, so nobody can lock themselves out.
const ADMIN_ROLE = { id: 'admin', name: 'Admin', builtIn: true, permissions: null };

export const parsePermissions = (text) => {
    try {
        return cleanPermissions(JSON.parse(text));
    } catch {
        return cleanPermissions({});
    }
};

export async function ensureMemberRole() {
    const now = nowSql();
    await pool.query('INSERT IGNORE INTO access_roles SET ?', [{
        id: 'member', name: 'Member', permissions: JSON.stringify(cleanPermissions(MEMBER_DEFAULTS)), created_at: now, updated_at: now
    }]);
}

export async function listRoles() {
    const [rows] = await pool.query("SELECT * FROM access_roles ORDER BY id <> 'member', name");
    const [counts] = await pool.query('SELECT role, COUNT(*) AS total FROM users GROUP BY role');
    const userCount = (id) => Number(counts.find((c) => c.role === id)?.total || 0);
    return [
        ADMIN_ROLE,
        ...rows.map((row) => ({ id: row.id, name: row.name, builtIn: row.id === 'member', permissions: parsePermissions(row.permissions) }))
    ].map((role) => ({ ...role, userCount: userCount(role.id) }));
}

export async function roleExists(id) {
    if (id === 'admin') return true;
    const [rows] = await pool.query('SELECT 1 FROM access_roles WHERE id = ?', [String(id || '')]);
    return rows.length > 0;
}

async function checkName(value, ownId = '') {
    const name = String(value || '').trim();
    if (!name) throw new HttpError(400, 'Role name is required');
    if (name.length > 60) throw new HttpError(400, 'The role name can be at most 60 characters');
    const taken = (await listRoles()).some((r) => r.id !== ownId && r.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new HttpError(409, 'A role with this name already exists');
    return name;
}

export async function createRole({ name, permissions }) {
    const id = `role_${crypto.randomBytes(5).toString('hex')}`; // users.role holds at most 20 characters
    const now = nowSql();
    await pool.query('INSERT INTO access_roles SET ?', [{
        id, name: await checkName(name), permissions: JSON.stringify(cleanPermissions(permissions)), created_at: now, updated_at: now
    }]);
    return id;
}

export async function updateRole(id, { name, permissions }) {
    if (id === 'admin') throw new HttpError(400, 'The Admin role always has full access and cannot be changed');
    if (!(await roleExists(id))) throw new HttpError(404, 'Role not found');
    if (!permissions || typeof permissions !== 'object') throw new HttpError(400, 'Permissions are required');
    await pool.query('UPDATE access_roles SET ? WHERE id = ?', [{
        name: await checkName(name, id), permissions: JSON.stringify(cleanPermissions(permissions)), updated_at: nowSql()
    }, id]);
}

export async function deleteRole(id) {
    const role = (await listRoles()).find((r) => r.id === id);
    if (!role) throw new HttpError(404, 'Role not found');
    if (role.builtIn) throw new HttpError(400, 'Built-in roles cannot be deleted');
    if (role.userCount > 0) {
        throw new HttpError(400, `${role.userCount} user${role.userCount === 1 ? ' has' : 's have'} this role. Give them another role first`);
    }
    await pool.query('DELETE FROM access_roles WHERE id = ?', [id]);
}
