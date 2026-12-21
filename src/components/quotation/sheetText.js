// Small helpers shared by the quotation sheet files.

export const escapeHtml = (text) =>
    String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));

export const multiline = (text) => escapeHtml(text).replace(/\r?\n/g, '<br>');

// Splits an amount into the "Rs." and "P." columns of the paper.
export const splitAmount = (amount) => {
    const value = Math.round((Number(amount) || 0) * 100);
    return {
        rupees: Math.floor(value / 100).toLocaleString('en-IN'),
        paise: String(value % 100).padStart(2, '0')
    };
};

// Sub total, discount and GST rows appear only when they apply; the TOTAL row always does.
export function quotationTotals(data) {
    const subtotal = (data.machineDetails || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const discount = Math.min(Number(data.discount) || 0, subtotal);
    const taxable = subtotal - discount;
    const gstPercent = Number(data.gstTax) || 0;
    const gst = taxable * gstPercent / 100;
    return { subtotal, discount, taxable, gstPercent, gst, grand: taxable + gst };
}
