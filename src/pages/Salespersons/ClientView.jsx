import { FileDown, Pencil, Printer, Trash2 } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext';
import { printRecordPdf } from '../../utils/printHtml';
import { joinList, splitList } from '../../utils/helpers';
import { ContactLinks, ImageThumbs, VisitList } from '../../components/contact/ContactInputs';
import { Modal } from '../../components/ui';
import { formatDate } from '../../utils/helpers';

// Read-only view of one client, laid out like a spreadsheet: one row per sheet column, Field | Value.

function Row({ n, label, children }) {
    const empty = children == null || children === '' || children === false;
    return (
        <tr>
            <td className="sheet-sno">{n}</td>
            <th scope="row">{label}</th>
            <td>{empty ? <span className="muted">—</span> : children}</td>
        </tr>
    );
}

/**
 *   client   - a row of the clients sheet (with place, callDateText, sirFiles, priceFiles)
 *   onEdit   - optional; shows an Edit button
 *   onDelete - optional; shows a Delete button
 */
export default function ClientView({ client: c, onClose, onEdit, onDelete }) {
    const { company } = useCompany();
    const visits = splitList(c.visitDate).map((d, i) => `${i + 1}. ${formatDate(d) || d}`).join(', ');
    const downloadPdf = () => printRecordPdf({
        title: `Client — ${c.partyName}`,
        company,
        rows: [
            ['Client (Party)', c.partyName], ['Nick name', c.nickname], ['Client Name', c.contactPerson],
            ['Mobile', joinList(splitList(c.mobileNumber))], ['WhatsApp', joinList(splitList(c.whatsappNumber))],
            ['Email', joinList(splitList(c.email))], ['Website', joinList(splitList(c.website))],
            ['Machines Wanted', c.machineInterest], ['Machine Number', c.machineNumber], ['Visited By', c.visitedBy],
            ['Requirement', c.requirement], ['Address', c.place], ['Call Date', c.callDateText], ['Party Visits', visits], ['Notes', c.notes]
        ].map(([label, value]) => ({ label, value })),
        images: [{ label: 'By Sir Price Details', list: c.sirImages }, { label: 'Price Images', list: c.priceImages }]
    });
    return (
        <Modal
            size="lg"
            title={`Client — ${c.partyName}`}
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
                        <Row n={1} label="Client (Party)">{c.partyName}</Row>
                        <Row n={2} label="Nick name">{c.nickname}</Row>
                        <Row n={3} label="Client Name">{c.contactPerson}</Row>
                        <Row n={4} label="Mobile">{c.mobileNumber && <ContactLinks value={c.mobileNumber} />}</Row>
                        <Row n={5} label="WhatsApp">{c.whatsappNumber && <ContactLinks value={c.whatsappNumber} kind="wa" />}</Row>
                        <Row n={6} label="Email">{c.email && <ContactLinks value={c.email} kind="mail" />}</Row>
                        <Row n={7} label="Website">{c.website && <ContactLinks value={c.website} kind="web" />}</Row>
                        <Row n={8} label="Machines Wanted">{c.machineInterest}</Row>
                        <Row n={9} label="Machine Number">{c.machineNumber}</Row>
                        <Row n={10} label="Visited By">{c.visitedBy}</Row>
                        <Row n={11} label="Requirement">{c.requirement}</Row>
                        <Row n={12} label="Address">{c.place}</Row>
                        <Row n={13} label="Call Date">{c.callDateText}</Row>
                        <Row n={14} label="Party Visits">{c.visitDate && <VisitList value={c.visitDate} formatDate={formatDate} />}</Row>
                        <Row n={15} label="By Sir Price Details">{c.sirFiles && <ImageThumbs images={c.sirImages} size={80} />}</Row>
                        <Row n={16} label="Price Images">{c.priceFiles && <ImageThumbs images={c.priceImages} size={80} />}</Row>
                        <Row n={17} label="Notes">{c.notes}</Row>
                    </tbody>
                </table>
            </div>
        </Modal>
    );
}
