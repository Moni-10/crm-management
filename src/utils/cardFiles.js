import { cardsApi } from '../api';
import { readCardFree } from './cardReader';

// Phone photos are several MB; shrink to a JPEG that is still sharp enough to read (and cheap to send and store).
export function shrinkImage(file, maxSide = 1400, quality = 0.85) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not an image')); };
        img.src = url;
    });
}

const MAX_PDF_BYTES = 5 * 1024 * 1024;
export const isPdf = (value) => String(value || '').startsWith('data:application/pdf');

export const readDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name || 'this file'}`));
    reader.readAsDataURL(file);
});

// PDFs are kept as they are (no shrinking), up to 5 MB.
export async function readPdf(file) {
    if (file.size > MAX_PDF_BYTES) throw new Error('The PDF is too large: keep it under 5 MB');
    return (await readDataUrl(file)).replace(/^data:[^;]*;/, 'data:application/pdf;');
}

const blobUrl = (dataUrl) => {
    const [head, body] = dataUrl.split(',');
    const type = /^data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return url;
};

// Browsers block opening data: links directly, so open the file through a blob link.
export function openFile(dataUrl) {
    window.open(blobUrl(dataUrl), '_blank', 'noopener');
}

export function downloadFile(dataUrl, name) {
    const link = document.createElement('a');
    link.href = blobUrl(dataUrl);
    link.download = name;
    link.click();
}

// AI reading when the server has a key; otherwise the free reader in the browser (which wants the large copy).
export async function scanCard(image, sharp) {
    try {
        return await cardsApi.scan({ front: image });
    } catch (err) {
        if (err.status !== 503) throw err;
        return readCardFree(sharp || image);
    }
}
