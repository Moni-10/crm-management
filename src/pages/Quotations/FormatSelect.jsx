import { useMemo } from 'react';
import { FORMAT_GROUPS, formatOf, suggestFormats } from '../../config/quotationFormats';

// The format of a quotation, as a dropdown; the ones that suit its machine come first.
export default function FormatSelect({ quotation, disabled, onChange }) {
    const value = formatOf(quotation);
    const suggested = useMemo(() => suggestFormats(quotation), [quotation]);
    const options = (formats) => formats.map((f) => <option key={f.id} value={f.id}>{f.label}</option>);
    return (
        <select className={`select issuer-select format-select${value ? '' : ' needed'}`} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label={`Quotation format for ${quotation.quotationNumber}`} title="Quotation format">
            <option value="">{value ? 'Short: only machine and price' : 'Choose format...'}</option>
            {value === 'own' && <option value="own" disabled>Own format</option>}
            {suggested.length > 0 && <optgroup label="Suggested for this machine">{options(suggested)}</optgroup>}
            {FORMAT_GROUPS.map(({ group, formats }) => {
                const rest = formats.filter((f) => !suggested.includes(f));
                return rest.length > 0 && <optgroup key={group} label={group}>{options(rest)}</optgroup>;
            })}
        </select>
    );
}
