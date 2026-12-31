import { useMemo } from 'react';
import { SearchSelect } from '../../components/ui';
import { FORMAT_GROUPS, formatOf, suggestFormats } from '../../config/quotationFormats';

// The format of a quotation, as a dropdown; the ones that suit its machine come first.
export default function FormatSelect({ quotation, disabled, onChange }) {
    const value = formatOf(quotation);
    const suggested = useMemo(() => suggestFormats(quotation), [quotation]);
    const options = useMemo(() => {
        const inGroup = (group, formats) => formats.map((f) => ({ value: f.id, label: f.label, group }));
        return [
            ...(value === 'free' || value === 'own' ? [{ value, label: (value === 'free' && quotation.details.label) || 'Own format' }] : []),
            ...inGroup('Suggested for this machine', suggested),
            ...FORMAT_GROUPS.flatMap(({ group, formats }) => inGroup(group, formats.filter((f) => !suggested.includes(f))))
        ];
    }, [value, quotation, suggested]);
    return (
        <SearchSelect className={`issuer-select format-select${value ? '' : ' needed'}`} value={value} options={options} emptyLabel={value ? 'Short: only machine and price' : 'Choose format...'}
            disabled={disabled} onChange={(id) => id !== value && onChange(id)} openDown listWidth={460} searchPlaceholder="Search format..." aria-label={`Quotation format for ${quotation.quotationNumber}`} />
    );
}
