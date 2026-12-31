import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { IMPORT_TABLES, warmImportedData } from './lib/imported-data.js';
import { ensureAdminUser } from './auth/users.js';
import { requireAdmin, requireAuth, requirePermission } from './auth/middleware.js';
import { ensureMemberRole } from './auth/roles.js';
import activityRoutes from './routes/activity.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import callsRoutes from './routes/calls.js';
import backupRoutes from './routes/backup.js';
import { ensureCompanyRow, listCompanies, readCompany, readTeam, updateCompany, updateTeam } from './routes/company.js';
import cardFilesRoutes from './routes/card-files.js';
import enquiryFilesRoutes from './routes/enquiry-files.js';
import cardScanRoutes from './routes/card-scan.js';
import crudRoutes from './routes/crud.js';
import ourWebsitesRoutes, { ensureOurWebsites } from './routes/our-websites.js';
import searchRoutes from './routes/search.js';
import { listShort, priceLists, quotationLibrary } from './resources/quotation-library.js';
import importDataRoutes from './routes/import-data.js';

const app = express();

// Behind nginx / Caddy / IIS the real client address comes from X-Forwarded-For (needed for the login throttle).
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// The web app is served from the same address, so other websites get no access (CORS_ORIGIN allows one).
if (process.env.CORS_ORIGIN) app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map((o) => o.trim()) }));
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow' });
    if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store');
    next();
});

app.get('/api/health', async (req, res, next) => {
    try {
        await pool.query('SELECT 1');
        res.json({ status: 'ok' });
    } catch (error) {
        next(error);
    }
});

// Public: health check and login. Everything below requireAuth needs a valid login token.
app.use('/api/auth', express.json({ limit: '50kb' }), authRoutes);
app.get('/api/company', readCompany);
app.use('/api', requireAuth);
app.use(express.json({ limit: '50mb' })); // after the login check: strangers cannot send big files
app.put('/api/company', requireAdmin, updateCompany);
app.get('/api/companies', listCompanies);
app.get('/api/company/team', readTeam);
app.put('/api/company/team', requireAdmin, updateTeam);

app.use('/api/backup', backupRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/admin', requireAdmin, adminRoutes);
app.use('/api/calls', callsRoutes); // paged search + fast Excel import; must come before the generic /calls/:id routes
app.use('/api/import-data', requirePermission('importedData', 'view'), importDataRoutes(IMPORT_TABLES.old));
app.use('/api/new-party-data', requirePermission('importedData', 'view'), importDataRoutes(IMPORT_TABLES.new));
app.use('/api/our-websites', ourWebsitesRoutes);
// Only the number, for the dashboard: the cards themselves carry their photos.
app.get('/api/cards/count', requirePermission('cards', 'view'), async (req, res, next) => {
    try {
        const [[row]] = await pool.query('SELECT COUNT(*) AS total FROM visiting_cards');
        res.json({ total: Number(row.total) });
    } catch (error) {
        next(error);
    }
});
app.use('/api/cards', cardFilesRoutes); // /cards/:id/files
app.use('/api/enquiries', enquiryFilesRoutes); // /enquiries/:id/files
app.use('/api/cards', cardScanRoutes); // POST /cards/scan; the other /cards routes are in crud
app.get('/api/quotation-library', requirePermission('quotations', 'view'), listShort(quotationLibrary)); // the other routes of both are in crud
app.get('/api/price-lists', requirePermission('quotations', 'view'), listShort(priceLists));
app.use('/api', crudRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Production: serve the built web app (npm run build) from the same server, so one process does everything.
const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
        return res.sendFile(path.join(distDir, 'index.html'));
    });
}

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
    const status = error.status || (error.code === 'ER_DUP_ENTRY' ? 409 : 500);
    if (status === 500) console.error(error);
    // Database errors carry table names and queries: those stay in the server log.
    const message = error.code === 'ER_DUP_ENTRY' ? 'A record with this value already exists'
        : error.code === 'ER_DATA_TOO_LONG' ? 'One of the values is too long'
            : error.sql !== undefined || error.sqlState ? 'Something went wrong on the server. Please try again'
                : error.message;
    res.status(status).json({ error: message });
});

try {
    await migrate();
    await ensureMemberRole();
    await ensureAdminUser();
    await ensureCompanyRow();
    await ensureOurWebsites();
    app.listen(config.port, () => {
        console.log(`API ready on http://localhost:${config.port} (database: ${config.db.database})`);
        warmImportedData();
    });
} catch (error) {
    console.error('Could not start the API. Is MySQL running and is .env correct?');
    console.error(error.message);
    process.exit(1);
}
