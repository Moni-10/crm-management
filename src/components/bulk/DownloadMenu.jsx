import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, FileType } from 'lucide-react';
import { downloadCsvFile, downloadExcel, downloadWord } from '../../utils/tableDownload';
import { showToast } from '../../utils/helpers';

/**
 * "Download" button with a choice of Excel, Word or CSV.
 *   base     - file name without extension, e.g. parties-2026-12-19
 *   title    - heading inside the Word file
 *   headers  - column headings
 *   getRows  - () => rows of cells (called when a format is picked)
 *   disabled - nothing to download
 */
export default function DownloadMenu({ base, title, headers, getRows, disabled }) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
    }, [open]);

    const run = async (kind) => {
        setOpen(false);
        try {
            const rows = getRows();
            if (kind === 'excel') await downloadExcel(base, headers, rows);
            else if (kind === 'word') downloadWord(base, title, headers, rows);
            else downloadCsvFile(base, headers, rows);
            showToast(`Downloaded ${rows.length} row(s)`);
        } catch (error) {
            console.error('Download failed:', error);
            showToast('Download failed', 'error');
        }
    };

    return (
        <div className="menu-wrap" ref={wrapRef}>
            <button type="button" className="btn" onClick={() => setOpen((v) => !v)} disabled={disabled} aria-haspopup="menu" aria-expanded={open}>
                <Download /> Download <ChevronDown style={{ width: 14, height: 14 }} />
            </button>
            {open && (
                <div className="menu" role="menu">
                    <button type="button" className="menu-item" role="menuitem" onClick={() => run('excel')}>
                        <FileSpreadsheet style={{ color: '#1d6f42' }} /> Excel (.xlsx)
                    </button>
                    <button type="button" className="menu-item" role="menuitem" onClick={() => run('word')}>
                        <FileText style={{ color: '#2b579a' }} /> Word (.doc)
                    </button>
                    <button type="button" className="menu-item" role="menuitem" onClick={() => run('csv')}>
                        <FileType /> CSV
                    </button>
                </div>
            )}
        </div>
    );
}
