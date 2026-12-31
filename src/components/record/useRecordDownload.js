import { useState } from 'react';
import { showToast } from '../../utils/helpers';

// download(kind) saves a record as 'pdf', 'png', 'jpg' or 'word'. details() -> { title, rows, images, company }
export function useRecordDownload(details) {
    const [busy, setBusy] = useState(false);
    const download = async (kind) => {
        setBusy(true);
        try {
            const { downloadRecord } = await import('../../utils/recordDownload');
            await downloadRecord(kind, details());
        } catch (error) {
            showToast(`Could not download: ${error.message}`, 'error');
        } finally {
            setBusy(false);
        }
    };
    return { download, busy };
}
