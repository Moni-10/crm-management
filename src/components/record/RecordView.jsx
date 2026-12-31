import { useEffect, useState } from 'react';
import { Pencil, Printer, Trash2 } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext';
import { printRecordPdf } from '../../utils/printHtml';
import { ContactLinks, PriceFiles } from '../contact/ContactInputs';
import { Modal } from '../ui';
import DownloadMenu from '../ui/DownloadMenu';
import { useRecordDownload } from './useRecordDownload';

// Read-only view of one record, laid out like a spreadsheet: # | Field | Value.
//   rows: [{ label, value, kind? }] - kind 'tel' | 'wa' | 'mail' | 'web' makes the value clickable;
//         value can also be a React node.
//   files: the record's price pictures, { sirImages, priceImages } or a function that loads them; shown on top.

const filled = (v) => v !== null && v !== undefined && v !== '' && v !== false;

function Value({ value, kind }) {
    if (!filled(value)) return <span className="muted">—</span>;
    if (kind === 'tel') return <ContactLinks value={String(value)} />;
    if (kind) return <ContactLinks value={String(value)} kind={kind} />;
    return value;
}

export default function RecordView({ title, rows, files, onClose, onEdit, onDelete }) {
    const { company } = useCompany();
    const toLoad = typeof files === 'function';
    const [loaded, setLoaded] = useState({ files: toLoad ? null : files, error: '' });
    useEffect(() => {
        if (typeof files !== 'function') return undefined;
        let stale = false;
        files().then((found) => { if (!stale) setLoaded({ files: found || {}, error: '' }); }, (err) => { if (!stale) setLoaded({ files: {}, error: `The images could not be loaded: ${err.message}` }); });
        return () => { stale = true; };
        // Loaded once, when the window opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const details = () => ({
        title,
        company,
        rows: rows.map((r) => ({ label: r.label, value: typeof r.value === 'string' || typeof r.value === 'number' ? r.value : '' })),
        images: [{ label: 'By Sir Price Details', list: loaded.files?.sirImages }, { label: 'Price Images', list: loaded.files?.priceImages }]
    });
    const { download, busy } = useRecordDownload(details);
    return (
        <Modal
            size="lg"
            title={title}
            onClose={onClose}
            footer={(
                <>
                    {onDelete && (
                        <button type="button" className="btn danger" style={{ marginRight: 'auto', color: 'var(--danger, #c0392b)', borderColor: 'currentColor' }} onClick={onDelete}>
                            <Trash2 /> Delete
                        </button>
                    )}
                    <button type="button" className="btn" onClick={() => printRecordPdf(details())} title="Print these details"><Printer /> Print</button>
                    <DownloadMenu only={['pdf', 'png', 'jpg', 'word']} up onPick={download} busy={busy} disabled={busy || (toLoad && !loaded.files)} />
                    <button type="button" className="btn" onClick={onClose}>Close</button>
                    {onEdit && <button type="button" className="btn btn-primary" onClick={onEdit}><Pencil /> Edit</button>}
                </>
            )}
        >
            {files && <PriceFiles files={loaded.files} name={title} loading={!loaded.files} error={loaded.error} />}
            <div className="sheet-wrap client-sheet">
                <table className="sheet">
                    <thead>
                        <tr><th className="sheet-sno">#</th><th>Field</th><th>Value</th></tr>
                    </thead>
                    <tbody>
                        {rows.map((r, i) => (
                            <tr key={r.label}>
                                <td className="sheet-sno">{i + 1}</td>
                                <th scope="row">{r.label}</th>
                                <td><Value value={r.value} kind={r.kind} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Modal>
    );
}

// The record as plain text ("*Title*" then "Label: value" lines), for WhatsApp, email and copying.
export function recordText(title, rows) {
    const lines = rows.filter((r) => filled(r.value) && (typeof r.value === 'string' || typeof r.value === 'number')).map((r) => `${r.label}: ${r.value}`);
    return [`*${title}*`, ...lines].join('\n');
}
