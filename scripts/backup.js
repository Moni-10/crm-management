// Saves the whole database (everything, with Old and New Party Data) as one packed .sql.gz file.
// Usage: npm run backup            Runs every day from the Windows task "CRM Daily Backup".
// Folders: BACKUP_DIRS in .env, separated by ";". The first one gets the backup, the others a copy of it.
// To bring a backup back: unpack it and import the .sql file into an empty database.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')); // the task may start elsewhere; .env is here
const { config } = await import('../server/config.js');

const DAYS = 30;
const KEEP_AT_LEAST = 7; // the newest ones stay, however old they are
const OURS = /^crm-\d{4}-\d{2}-\d{2}_\d{4}\.sql\.gz$/;
const DUMP = process.env.MYSQLDUMP || (process.platform === 'win32' ? 'C:\\xampp\\mysql\\bin\\mysqldump.exe' : 'mysqldump');
const folders = (process.env.BACKUP_DIRS || 'D:\\CRM-Backup').split(';').map((f) => f.trim()).filter(Boolean);

const two = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}${two(now.getMinutes())}`;
const name = `crm-${stamp}.sql.gz`;

const log = (text) => {
    console.log(text);
    try { fs.appendFileSync(path.join(folders[0], 'backup-log.txt'), `${stamp}  ${text}\r\n`); } catch { /* the folder is not there */ }
};

async function dump(file) {
    const { host, port, user, password, database } = config.db;
    const child = spawn(DUMP, ['-h', host, '-P', String(port), '-u', user, '--single-transaction', '--quick', '--routines', '--triggers', '--hex-blob', '--default-character-set=utf8mb4', database],
        { env: { ...process.env, MYSQL_PWD: password }, windowsHide: true });
    let problem = '';
    child.stderr.on('data', (d) => { problem += d; });
    const ended = once(child, 'close');
    ended.catch(() => {}); // reported below, when it is awaited
    let end = ''; // mysqldump writes "Dump completed" last; without it the file is cut off
    const watch = new Transform({ transform(chunk, _, next) { end = (end + chunk.toString('latin1')).slice(-300); next(null, chunk); } });
    const [[code]] = await Promise.all([ended, pipeline(child.stdout, watch, createGzip(), fs.createWriteStream(file))]);
    if (code !== 0 || !end.includes('Dump completed')) throw new Error(problem.trim() || `mysqldump stopped with code ${code}`);
}

// Only files made by this script are ever deleted.
function tidy(folder) {
    const oldest = Date.now() - DAYS * 86400000;
    const old = fs.readdirSync(folder).filter((f) => OURS.test(f)).sort().reverse().slice(KEEP_AT_LEAST)
        .filter((f) => fs.statSync(path.join(folder, f)).mtimeMs < oldest);
    old.forEach((f) => fs.unlinkSync(path.join(folder, f)));
}

const [first, ...others] = folders;
const target = path.join(first, name);
try {
    fs.mkdirSync(first, { recursive: true });
    await dump(`${target}.part`);
    fs.renameSync(`${target}.part`, target);
    log(`OK    ${target}  ${(fs.statSync(target).size / 1048576).toFixed(1)} MB`);
    tidy(first);
} catch (error) {
    fs.rmSync(`${target}.part`, { force: true });
    log(`FAILED  ${error.message}`);
    process.exit(1);
}
for (const folder of others) {
    const copy = path.join(folder, name);
    try {
        fs.mkdirSync(folder, { recursive: true });
        fs.copyFileSync(target, `${copy}.part`);
        if (fs.statSync(`${copy}.part`).size !== fs.statSync(target).size) throw new Error('the copy is not complete');
        fs.renameSync(`${copy}.part`, copy);
        log(`OK    copy in ${folder}`);
        tidy(folder);
    } catch (error) {
        log(`FAILED  copy in ${folder}: ${error.message}`);
        process.exitCode = 1;
    }
}
