import { ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Field, useConfirm } from '../../components/ui';
import { EMPTY_DETAILS, FORMAT_GROUPS, QUOTATION_FORMATS } from '../../config/quotationFormats';

/**
 * "Quotation format" card: the long format with a heading, specifications and features.
 *   details  - { heading, sections: [{ title, text }], optional: [{ name, amount }] } or null for the short format
 *   onChange - (details | null) => void
 *   onFormat - (format) => void; fills the whole form from a ready-made format
 */
export default function DetailsEditor({ details, onChange, onFormat }) {
    const confirm = useConfirm();
    const sections = details?.sections || [];
    const optional = details?.optional || [];

    const patchIn = (key, list, index, patch) => onChange({ ...details, [key]: list.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)) });
    const removeFrom = (key, list, index) => onChange({ ...details, [key]: list.filter((_, i) => i !== index) });
    const moveUp = (index) => {
        const next = [...sections];
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
        onChange({ ...details, sections: next });
    };

    const choose = async (value) => {
        if (value === 'blank') {
            onChange(structuredClone(EMPTY_DETAILS));
            return;
        }
        const short = value === 'short';
        const ok = await confirm({
            title: short ? 'Use the short format?' : 'Use this format?',
            message: short
                ? 'The heading, sections and optional items are removed from this form. Nothing is saved until you press Save.'
                : 'It replaces the machines, prices, GST and terms on this form. The customer details stay. Nothing is saved until you press Save.',
            confirmLabel: 'Use format'
        });
        if (!ok) return;
        if (short) onChange(null);
        else onFormat(QUOTATION_FORMATS.find((f) => f.id === value));
    };

    if (details?.free) {
        return (
            <div className="card">
                <div className="card-head">
                    <h3>Quotation format: {details.label}</h3>
                    <button type="button" className="btn btn-sm" onClick={() => choose('short')}>Remove format</button>
                </div>
                <div className="card-body muted">The complete text and the prices are on the sheet. Press Print above to see it and change anything there; the total follows the sheet.</div>
            </div>
        );
    }

    return (
        <div className="card">
            <div className="card-head">
                <h3>Quotation format</h3>
                <select className="select" style={{ width: 'auto', maxWidth: '100%', minWidth: 0 }} value="" onChange={(e) => choose(e.target.value)} aria-label="Choose a quotation format">
                    <option value="" disabled>Choose a format...</option>
                    {details
                        ? <option value="short">Short format (no heading or features)</option>
                        : <option value="blank">Blank detailed format</option>}
                    {FORMAT_GROUPS.map(({ group, formats }) => (
                        <optgroup key={group} label={group}>
                            {formats.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                        </optgroup>
                    ))}
                </select>
            </div>
            {!details ? (
                <div className="card-body muted">Short format: only the machines, prices and terms are printed. Choose a format above to add a heading, specifications and special features.</div>
            ) : (
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <Field label="Heading" htmlFor="q-heading">
                        <textarea id="q-heading" className="textarea" value={details.heading || ''} onChange={(e) => onChange({ ...details, heading: e.target.value })} />
                    </Field>

                    {sections.map((section, index) => (
                        <div key={index} className="format-section">
                            <div className="format-section-head">
                                <input className="input" aria-label={`Title of section ${index + 1}`} placeholder="Title, e.g. SPECIAL FEATURES (can be empty)" value={section.title} onChange={(e) => patchIn('sections', sections, index, { title: e.target.value })} />
                                {index > 0 && <button type="button" className="icon-btn sm" onClick={() => moveUp(index)} aria-label="Move section up" title="Move up"><ArrowUp /></button>}
                                <button type="button" className="icon-btn danger sm" onClick={() => removeFrom('sections', sections, index)} aria-label="Remove section" title="Remove"><Trash2 /></button>
                            </div>
                            <textarea className="textarea" aria-label={`Text of section ${index + 1}`} rows={Math.min(14, Math.max(3, section.text.split('\n').length + 1))} value={section.text} onChange={(e) => patchIn('sections', sections, index, { text: e.target.value })} />
                        </div>
                    ))}

                    {optional.map((entry, index) => (
                        <div key={index} className="format-section-head">
                            <input className="input" aria-label={`Optional item ${index + 1}`} placeholder="Optional item, e.g. WEB GUIDE SYSTEM" value={entry.name} onChange={(e) => patchIn('optional', optional, index, { name: e.target.value })} />
                            <input className="input" style={{ maxWidth: 160 }} type="number" min="0" aria-label={`Price of optional item ${index + 1}`} placeholder="Price (₹)" value={entry.amount || ''} onChange={(e) => patchIn('optional', optional, index, { amount: Number(e.target.value) || 0 })} />
                            <button type="button" className="icon-btn danger sm" onClick={() => removeFrom('optional', optional, index)} aria-label="Remove optional item" title="Remove"><Trash2 /></button>
                        </div>
                    ))}

                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button type="button" className="btn btn-sm" onClick={() => onChange({ ...details, sections: [...sections, { title: '', text: '' }] })}><Plus /> Add section</button>
                        <button type="button" className="btn btn-sm" onClick={() => onChange({ ...details, optional: [...optional, { name: '', amount: 0 }] })}><Plus /> Add optional item</button>
                        <span className="muted" style={{ fontSize: 13 }}>Optional items are printed with their price but not added to the total.</span>
                    </div>
                </div>
            )}
        </div>
    );
}
