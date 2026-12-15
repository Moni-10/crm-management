import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const KEY_LENGTH = 64;
const BCRYPT_COST = 10;

const scrypt = (password, salt) =>
    new Promise((resolve, reject) => {
        crypto.scrypt(password, salt, KEY_LENGTH, (error, key) => (error ? reject(error) : resolve(key)));
    });

// Stored as a PHP-compatible bcrypt hash ("$2y$10$..."), the same format PHP's
// password_hash() makes, so password_verify() in PHP accepts it and hashes made in PHP work here.
export async function hashPassword(password) {
    const hash = await bcrypt.hash(String(password), BCRYPT_COST);
    return hash.replace(/^\$2[ab]\$/, '$2y$');
}

const isBcrypt = (stored) => /^\$2[abxy]\$\d\d\$/.test(String(stored));

// True when the stored hash is in the old format and should be replaced by hashPassword().
export const needsRehash = (stored) => !isBcrypt(stored);

// Accepts PHP/bcrypt hashes ($2y$, $2a$, $2b$), the older "scrypt$<salt>$<hash>" format, MD5, plain text and plain
// SHA-256 hex (written by the old add-admin scripts). The login route replaces the last two with bcrypt.
export async function verifyPassword(password, stored) {
    const value = String(stored || '');
    if (isBcrypt(value)) return bcrypt.compare(String(password), value.replace(/^\$2[xy]\$/, '$2b$'));

    if (/^[0-9a-f]{64}$/i.test(value)) {
        const actual = crypto.createHash('sha256').update(String(password)).digest();
        return crypto.timingSafeEqual(actual, Buffer.from(value, 'hex'));
    }

    // MD5 hex (phpMyAdmin's MD5() function).
    if (/^[0-9a-f]{32}$/i.test(value)) {
        const actual = crypto.createHash('md5').update(String(password)).digest();
        return crypto.timingSafeEqual(actual, Buffer.from(value, 'hex'));
    }

    const [scheme, salt, hash] = value.split('$');
    if (scheme !== 'scrypt' || !salt || !hash) {
        // A password typed into the database as plain text: accepted once, then replaced by bcrypt on login.
        if (!value || value.startsWith('$') || value.startsWith('scrypt$')) return false;
        const a = crypto.createHash('sha256').update(String(password)).digest();
        const b = crypto.createHash('sha256').update(value).digest();
        return crypto.timingSafeEqual(a, b);
    }
    const expected = Buffer.from(hash, 'base64');
    const actual = await scrypt(password, Buffer.from(salt, 'base64'));
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
