// Sets a user's password (stored as a PHP-compatible bcrypt hash). Creates an admin if the email is new.
// Usage: npm run set-password -- <email> <password> [name]
import { generateId } from '../server/lib/mapping.js';
import { hashPassword } from '../server/auth/password.js';
import { pool } from '../server/db/pool.js';

const [email, password, name] = process.argv.slice(2);
if (!email || !password) {
    console.log('Usage: npm run set-password -- <email> <password> [name]');
    process.exit(1);
}

const address = email.trim().toLowerCase();
const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
const hash = await hashPassword(password);

try {
    const [result] = await pool.query('UPDATE users SET password_hash = ?, updated_at = ? WHERE LOWER(email) = ?', [hash, now, address]);
    if (result.affectedRows) {
        console.log(`Password updated for ${address}`);
    } else {
        await pool.query('INSERT INTO users SET ?', [{
            id: generateId(),
            name: name || 'Admin',
            email: address,
            password_hash: hash,
            role: 'admin',
            created_at: now,
            updated_at: now
        }]);
        console.log(`Created admin ${address}`);
    }
} catch (error) {
    console.error('Failed:', error.message);
    process.exitCode = 1;
} finally {
    await pool.end();
}
