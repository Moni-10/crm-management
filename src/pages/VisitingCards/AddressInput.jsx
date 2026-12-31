import { useEffect, useId, useState } from 'react';
import { ComboInput, Field } from '../../components/ui';
import { STATES } from './address';

// { country: [states] } for every country (India first), loaded only when an address is edited.
// config/countries.json is made from ISO 3166 (iso-3166, MIT) and CLDR English names (Unicode license).
let loading;
const loadCountries = () => (loading ??= import('../../config/countries.json').then((m) => m.default).catch(() => { loading = undefined; return null; }));

function useCountries() {
    const [countries, setCountries] = useState({ India: STATES });
    useEffect(() => {
        let stale = false;
        loadCountries().then((all) => { if (all && !stale) setCountries(all); });
        return () => { stale = true; };
    }, []);
    return countries;
}

// One address: the street part, then Country, State (of that country), City and Pin Code.
// Country and State can be chosen or typed. `side` holds buttons shown beside the street part.
export default function AddressInput({ id, value, onChange, label = 'Address', side }) {
    const own = useId();
    const countries = useCountries();
    const statesOf = (name) => {
        const wanted = name.trim().toLowerCase();
        const key = Object.keys(countries).find((c) => c.toLowerCase() === (wanted || 'india'));
        return key ? countries[key] : null;
    };
    const set = (key) => (next) => onChange({ ...value, [key]: next });
    const setCountry = (country) => {
        // A state chosen for another country does not belong here; one typed by hand stays.
        const states = country.trim() ? statesOf(country) : null;
        const foreign = states && !states.includes(value.state) && Object.values(countries).some((all) => all.includes(value.state));
        onChange({ ...value, country, state: foreign ? '' : value.state });
    };
    return (
        <div className="card-address">
            <div className="card-many-row">
                <textarea id={id} className="textarea" rows={2} value={value.line} placeholder="Shop / plot, street, area" aria-label={label} onChange={(e) => set('line')(e.target.value)} />
                {side}
            </div>
            <div className="card-address-parts">
                <Field label="Country" htmlFor={`${own}-country`}><ComboInput id={`${own}-country`} value={value.country} onChange={setCountry} options={Object.keys(countries)} maxLength={100} /></Field>
                <Field label="State" htmlFor={`${own}-state`}><ComboInput id={`${own}-state`} value={value.state} onChange={set('state')} options={statesOf(value.country) || []} maxLength={100} /></Field>
                <Field label="City" htmlFor={`${own}-city`}><input id={`${own}-city`} className="input" maxLength={100} value={value.city} onChange={(e) => set('city')(e.target.value)} /></Field>
                <Field label="Pin Code" htmlFor={`${own}-pin`}><input id={`${own}-pin`} className="input" inputMode="numeric" maxLength={10} value={value.pincode} onChange={(e) => set('pincode')(e.target.value)} /></Field>
            </div>
        </div>
    );
}
