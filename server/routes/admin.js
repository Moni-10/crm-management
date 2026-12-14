import { Router } from 'express';
import { verifyPassword, hashPassword } from '../auth/password.js';
import { clearData, hasData, seedSampleData } from '../db/seed.js';
import { pool } from '../db/pool.js';
import { generateId, HttpError, nowSql } from '../lib/mapping.js';
import { SECTIONS } from '../auth/permissions.js';
import { createRole, deleteRole, listRoles, roleExists, updateRole } from '../auth/roles.js';
import { findUserById, publicUser } from '../auth/users.js';

// Admin-only data tools (mounted behind requireAuth + requireAdmin).
const router = Router();

router.get('/data-status', async (req, res, next) => {
    try {
        res.json({ hasData: await hasData() });
    } catch (error) {
        next(error);
    }
});

// Adds the demo data. Refuses when the database already has data so nothing is duplicated.
router.post('/sample-data', async (req, res, next) => {
    try {
        const counts = await seedSampleData();
        if (!counts) throw new HttpError(409, 'The database already has data. Clear it first to load the sample data');
        res.json({ counts });
    } catch (error) {
        next(error);
    }
});

// Deletes every CRM record (not the login accounts). Needs the admin's password as confirmation.
router.post('/clear-data', async (req, res, next) => {
    try {
        const password = String(req.body?.password || '');
        if (!password || !(await verifyPassword(password, req.user.password_hash))) {
            throw new HttpError(400, 'Your password is not correct');
        }
        await clearData();
        const now = nowSql();
        await pool.query('INSERT INTO activity SET ?', [{
            id: generateId(), type: 'system', description: `All data cleared by ${req.user.name}`, created_at: now, updated_at: now
        }]);
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

// User management endpoints

// List all users
router.get('/users', async (req, res, next) => {
    try {
        const [users] = await pool.query('SELECT id, name, email, role, created_at, updated_at FROM users ORDER BY created_at DESC');
        res.json({ users: users.map(publicUser) });
    } catch (error) {
        next(error);
    }
});

// Create a new user
router.post('/users', async (req, res, next) => {
    try {
        const { name, email, password, role } = req.body;
        const trimmedEmail = String(email).trim().toLowerCase();

        if (!name || !trimmedEmail || !password) {
            throw new HttpError(400, 'Name, email, and password are required');
        }

        if (!(await roleExists(role))) throw new HttpError(400, 'Choose a role from the list');

        // Check for duplicate email
        const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [trimmedEmail]);
        if (existing.length > 0) {
            throw new HttpError(409, 'A user with this email already exists');
        }

        const userId = generateId();
        const now = nowSql();
        const passwordHash = await hashPassword(password);

        await pool.query('INSERT INTO users SET ?', [{
            id: userId,
            name,
            email: trimmedEmail,
            password_hash: passwordHash,
            role,
            created_at: now,
            updated_at: now
        }]);

        res.status(201).json({ user: publicUser(await findUserById(userId)) });
    } catch (error) {
        next(error);
    }
});

// Update a user (name, role)
router.put('/users/:id', async (req, res, next) => {
    try {
        const { name, role } = req.body;
        const userId = req.params.id;

        if (userId === req.user.id && role !== 'admin') {
            throw new HttpError(400, 'You cannot change your own role away from admin');
        }

        if (!(await roleExists(role))) throw new HttpError(400, 'Choose a role from the list');

        const updates = {};
        if (name) updates.name = name;
        if (role) updates.role = role;
        updates.updated_at = nowSql();

        await pool.query('UPDATE users SET ? WHERE id = ?', [updates, userId]);

        const user = await findUserById(userId);
        if (!user) throw new HttpError(404, 'User not found');

        res.json({ user: publicUser(user) });
    } catch (error) {
        next(error);
    }
});

// Reset user password (by admin)
router.post('/users/:id/reset-password', async (req, res, next) => {
    try {
        const { password } = req.body;
        const userId = req.params.id;

        if (!password) {
            throw new HttpError(400, 'Password is required');
        }

        const passwordHash = await hashPassword(password);
        await pool.query('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
            passwordHash,
            nowSql(),
            userId
        ]);

        res.json({ success: true, message: 'Password reset successfully' });
    } catch (error) {
        next(error);
    }
});

// Delete a user
router.delete('/users/:id', async (req, res, next) => {
    try {
        const userId = req.params.id;

        if (userId === req.user.id) {
            throw new HttpError(400, 'You cannot delete your own account');
        }

        const result = await pool.query('DELETE FROM users WHERE id = ?', [userId]);
        if (result[0].affectedRows === 0) {
            throw new HttpError(404, 'User not found');
        }

        res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

// Roles and what each one may do. Every write answers with the new list.
const rolesHandler = (action) => async (req, res, next) => {
    try {
        const id = await action(req);
        res.json({ id, roles: await listRoles(), sections: SECTIONS });
    } catch (error) {
        next(error);
    }
};

router.get('/roles', rolesHandler(() => undefined));
router.post('/roles', rolesHandler((req) => createRole(req.body || {})));
router.put('/roles/:id', rolesHandler((req) => updateRole(req.params.id, req.body || {})));
router.delete('/roles/:id', rolesHandler((req) => deleteRole(req.params.id)));

export default router;
