import { useEffect, useMemo, useRef, useState } from 'react';
import DownloadMenu from '../../components/bulk/DownloadMenu';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CopyPlus, Eye, FileText, LayoutList, Pencil, Plus, Printer, Search, Share2, Trash2 } from 'lucide-react';
import { companyApi, partiesApi, quotationLibraryApi, quotationsApi } from '../../api';
import ExportButton from '../../components/bulk/ExportButton';
import BulkUploadModal from '../../components/bulk/BulkUploadModal';
import { quotationTotals } from '../../components/quotation/quotationSheet';
import { printTableReport } from '../../utils/printHtml';
import { csvBlob } from '../../utils/spreadsheet';
import { Badge, EmptyState, ErrorState, Loading, PageHeader, SearchSelect, useConfirm } from '../../components/ui';
import { QUOTATION_FORMATS, addFormatTexts, companyChange } from '../../config/quotationFormats';
import ImportButtons from '../../components/bulk/ImportButtons';
import WordQuotations from './WordQuotations';
import FormatLibrary, { customerOf, sampleOf } from './FormatLibrary';
import { applyLibrary, isFree, toFree } from '../../components/quotation/freeSheet';
import { rowsToText } from '../../components/quotation/richText';
import { categoryOf } from '../../config/quotationCategories';
import FormatSelect from './FormatSelect';
import { QUOTATION_COLUMNS, QUOTATION_ITEM_COLUMNS } from '../../config/columns';
import { useLoad } from '../../hooks/useLoad';
import { optional } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, showToast, todayIso } from '../../utils/helpers';
import { canBulkUpload, canCreate, canDelete, canEdit } from '../../utils/roleCheck';
import QuotationForm, { EMPTY_ITEM, QUOTATION_STATUSES } from './QuotationForm';
import QuotationPrintView from './QuotationPrintView';
import ShareMenu from './ShareMenu';

// MMW-2026-014 style numbers: continue from the highest number used this year.
function nextQuotationNumber(quotations) {
    const year = new Date().getFullYear();
    const pattern = new RegExp(`^MMW-${year}-(\\d+)$`);
    const highest = quotations.reduce((max, q) => Math.max(max, Number(pattern.exec(q.quotationNumber)?.[1] || 0)), 0);
    return `MMW-${year}-${String(highest + 1).padStart(3, '0')}`;
}

const blankQuotation = (quotations) => ({
    quotationNumber: nextQuotationNumber(quotations),
    quotationDate: todayIso(),
    validityDate: '',
    partyId: '', companyName: '', partyName: '', salespersonName: '', mobile: '', address: '',
    machineDetails: [{ ...EMPTY_ITEM }],
    gstTax: 0, discount: 0,
    paymentTerms: '', deliveryTerms: '', warranty: '', installationTerms: '', bankDetails: '', notes: '', details: null,
    status: 'Draft', totalAmount: 0
});

// The quotation that was open last, shown first when the page opens again.
const LAST_OPEN = 'lastQuotation';
const rememberOpen = (id) => { try { sessionStorage.setItem(LAST_OPEN, id); } catch { /* not kept then */ } };
const lastOpen = () => { try { return sessionStorage.getItem(LAST_OPEN); } catch { return null; } };

// Download CSV / Print / Share: one row per quotation.
const LIST_COLUMNS = [
    ['S.No', (q, i) => i + 1],
    ['Quotation No', (q) => q.quotationNumber],
    ['Date', (q) => (q.quotationDate ? formatDate(q.quotationDate) : '')],
    ['Company', (q) => q.companyName],
    ['Party Name', (q) => q.partyName],
    ['Mobile', (q) => q.mobile],
    ['Salesperson', (q) => q.salespersonName],
    ['Machines', (q) => q.machineDetails.map((m) => [m.machineName, m.quantity > 1 ? `x${m.quantity}` : ''].filter(Boolean).join(' ')).filter(Boolean).join(', ')],
    ['Amount', (q) => formatCurrency(q.totalAmount)],
    ['Status', (q) => q.status],
    ['Valid Until', (q) => (q.validityDate ? formatDate(q.validityDate) : '')]
];

// Import Excel: one row per machine; rows with the same Quotation No become one quotation.
const IMPORT_COLUMNS = [
    { key: 'quotationNumber', label: 'Quotation No', aliases: ['Quotation Number', 'Quote No', 'Quotation'], example: '' },
    { key: 'quotationDate', label: 'Date', aliases: ['Quotation Date'], example: todayIso() },
    { key: 'companyName', label: 'Company', required: true, aliases: ['Company Name', 'Party', 'Client'], example: 'Sharma Packaging' },
    { key: 'partyName', label: 'Party Name', aliases: ['Contact Person', 'Client Name', 'Name'], example: 'Rakesh Sharma' },
    { key: 'mobile', label: 'Mobile', aliases: ['Mobile Number', 'Phone', 'Contact No'], example: '9810045612' },
    { key: 'address', label: 'Address', example: '' },
    { key: 'salespersonName', label: 'Salesperson', aliases: ['Sales Person'], example: 'Aman' },
    { key: 'status', label: 'Status', example: 'Draft' },
    { key: 'machineName', label: 'Machine', aliases: ['Machine Name', 'Machines'], example: 'Rotogravure Printing Machine' },
    { key: 'machineModel', label: 'Model', aliases: ['Machine Model'], example: '' },
    { key: 'specifications', label: 'Specifications', aliases: ['Specs'], example: '' },
    { key: 'quantity', label: 'Quantity', aliases: ['Qty'], example: '1' },
    { key: 'unitPrice', label: 'Unit Price', aliases: ['Price', 'Rate'], example: '9200000' },
    { key: 'discount', label: 'Discount', example: '0' },
    { key: 'gstTax', label: 'GST %', aliases: ['GST'], example: '18' },
    { key: 'validityDate', label: 'Valid Until', aliases: ['Validity', 'Validity Date'], example: '' },
    { key: 'paymentTerms', label: 'Payment Terms', example: '' },
    { key: 'deliveryTerms', label: 'Delivery Terms', example: '' },
    { key: 'notes', label: 'Notes', aliases: ['Remarks'], example: '' }
];
const numberOf = (v) => Number(String(v ?? '').replace(/[^\d.-]/g, '')) || 0;
// 16/12/2026, 16-12-2026 or an Excel day number -> 2026-12-16.
const toIso = (value) => {
    const v = String(value ?? '').trim();
    if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(v);
    if (dmy) return `${dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    if (/^\d{5}$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 86400000).toISOString().slice(0, 10);
    return '';
};

export default function Quotations() {
    const confirm = useConfirm();
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const { data, loading, error, reload } = useLoad(async () => {
        const [quotations, parties, companies] = await Promise.all([quotationsApi.list(), optional(partiesApi.list()), companyApi.list()]);
        return { quotations, parties, companies };
    });

    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState({ status: '', partyId: '', companyId: '' });
    const [form, setForm] = useState(null); // { initial, editingId } while the form is open
    const [printing, setPrinting] = useState(null); // props of QuotationPrintView while the print screen is open
    const [showList, setShowList] = useState(false); // the page opens with a quotation's sheet; true = the table of all
    const [library, setLibrary] = useState(null); // { quotation, use } while all formats are open; use(entry) puts one on the sheet
    const [showImport, setShowImport] = useState(null); // 'excel' or 'word' while the import is open

    const quotations = data?.quotations;
    const parties = data?.parties || [];
    const companies = data?.companies || [];

    // Changes which of our companies a saved quotation is from. -> true when saved
    const changeCompany = async (quotation, companyId) => {
        try {
            await quotationsApi.update({ id: quotation.id, ...companyChange(quotation, companyId) });
            showToast(`${quotation.quotationNumber}: ${companies.find((c) => c.id === companyId)?.name}`);
            reload({ silent: true });
            return true;
        } catch (err) {
            showToast(err.message, 'error');
            return false;
        }
    };

    // Puts a ready-made format on a saved quotation ('' = the short format). Machines and prices stay.
    const changeFormat = async (quotation, id) => {
        if (quotation.details) {
            const ok = await confirm({
                title: `Change the format of ${quotation.quotationNumber}?`,
                message: `The heading, specifications and features of this quotation are ${id ? 'replaced' : 'removed'}. Machines and prices stay.`,
                confirmLabel: 'Change format'
            });
            if (!ok) return;
        }
        const format = QUOTATION_FORMATS.find((f) => f.id === id);
        const next = format ? addFormatTexts(quotation, format) : { ...quotation, details: null };
        try {
            await quotationsApi.update({ ...next, totalAmount: quotationTotals(next).grand });
            showToast(`${quotation.quotationNumber}: ${format ? format.label : 'short format'}`);
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const saveFromSheet = async (quotation) => {
        try {
            await quotationsApi.update(quotation);
            showToast('Quotation updated');
            reload({ silent: true });
            return true;
        } catch (err) {
            showToast(/already exists/.test(err.message) ? 'That quotation number is already used' : err.message, 'error');
            return false;
        }
    };

    const openLibrary = (quotation, change, setDirty) => setLibrary({
        current: quotation.quotationNumber,
        use: async (entry) => {
            const ok = !quotation.details || await confirm({ title: `Put "${entry.title}" on ${quotation.quotationNumber}?`, message: 'It replaces the text and prices on the sheet. The customer, number and date stay. Nothing is saved until you press Save.', confirmLabel: 'Use format' });
            if (!ok) return;
            change(applyLibrary(quotation, entry));
            setDirty(true);
            setLibrary(null);
        }
    });

    // A copy with the next number and today's date, opened straight away.
    const duplicate = async (quotation) => {
        const { id, createdAt, updatedAt, createdBy, ...copy } = quotation; // eslint-disable-line no-unused-vars
        try {
            const created = await quotationsApi.create({ ...copy, quotationNumber: nextQuotationNumber(quotations), quotationDate: todayIso(), validityDate: '', status: 'Draft' });
            showToast(`Copied as ${created.quotationNumber}`);
            await reload({ silent: true });
            openPrint(created);
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    const saveAsFormat = async (quotation) => {
        const free = isFree(quotation) ? quotation : toFree(quotation);
        const title = free.machineDetails[0].machineName;
        try {
            await quotationLibraryApi.create({
                title, category: categoryOf(`${title} ${rowsToText(free.details.body).slice(0, 300)}`) || 'Other', body: free.details.body, amount: free.totalAmount,
                customer: [quotation.companyName, quotation.partyName, quotation.address, quotation.mobile].filter(Boolean).join('\n'), source: `Saved from ${quotation.quotationNumber}`, position: 0
            });
            showToast(`Saved in All formats: ${title}`);
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // Opens a format itself on the sheet; Save changes the format.
    const editFormat = async (entry) => {
        if (printing && !(await leaveSheet.current())) return;
        setLibrary(null);
        setPrinting({
            data: sampleOf(entry),
            title: `Format: ${entry.title}`,
            onSave: async (changed) => {
                try {
                    const same = customerOf(entry);
                    const customer = changed.companyName === same.companyName && changed.address === same.address ? entry.customer : [changed.companyName, changed.address].filter(Boolean).join('\n');
                    await quotationLibraryApi.update({ id: entry.id, body: changed.details.body, amount: changed.totalAmount, customer });
                    showToast('Format saved');
                    return true;
                } catch (err) {
                    showToast(err.message, 'error');
                    return false;
                }
            }
        });
    };

    // Opens the print screen. What is changed there is saved, or goes back into the open form (setInForm).
    const openPrint = (quotation, { download = false, setInForm } = {}) => {
        const base = { data: quotation, autoDownload: download };
        if (!setInForm && canCreate(user, 'quotations')) Object.assign(base, { onDuplicate: duplicate, onSaveFormat: saveAsFormat });
        if (!setInForm) rememberOpen(quotation.id);
        if (setInForm) setPrinting({ ...base, onChange: setInForm, onLibrary: openLibrary });
        else if (!canEdit(user, 'quotations', quotation)) setPrinting(base);
        else {
            setPrinting({
                ...base,
                onCompanyChange: (companyId) => changeCompany(quotation, companyId),
                onSave: saveFromSheet,
                onLibrary: openLibrary
            });
        }
    };

    // "Quotations" in the menu while the list or a form is open: back to the sheet (asks when something is unsaved).
    const location = useLocation();
    const lastVisit = useRef(location.key);
    const leaveSheet = useRef(null); // asks about unsaved changes on the open sheet: may it close?
    useEffect(() => {
        if (lastVisit.current === location.key) return;
        lastVisit.current = location.key;
        if (location.search || location.state?.keepOpen) return;
        const toSheet = async () => {
            if (printing && !form) return;
            if (printing && !(await leaveSheet.current())) return;
            if (form && !(await confirm({ title: 'Leave without saving?', message: 'What you typed in the open quotation form is not saved.', confirmLabel: 'Leave', danger: true }))) return;
            setPrinting(null);
            setForm(null);
            setShowList(false);
        };
        toSheet();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location]);

    // ?new=1, ?open=<id> and ?pdf=<id> come from other pages (dashboard, search, party and salesperson pages).
    useEffect(() => {
        if (!data) return;
        const openId = searchParams.get('open') || searchParams.get('edit'); // 'edit' = older links
        const pdfId = searchParams.get('pdf');
        if (pdfId) {
            const found = data.quotations.find((q) => q.id === pdfId);
            if (found) openPrint(found, { download: true });
            setSearchParams({}, { replace: true, state: { keepOpen: true } });
        } else if (openId) {
            const found = data.quotations.find((q) => q.id === openId);
            if (found) openPrint(found);
            setSearchParams({}, { replace: true, state: { keepOpen: true } });
        } else if (searchParams.get('new') === '1') {
            if (canCreate(user, 'quotations')) setForm({ initial: blankQuotation(data.quotations), editingId: null });
            setSearchParams({}, { replace: true, state: { keepOpen: true } });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data, user, searchParams, setSearchParams]);

    // The page shows a sheet straight away: the one that was open last, or else the first of the list.
    useEffect(() => {
        if (!data?.quotations.length || form || printing || showList || location.search) return;
        openPrint(data.quotations.find((q) => q.id === lastOpen()) || data.quotations[0]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data, form, printing, showList, location.search]);

    const switchTo = async (quotation) => {
        if (quotation && quotation.id !== printing.data.id && (await leaveSheet.current())) openPrint(quotation);
    };
    const startNew = async () => {
        if (printing && !(await leaveSheet.current())) return;
        setPrinting(null);
        setForm({ initial: blankQuotation(quotations), editingId: null });
    };

    const newFromFormat = async (entry) => {
        if (printing && !(await leaveSheet.current())) return;
        setLibrary(null);
        setPrinting(null);
        // The bank details in the text show which of our companies it is from.
        const plain = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const text = plain(rowsToText(entry.body));
        const ours = companies.find((c) => text.includes(plain(c.name)));
        setForm({ initial: applyLibrary({ ...blankQuotation(quotations), companyId: ours?.id || 1 }, entry), editingId: null });
    };

    const visible = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        return (data?.quotations || []).filter((q) => {
            if (filters.status && q.status !== filters.status) return false;
            if (filters.partyId && q.partyId !== filters.partyId) return false;
            if (filters.companyId && (q.companyId || 1) !== Number(filters.companyId)) return false;
            const haystack = [q.quotationNumber, data.companies.find((c) => c.id === (q.companyId || 1))?.name, q.companyName, q.partyName, q.salespersonName, q.machineDetails.map((m) => m.machineName).join(' ')].join(' ').toLowerCase();
            return words.every((w) => haystack.includes(w));
        });
    }, [data, query, filters]);

    const save = async (quotation) => {
        try {
            if (form.editingId) await quotationsApi.update({ ...quotation, id: form.editingId });
            else rememberOpen((await quotationsApi.create(quotation)).id);
            showToast(form.editingId ? 'Quotation updated' : 'Quotation saved');
            await reload({ silent: true }); // first, so that the sheet opens with what was saved
            setForm(null);
        } catch (err) {
            showToast(/already exists/.test(err.message) ? 'That quotation number is already used' : err.message, 'error');
        }
    };

    const remove = async (quotation) => {
        const ok = await confirm({ title: `Delete ${quotation.quotationNumber}?`, message: 'This quotation is removed permanently.', confirmLabel: 'Delete quotation', danger: true });
        if (!ok) return;
        try {
            await quotationsApi.remove(quotation.id);
            showToast('Quotation deleted');
            reload({ silent: true });
        } catch (err) {
            showToast(err.message, 'error');
        }
    };

    // Download CSV, Print and Share use the quotations shown (search and filters apply).
    const headers = LIST_COLUMNS.map(([label]) => label);
    const toRows = () => visible.map((q, i) => LIST_COLUMNS.map(([, get]) => get(q, i) ?? ''));
    const csvName = `quotations-${todayIso()}.csv`;
    const printList = () => printTableReport({ title: 'Quotations', subtitle: `${visible.length.toLocaleString('en-IN')} quotations.`, headers, rows: toRows(), landscape: true });
    const shareList = async () => {
        const file = new File([csvBlob(headers, toRows())], csvName, { type: 'text/csv' });
        try {
            if (navigator.canShare?.({ files: [file] })) {
                await navigator.share({ title: 'Quotations', files: [file] });
            } else {
                await navigator.clipboard.writeText([headers, ...toRows()].map((row) => row.join('\t')).join('\n'));
                showToast(`Copied ${visible.length} quotations. Paste them in Excel, WhatsApp or email.`);
            }
        } catch (err) {
            if (err.name !== 'AbortError') showToast('Could not share. Use Download instead.', 'error');
        }
    };
    // Rows -> quotations (same Quotation No = one quotation with several machines); new numbers continue the series.
    const importQuotations = async (records) => {
        const groups = new Map();
        const used = [...(quotations || [])];
        records.forEach((r, i) => {
            const key = String(r.quotationNumber || '').trim() || `row-${i}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(r);
        });
        const list = [...groups.entries()].map(([key, rows]) => {
            const first = rows[0];
            const quotationNumber = key.startsWith('row-') ? nextQuotationNumber(used) : key;
            used.push({ quotationNumber });
            const machineDetails = rows.filter((r) => r.machineName || r.unitPrice).map((r) => {
                const quantity = numberOf(r.quantity) || 1;
                const unitPrice = numberOf(r.unitPrice);
                return { machineName: r.machineName || '', machineModel: r.machineModel || '', specifications: r.specifications || '', quantity, unitPrice, amount: quantity * unitPrice };
            });
            const party = parties.find((p) => p.companyName.trim().toLowerCase() === String(first.companyName || '').trim().toLowerCase());
            const q = {
                ...blankQuotation(used), quotationNumber,
                quotationDate: toIso(first.quotationDate) || todayIso(), validityDate: toIso(first.validityDate),
                partyId: party?.id || '', companyName: first.companyName || '', partyName: first.partyName || party?.partyName || '',
                mobile: first.mobile || party?.primaryMobile || '', address: first.address || '', salespersonName: first.salespersonName || '',
                status: QUOTATION_STATUSES.find((st) => st.toLowerCase() === String(first.status || '').trim().toLowerCase()) || 'Draft',
                gstTax: numberOf(first.gstTax), discount: numberOf(first.discount),
                paymentTerms: first.paymentTerms || '', deliveryTerms: first.deliveryTerms || '', notes: first.notes || '',
                machineDetails: machineDetails.length ? machineDetails : [{ ...EMPTY_ITEM }]
            };
            return { ...q, totalAmount: quotationTotals(q).grand };
        });
        return quotationsApi.bulkCreate(list);
    };

    // After an import the list shows what came in.
    const showImported = async () => {
        reload({ silent: true });
        if (printing && !(await leaveSheet.current())) return;
        setPrinting(null);
        setShowList(true);
    };

    // Quotations read from Word files. Our own company is known from the bank details or company name in the text.
    const importLetters = (letters) => {
        const plain = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const used = [...(quotations || [])];
        return quotationsApi.bulkCreate(letters.map((letter) => {
            const quotationNumber = nextQuotationNumber(used);
            used.push({ quotationNumber });
            const party = parties.find((p) => plain(p.companyName) === plain(letter.companyName));
            const ours = companies.find((c) => plain(letter.bankDetails).includes(plain(c.name)));
            const q = { ...blankQuotation(used), ...letter, quotationNumber, partyId: party?.id || '', companyId: ours?.id || 1 };
            return { ...q, totalAmount: quotationTotals(q).grand };
        }));
    };

    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (loading && !data) return <Loading label="Loading quotations..." />;

    const openIndex = printing ? quotations.findIndex((q) => q.id === printing.data.id) : -1;
    const hasFilters = query || filters.status || filters.partyId || filters.companyId;

    return (
        <>
            {printing && !form && !printing.title && (
                <div className="quote-nav">
                    <button type="button" className="icon-btn" onClick={() => switchTo(quotations[openIndex - 1])} disabled={openIndex <= 0} aria-label="Previous quotation" title="Previous quotation"><ChevronLeft /></button>
                    <SearchSelect className="quote-pick" value={printing.data.id} onChange={(id) => switchTo(quotations.find((q) => q.id === id))} aria-label="Choose a quotation" searchPlaceholder="Search by number, party or machine..."
                        options={quotations.map((q) => ({ value: q.id, label: `${q.quotationNumber} - ${q.companyName}`, sub: [q.machineDetails[0]?.machineName, formatCurrency(q.totalAmount)].filter(Boolean).join(' · ') }))} />
                    <button type="button" className="icon-btn" onClick={() => switchTo(quotations[openIndex + 1])} disabled={openIndex < 0 || openIndex >= quotations.length - 1} aria-label="Next quotation" title="Next quotation"><ChevronRight /></button>
                    <span className="muted">{openIndex + 1} of {quotations.length}</span>
                    <span className="quote-nav-actions">
                        {canCreate(user, 'quotations') && canBulkUpload(user, 'quotations') && <ImportButtons onPick={setShowImport} />}
                        {canCreate(user, 'quotations') && <button type="button" className="btn btn-primary" onClick={startNew}><Plus /> Add New</button>}
                    </span>
                </div>
            )}
            {printing && (
                <QuotationPrintView key={printing.data.id || printing.title || 'new'} {...printing} companies={companies} onClose={() => { setPrinting(null); if (!form) setShowList(true); }} leaveRef={leaveSheet} />
            )}

            {/* Kept mounted (hidden) while printing so the unsaved form is still there when you come back. */}
            {form && (
                <div hidden={Boolean(printing)}>
                    <QuotationForm
                        key={form.editingId || 'new'}
                        initial={form.initial}
                        parties={parties}
                        companies={companies}
                        editing={Boolean(form.editingId)}
                        onSave={save}
                        onCancel={() => setForm(null)}
                        onPrint={(current, setInForm) => openPrint(current, { setInForm })}
                        onDownload={(current, setInForm) => openPrint(current, { setInForm, download: true })}
                    />
                </div>
            )}

            {!form && !printing && (showList || !quotations.length) && (
                <div>
                    <PageHeader title="Quotations" subtitle={`${quotations.length} quotations`}>
                        <button type="button" className="btn" onClick={() => setLibrary({})}><LayoutList /> All formats</button>
                        {canCreate(user, 'quotations') && canBulkUpload(user, 'quotations') && <ImportButtons onPick={setShowImport} />}
                        {canCreate(user, 'quotations') && (
                            <button type="button" className="btn btn-primary" onClick={() => setForm({ initial: blankQuotation(quotations), editingId: null })}>
                                <Plus /> Add New
                            </button>
                        )}
                        <DownloadMenu base={csvName.replace(/\.csv$/, '')} title="Quotations" headers={headers} getRows={toRows} disabled={visible.length === 0} />
                        <ExportButton
                            filename="quotations"
                            count={visible.length}
                            getSheets={() => [
                                { name: 'Quotations', columns: QUOTATION_COLUMNS, records: visible },
                                {
                                    name: 'Items',
                                    columns: QUOTATION_ITEM_COLUMNS,
                                    records: visible.flatMap((q) => q.machineDetails.map((item) => ({ ...item, quotationNumber: q.quotationNumber })))
                                }
                            ]}
                        />
                        <button type="button" className="btn" onClick={printList} disabled={visible.length === 0}><Printer /> Print</button>
                        <button type="button" className="btn" onClick={shareList} disabled={visible.length === 0}><Share2 /> Share</button>
                    </PageHeader>

                    <div className="toolbar">
                        <div className="search-field grow">
                            <Search aria-hidden="true" />
                            <input className="input" placeholder="Search by number, company or machine" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search quotations" />
                        </div>
                        <select className="select issuer-select" value={filters.companyId} onChange={(e) => setFilters({ ...filters, companyId: e.target.value })} aria-label="Filter by our company">
                            <option value="">All our companies</option>
                            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                        <select className="select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Filter by status">
                            <option value="">All statuses</option>
                            {QUOTATION_STATUSES.map((s) => <option key={s}>{s}</option>)}
                        </select>
                        <SearchSelect className="filter-select" value={filters.partyId} onChange={(v) => setFilters({ ...filters, partyId: v })} emptyLabel="All parties" aria-label="Filter by party" searchPlaceholder="Search parties..."
                            options={parties.map((p) => ({ value: p.id, label: p.companyName, sub: p.partyName }))} />
                        {hasFilters && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setFilters({ status: '', partyId: '', companyId: '' }); }}>Clear filters</button>}
                    </div>

                    <div className="card">
                        {visible.length === 0 ? (
                            <EmptyState
                                icon={FileText}
                                title={hasFilters ? 'No quotations match' : 'No quotations yet'}
                                action={!hasFilters && canCreate(user, 'quotations') && <button type="button" className="btn btn-primary" onClick={() => setForm({ initial: blankQuotation(quotations), editingId: null })}><Plus /> Create the first quotation</button>}
                            >
                                {hasFilters ? 'Try a different search or clear the filters.' : 'Create a quotation and print it on your letterhead.'}
                            </EmptyState>
                        ) : (
                            <div className="table-wrap">
                                <table className="table stack">
                                    <thead>
                                        <tr><th>Quote</th><th>Quotation from / format</th><th>Company</th><th>Machines</th><th className="num">Amount</th><th>Status</th><th>Date</th><th className="actions"><span className="sr-only">Actions</span></th></tr>
                                    </thead>
                                    <tbody>
                                        {visible.map((q) => (
                                            <tr key={q.id} className="opens" onClick={(e) => { if (!e.target.closest('button, a, select, input, .menu, .combo-pop')) openPrint(q); }}>
                                                <td data-label="Quote"><button type="button" className="quote-open" onClick={() => openPrint(q)} title="Open the quotation">{q.quotationNumber}</button></td>
                                                <td data-label="Quotation from">
                                                    <select className="select issuer-select" value={q.companyId || 1} disabled={!canEdit(user, 'quotations', q)} onChange={(e) => changeCompany(q, Number(e.target.value))} aria-label={`Our company for ${q.quotationNumber}`}>
                                                        {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                                    </select>
                                                    <FormatSelect quotation={q} disabled={!canEdit(user, 'quotations', q)} onChange={(id) => changeFormat(q, id)} />
                                                </td>
                                                <td data-label="Company">
                                                    <div style={{ textAlign: 'left' }}>
                                                        <div className="cell-main">{q.companyName}</div>
                                                        <div className="cell-sub">{q.salespersonName || 'No salesperson'}</div>
                                                    </div>
                                                </td>
                                                <td data-label="Machines">
                                                    <div style={{ textAlign: 'left' }}>
                                                        {q.machineDetails[0]?.machineName || '-'}
                                                        {q.machineDetails.length > 1 && <span className="cell-sub"> +{q.machineDetails.length - 1} more</span>}
                                                    </div>
                                                </td>
                                                <td data-label="Amount" className="num">{formatCurrency(q.totalAmount)}</td>
                                                <td data-label="Status"><Badge>{q.status}</Badge></td>
                                                <td data-label="Date">{formatDate(q.quotationDate)}</td>
                                                <td className="actions">
                                                    <div className="row-actions">
                                                        <button type="button" className="btn btn-sm btn-primary" onClick={() => openPrint(q)} title="Print on your pre-printed quotation paper">
                                                            <Printer /> Print
                                                        </button>
                                                        <button type="button" className="icon-btn" onClick={() => openPrint(q)} title="Open the quotation" aria-label={`Open ${q.quotationNumber}`}><Eye /></button>
                                                        {canCreate(user, 'quotations') && <button type="button" className="icon-btn" onClick={() => duplicate(q)} title="Make a copy" aria-label={`Make a copy of ${q.quotationNumber}`}><CopyPlus /></button>}
                                                        <ShareMenu quotation={q} companies={companies} onDownload={() => openPrint(q, { download: true })} />
                                                        {canEdit(user, 'quotations', q) && <button type="button" className="icon-btn" onClick={() => setForm({ initial: q, editingId: q.id })} aria-label={`Edit ${q.quotationNumber}`}><Pencil /></button>}
                                                        {canDelete(user, 'quotations') && <button type="button" className="icon-btn danger" onClick={() => remove(q)} aria-label={`Delete ${q.quotationNumber}`}><Trash2 /></button>}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {library && <FormatLibrary current={library.current || ''} onUse={library.use} onNew={newFromFormat} onEdit={editFormat} onClose={() => setLibrary(null)} />}
            {showImport === 'word' && (
                <WordQuotations
                    columns={IMPORT_COLUMNS}
                    onLetters={importLetters}
                    onRows={importQuotations}
                    onDone={showImported}
                    onClose={() => setShowImport(null)}
                />
            )}
            {showImport === 'excel' && (
                <BulkUploadModal
                    title="Bulk upload quotations"
                    columns={IMPORT_COLUMNS}
                    hint="One row per machine. Rows with the same Quotation No become one quotation; an empty Quotation No gets the next number. Totals are worked out from quantity, price, discount and GST."
                    onUpload={importQuotations}
                    onDone={showImported}
                    onClose={() => setShowImport(null)}
                />
            )}
        </>
    );
}
