import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Upload, X } from 'lucide-react';
import { cardsApi } from '../../api';
import { downloadFile, openFile, readDataUrl } from '../../utils/cardFiles';
import { showToast } from '../../utils/helpers';

// Files kept with a visiting card. Keep the types and size in sync with server/routes/card-files.js.
export const FILE_KINDS = [
    { kind: 'price', label: 'Price Excel', button: 'Upload Price Excel', types: ['xlsx', 'xls', 'csv', 'pdf', 'jpg', 'jpeg', 'png', 'webp'], hint: 'Excel, CSV, PDF, JPG, PNG or WebP, up to 10 MB each', icon: FileSpreadsheet },
    { kind: 'quotation', label: 'Quotation', button: 'Upload Quotation', types: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png', 'webp'], hint: 'PDF, JPG, PNG, WebP, Word or Excel, up to 10 MB each', icon: FileText }
];
const MAX_BYTES = 10 * 1024 * 1024;
const extOf = (name) => name.split('.').pop().toLowerCase();

const show = async (cardId, file) => {
    try {
        const { data } = await cardsApi.getFile(cardId, file.id);
        if (/^data:(application\/pdf|image\/)/.test(data)) openFile(data);
        else downloadFile(data, file.name);
    } catch (err) {
        showToast(err.message, 'error');
    }
};

// Saved files as buttons: PDFs and photos open, Excel and Word download.
export function SavedFiles({ cardId, files }) {
    if (!files?.length) return null;
    return (
        <div className="card-files">
            {files.map((f) => {
                const Icon = FILE_KINDS.find((k) => k.kind === f.kind)?.icon || Download;
                return <button key={f.id} type="button" className="card-file" onClick={() => show(cardId, f)} title={f.name}><Icon /><span>{f.name}</span></button>;
            })}
        </div>
    );
}

/**
 * Upload buttons for price lists and quotations. Nothing is sent until the form is saved (saveFiles).
 *   added   - [{ kind, file }] chosen now;  onAdded(newList)
 *   saved   - files already stored;         onRemoveSaved(file)
 */
export function FilesInput({ added, onAdded, saved = [], onRemoveSaved, disabled }) {
    const inputs = useRef({});
    const [over, setOver] = useState(''); // kind of the box files are being dragged over
    const add = ({ kind, types }, files) => {
        const good = files.filter((f) => types.includes(extOf(f.name)) && f.size > 0 && f.size <= MAX_BYTES);
        const bad = files.filter((f) => !good.includes(f));
        if (bad.length) showToast(`Not added (wrong type, empty or over 10 MB): ${bad.map((f) => f.name).join(', ')}`, 'error');
        if (good.length) onAdded([...added, ...good.map((file) => ({ kind, file }))]);
    };
    const pick = (k) => (event) => {
        const files = [...event.target.files];
        event.target.value = '';
        add(k, files);
    };
    const drop = (k) => (event) => {
        event.preventDefault();
        setOver('');
        if (!disabled) add(k, [...event.dataTransfer.files]);
    };
    return FILE_KINDS.map((k) => {
        const Icon = k.icon;
        const count = saved.filter((f) => f.kind === k.kind).length + added.filter((a) => a.kind === k.kind).length;
        return (
            <div className="field" key={k.kind}>
                <label htmlFor={`card-files-${k.kind}`}>{k.button}</label>
                <div className={`card-drop${over === k.kind ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(k.kind); }} onDragLeave={() => setOver('')} onDrop={drop(k)}>
                    <button id={`card-files-${k.kind}`} type="button" className="btn" onClick={() => inputs.current[k.kind]?.click()} disabled={disabled}><Upload /> {count ? 'Add more files' : 'Choose files'}</button>
                    <span className="muted">{count ? `${count} file${count === 1 ? '' : 's'} added` : 'or drop several files here'}</span>
                    <input ref={(el) => { inputs.current[k.kind] = el; }} type="file" multiple hidden accept={k.types.map((t) => `.${t}`).join(',')} onChange={pick(k)} />
                </div>
                <span className="hint">{k.hint}. Hold Ctrl to select several at once.</span>
                <div className="card-files">
                    {saved.filter((f) => f.kind === k.kind).map((f) => (
                        <span className="card-file" key={f.id}><Icon /><span>{f.name}</span><button type="button" onClick={() => onRemoveSaved(f)} aria-label={`Remove ${f.name}`} disabled={disabled}><X /></button></span>
                    ))}
                    {added.map((a, i) => a.kind === k.kind && (
                        <span className="card-file" key={`${i}-${a.file.name}`}><Icon /><span>{a.file.name}</span><button type="button" onClick={() => onAdded(added.filter((_, j) => j !== i))} aria-label={`Remove ${a.file.name}`} disabled={disabled}><X /></button></span>
                    ))}
                </div>
            </div>
        );
    });
}

// Sends the chosen files one by one -> names of the files that could not be saved.
export async function saveFiles(cardId, added) {
    const failed = [];
    for (const { kind, file } of added) {
        try {
            await cardsApi.addFile(cardId, { kind, name: file.name, data: (await readDataUrl(file)).split(',')[1] });
        } catch (err) {
            failed.push(`${file.name} (${err.message})`);
        }
    }
    return failed;
}
