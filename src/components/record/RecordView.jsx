import { FileDown, Pencil, Printer, Trash2 } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext';
import { printRecordPdf } from '../../utils/printHtml';
import { ContactLinks } from '../contact/ContactInputs';
import { Modal } from '../ui';

// Read-only view of one record, laid out like a spreadsheet: # | Field | Value.
//   rows: [{ label, value, kind? }] - kind 'tel' | 'wa' | 'mail' | 'web' makes the value clickable;
//         value can also be a React node.

const filled = (v) => v !== null && v !== undefined && v !== '' && v !== false;

function Value({ value, kind }) {
    if (!filled(value)) return <span className="muted">—</span>;
    if (kind === 'tel') return <ContactLinks value={String(value)} />;
    if (kind) return <ContactLinks value={String(value)} kind={kind} />;
    return value;
}

export default function RecordView({ title, rows, onClose, onEdit, onDelete }) {
    const { company } = useCompany();
    const downloadPdf = () => printRecordPdf({
        title,
        company,
        rows: rows.map((r) => ({ label: r.label, value: typeof r.value === 'string' || typeof r.value === 'number' ? r.value : '' }))
    });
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
                    <button type="button" className="btn" onClick={downloadPdf} title="Print these details"><Printer /> Print</button>
                    <button type="button" className="btn" onClick={downloadPdf} title="Opens the print window: choose Save as PDF"><FileDown /> Download PDF</button>
                    <button type="button" className="btn" onClick={onClose}>Close</button>
                    {onEdit && <button type="button" className="btn btn-primary" onClick={onEdit}><Pencil /> Edit</button>}
                </>
            )}
        >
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
