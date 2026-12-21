import { useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from '../ui';
import { downloadWord } from '../../utils/tableDownload';
import { WORD_ACCEPT } from '../../utils/wordFile';
import { SPREADSHEET_ACCEPT, downloadCsv, readSpreadsheet, rowsToRecords } from '../../utils/spreadsheet';

/**
 * Generic "upload a spreadsheet" dialog.
 *
 * props:
 *   kind       - 'excel' (default) or 'word': which files the dialog asks for
 *   title      - dialog title, e.g. "Bulk upload parties"
 *   columns    - [{ key, label, example, required? }] describing the accepted columns
 *   onUpload   - async (records) => { created, failed, errors: [{ row, message }] }
 *   onClose    - called when the dialog is dismissed
 *   onDone     - called on close when at least one row was imported (refresh the page's data)
 *   hint       - optional extra line shown under the column list
 *   readOptions - optional rowsToRecords options, to read files in any layout (see utils/spreadsheet.js)
 */
export default function BulkUploadModal({ kind = 'excel', title, columns, onUpload, onClose, onDone, hint, readOptions }) {
    const [parsed, setParsed] = useState(null);
    const [fileName, setFileName] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null);
    const [skipped, setSkipped] = useState([]); // files that could not be used, with the reason

    const word = kind === 'word';
    const templateName = `${title.replace(/^Bulk upload\s*/i, '').toLowerCase().replace(/\s+/g, '-')}-template`;
    const downloadTemplate = () => {
        const headers = columns.map((c) => c.label);
        const rows = [columns.map((c) => c.example ?? '')];
        if (word) downloadWord(templateName, title.replace(/^Bulk upload\s*/i, ''), headers, rows);
        else downloadCsv(`${templateName}.csv`, headers, rows);
    };

    // One or more files: their rows are put together and uploaded at once. A file that cannot be used
    // is skipped (and named); the others still go through.
    const handleFile = async (event) => {
        const files = [...(event.target.files || [])];
        setParsed(null);
        setResult(null);
        setError('');
        setSkipped([]);
        if (files.length === 0) return;
        setFileName(files.length === 1 ? files[0].name : `${files.length} files`);
        const merged = { records: [], rowNumbers: [], unknownHeaders: [], missingRequired: [] };
        const problems = [];
        for (const file of files) {
            try {
                const next = rowsToRecords(await readSpreadsheet(file), columns, readOptions);
                if (next.missingRequired.length > 0) problems.push(`${file.name}: missing column(s) ${next.missingRequired.join(', ')}`);
                else if (next.records.length === 0) problems.push(`${file.name}: no data rows`);
                else {
                    merged.records.push(...next.records);
                    // With several files, errors name the file as well as the row.
                    merged.rowNumbers.push(...next.rowNumbers.map((n) => (files.length > 1 ? `${file.name} row ${n}` : n)));
                    merged.unknownHeaders.push(...next.unknownHeaders.filter((h) => !merged.unknownHeaders.includes(h)));
                }
            } catch (err) {
                problems.push(`${file.name}: ${err.message || 'could not be read'}`);
            }
        }
        setSkipped(problems);
        if (merged.records.length === 0) setError(files.length === 1 ? problems[0]?.replace(`${files[0].name}: `, '') || 'No data rows found in this file' : 'None of the files had rows to import');
        else setParsed(merged);
    };

    const runUpload = async () => {
        setBusy(true);
        setError('');
        try {
            setResult(await onUpload(parsed.records));
        } catch (err) {
            setError(err.message || 'Upload failed');
        } finally {
            setBusy(false);
        }
    };

    // Refresh the page's list only on close: reloading earlier can unmount this dialog mid-result.
    const handleClose = () => {
        onClose();
        if (result?.created > 0) onDone?.();
    };

    const previewColumns = columns.filter((c) => parsed?.records.some((r) => r[c.key])).slice(0, 8);

    return (
        <Modal
            size="lg"
            title={word ? `${title} (Word)` : title}
            onClose={handleClose}
            footer={(
                <>
                    <button type="button" className="btn" onClick={handleClose}>{result ? 'Close' : 'Cancel'}</button>
                    {!result && (
                        <button type="button" className="btn btn-primary" onClick={runUpload} disabled={!parsed || busy}>
                            {busy ? 'Importing...' : `Import ${parsed ? parsed.records.length : ''} rows`}
                        </button>
                    )}
                </>
            )}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <p>
                    {word ? 'Upload a Word file (.docx or .doc) with the list in a table.' : 'Upload an Excel file (.xlsx, .xls), OpenOffice (.ods), CSV, text or contacts (.vcf) file.'}
                    {readOptions ? ' Columns are matched by their headings, or by what they contain.' : ' The first row must be the column headers. Columns marked * are required.'}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {columns.map((c) => (
                        <span key={c.key} className="badge plain neutral">{c.label}{c.required ? ' *' : ''}</span>
                    ))}
                </div>
                {hint && <p className="muted" style={{ fontSize: 14 }}>{hint}</p>}

                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn btn-sm"
                        onClick={downloadTemplate}
                    >
                        <Download /> Download template
                    </button>
                    <input type="file" multiple accept={word ? WORD_ACCEPT : SPREADSHEET_ACCEPT} onChange={handleFile} disabled={busy} aria-label="Choose one or more files to upload" />
                    <span className="muted" style={{ fontSize: 13 }}>You can select several files at once (hold Ctrl).</span>
                </div>

                {error && <div className="alert error" role="alert"><span>{error}</span></div>}
                {skipped.length > 0 && parsed && (
                    <div className="alert warning" role="status">
                        <span>Skipped {skipped.length} file(s): {skipped.join('; ')}</span>
                    </div>
                )}

                {parsed && !result && (
                    <div>
                        <p style={{ marginBottom: 8 }}><strong>{parsed.records.length}</strong> row(s) ready from {fileName}</p>
                        {parsed.unknownHeaders.length > 0 && (
                            <p className="alert warning" style={{ marginBottom: 8 }}>Ignored unknown column(s): {parsed.unknownHeaders.join(', ')}</p>
                        )}
                        <div className="table-wrap card">
                            <table className="table">
                                <thead><tr>{previewColumns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                                <tbody>
                                    {parsed.records.slice(0, 10).map((record, i) => (
                                        <tr key={i}>{previewColumns.map((c) => <td key={c.key}>{record[c.key]}</td>)}</tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {parsed.records.length > 10 && <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>Showing the first 10 of {parsed.records.length} rows.</p>}
                    </div>
                )}

                {result && (
                    <div>
                        <div className={`alert ${result.created ? 'success' : 'error'}`} role="status">
                            <span><strong>{result.created} imported</strong>{result.failed ? `, ${result.failed} failed` : ''}</span>
                        </div>
                        {result.errors.length > 0 && (
                            <ul style={{ maxHeight: 160, overflowY: 'auto', fontSize: 14, paddingLeft: 20, marginTop: 10 }}>
                                {result.errors.slice(0, 50).map((e, i) => (
                                    <li key={i}>{typeof parsed.rowNumbers[e.row - 1] === 'string' ? parsed.rowNumbers[e.row - 1] : `Row ${parsed.rowNumbers[e.row - 1] ?? e.row}`}: {e.message}</li>
                                ))}
                                {result.errors.length > 50 && <li>…and {result.errors.length - 50} more</li>}
                            </ul>
                        )}
                    </div>
                )}
            </div>
        </Modal>
    );
}
