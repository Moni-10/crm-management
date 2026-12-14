import crypto from 'node:crypto';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { generateId, nowSql } from '../lib/mapping.js';
import { hashPassword } from './password.js';
import { parsePermissions } from './roles.js';

export const publicUser = (user) => ({
    id: user.id, name: user.name, email: user.email, role: user.role, roleName: user.roleName, permissions: user.permissions
});

// Changes whenever the password changes, so old login tokens stop working.
export const passwordVersion = (user) =>
    crypto.createHash('sha256').update(user.password_hash).digest('hex').slice(0, 16);

// Adds the role's name and permissions. Admin has no stored permissions: it may do everything.
async function withRole(user) {
    if (!user) return null;
    if (user.role === 'admin') return { ...user, roleName: 'Admin', permissions: null };
    const [[role]] = await pool.query('SELECT name, permissions FROM access_roles WHERE id = ?', [user.role]);
    return { ...user, roleName: role?.name || 'No role', permissions: parsePermissions(role?.permissions) };
}

export async function findUserByEmail(email) {
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [String(email).trim().toLowerCase()]);
    return withRole(rows[0]);
}

export async function findUserById(id) {
    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
    return withRole(rows[0]);
}

export async function updatePassword(id, newPassword) {
    await pool.query('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
        await hashPassword(newPassword),
        nowSql(),
        id
    ]);
}

// Creates the first admin from .env when there are no users yet.
export async function ensureAdminUser() {
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM users');
    if (total > 0) return;

    let { adminPassword } = config.auth;
    let generated = false;
    if (!adminPassword) {
        adminPassword = crypto.randomBytes(9).toString('base64url');
        generated = true;
    }
    const now = nowSql();
    await pool.query('INSERT INTO users SET ?', [{
        id: generateId(),
        name: config.auth.adminName,
        email: config.auth.adminEmail,
        password_hash: await hashPassword(adminPassword),
        role: 'admin',
        created_at: now,
        updated_at: now
    }]);
    console.log(`Created the first admin account: ${config.auth.adminEmail}`);
    if (generated) console.log(`ADMIN_PASSWORD was not set, so a temporary password was generated: ${adminPassword}`);
}
