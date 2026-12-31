// Browsers offer navigator.clipboard only on https and localhost. On a phone or iPad that opens the CRM
// over the office Wi-Fi (http) it is missing, so copying text falls back to a hidden text field.
if (!navigator.clipboard) {
    const writeText = async (text) => {
        const before = document.activeElement;
        const field = document.createElement('textarea');
        field.value = text;
        field.readOnly = true; // keeps the phone keyboard closed
        field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
        document.body.append(field);
        field.select();
        field.setSelectionRange(0, field.value.length);
        const copied = document.execCommand('copy');
        field.remove();
        before?.focus?.({ preventScroll: true });
        if (!copied) throw new Error('This browser did not allow copying');
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}
