import { useEffect, useState } from 'react';
import { companyApi, salespersonsApi } from '../api';
import { INITIAL, personMatcher } from '../pages/Company/teamData';
import { splitList } from '../utils/helpers';
import { activeSalespersons } from '../utils/salespersons';

/**
 * Everyone who can be given a sale: the Salespersons list (without the hidden ones). What a record lacks is filled from
 * the same person in Company Team (same email, else name, else a number only they have).
 * Only when the list cannot be read or is empty, the Sales department of Company Team is used instead.
 * -> [{ name, nickname, designation, department, phone, whatsapp, email, empId }], sorted by name
 */
export function useSalesPeople() {
    const [people, setPeople] = useState([]);

    useEffect(() => {
        let stale = false;
        Promise.all([
            salespersonsApi.list().catch(() => []),
            companyApi.getTeam().then(({ team }) => team).catch(() => null)
        ]).then(([salespersons, team]) => {
            if (stale) return;
            const list = [];
            for (const sp of activeSalespersons(Array.isArray(salespersons) ? salespersons : [])) {
                const p = {
                    name: sp.fullName, nickname: sp.nickname || '', designation: '', department: sp.department || 'Sales',
                    phone: sp.mobile || '', whatsapp: sp.whatsapp || '', email: sp.email || '', empId: sp.employeeId || ''
                };
                list.push(p);
            }
            const find = personMatcher([...list], (p) => ({ names: [p.name, p.nickname], emails: splitList(p.email), phones: p.phone }));
            for (const m of (team || INITIAL).Sales || []) {
                const same = find({ names: [m.name], emails: splitList(m.email), phones: m.phone });
                if (same) {
                    // Fill what the salesperson record lacks from the team card.
                    same.designation ||= m.designation || '';
                    same.phone ||= m.phone || '';
                    same.email ||= m.email || '';
                    same.empId ||= m.empId || '';
                    continue;
                }
                if (salespersons?.length) continue; // not a salesperson now
                list.push({ name: m.name, nickname: '', designation: m.designation || '', department: 'Sales', phone: m.phone || '', whatsapp: '', email: m.email || '', empId: m.empId || '' });
            }
            setPeople(list.filter((p) => p.name).sort((a, b) => a.name.localeCompare(b.name)));
        });
        return () => { stale = true; };
    }, []);

    return people;
}
