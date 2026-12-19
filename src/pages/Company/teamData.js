import { splitList } from '../../utils/helpers';

const makeMember = (id, name, designation, department, phone, email) => ({ id, empId: `EMP${String(id).padStart(3, '0')}`, name, designation, department, phone, email, location: 'New Delhi, India' });
// Last 10 digits of each number, to match a team member with a salesperson.
export const numbersOf = (value) => splitList(value).map((n) => n.replace(/\D/g, '').slice(-10)).filter((n) => n.length >= 6);
export const nameKey = (value) => String(value || '').trim().toLowerCase();
export const INITIAL = {
    Owners: [{ ...makeMember(1, 'S. Mohinder Singh', 'Founder', 'Owners', '+91 99884 40777', 'mohinder@mohindraroto.com'), photo: '/founder.png' }, { ...makeMember(2, 'Azadvinder Singh', 'Co-Founder', 'Owners', '+91 98100 11001', 'azad@mohindraroto.com'), photo: '/co-founder.png' }],
    Technical: [
        makeMember(101, 'Vedant Tripathi', 'Digital Marketing Expert', 'Technical', '+91 97119 49125', 'vedant.mohindra@gmail.com'),
        makeMember(102, 'Nishu Kashyap', 'Full Stack Developer', 'Technical', '+91 96509 16417', 'nishu.mohindra@gmail.com'),
        makeMember(103, 'Laxmi Singh', 'WordPress Developer', 'Technical', '+91 78270 31907', 'laxmi.mohindra20@gmail.com'),
        makeMember(104, 'Bhupender Singh', 'SEO Intern', 'Technical', '+91 88263 02494', ''),
        makeMember(105, 'Karamjeet Kaur', 'SEO Intern', 'Technical', '+91 84473 03052', ''),
    ],
    Sales: [
        makeMember(201, 'Jaspal', 'Sales Manager', 'Sales', '', ''),
        makeMember(202, 'Pooja', 'Sales Executive', 'Sales', '+91 99117 04878', 'pooja.mohindra15@gmail.com'),
        makeMember(203, 'Aman', 'Sales Executive', 'Sales', '+91 99999 02440', 'amandeep.mohindra@gmail.com'),
        makeMember(204, 'Neha Khan', 'Sales Executive', 'Sales', '+91 98116 12627', 'nehakhan.mohindra@gmail.com'),
        makeMember(205, 'Neha Mishra', 'Sales Executive', 'Sales', '+91 70071 33978', 'nehamishra.mohindra@gmail.com'),
        makeMember(206, 'Muskan', 'Sales Executive - Website Enquiry', 'Sales', '+91 92660 28692', 'muskanmohindra13@gmail.com'),
        makeMember(207, 'Rajwant', 'Sales Executive', 'Sales', '+91 99904 89840', 'rajwantmohindara1612@gmail.com'),
        makeMember(208, 'Renu', 'Sales Executive', 'Sales', '+91 92126 58395', 'renu.mohindra1995@gmail.com'),
        makeMember(209, 'Satish Yadav', 'Sales Executive', 'Sales', '+91 95822 01702', 'satish.mohindra2001@gmail.com'),
        makeMember(210, 'Swati', 'Sales Executive - Foreign Clients', 'Sales', '+91 95828 82655', 'swatimohindra7@gmail.com'),
        makeMember(211, 'Uma', 'Sales Executive', 'Sales', '+91 83770 89044', 'uma.mohindra26@gmail.com'),
        makeMember(212, 'Anuj Chauhan', 'Sales Executive', 'Sales', '+91 88515 36234', ''),
    ],
    Accounts: [
        makeMember(301, 'Mukesh', 'Accountant', 'Accounts', '+91 93193 84830', ''),
    ],
};

// Number part of "EMP207" -> 207.
export const empNumber = (value) => { const m = /^EMP0*(\d+)$/i.exec(String(value || '').trim()); return m ? Number(m[1]) : null; };
export const formatEmpId = (n) => `EMP${String(n).padStart(3, '0')}`;
// Every employee ID the team list already uses, so a new salesperson never gets one of them.
export const TEAM_EMPLOYEE_NUMBERS = Object.values(INITIAL).flat().map((m) => empNumber(m.empId)).filter((n) => n != null);

/**
 * Finds the same person in another list. Several people can share an office number, so a match goes
 * by email first, then by name (or nickname), and by number only when no one else in the list has it.
 *   people - the list to search
 *   keysOf - (p) => ({ names: [], emails: [], phones: '' })
 * -> (keys) => the matching person, or null
 */
export function personMatcher(people, keysOf) {
    const byEmail = new Map();
    const byName = new Map();
    const byNumber = new Map();
    const numberUses = new Map();
    for (const p of people) {
        const k = keysOf(p);
        k.emails.forEach((e) => { const key = nameKey(e); if (key) byEmail.set(key, p); });
        k.names.forEach((n) => { const key = nameKey(n); if (key && !byName.has(key)) byName.set(key, p); });
        numbersOf(k.phones).forEach((n) => { byNumber.set(n, p); numberUses.set(n, (numberUses.get(n) || 0) + 1); });
    }
    return ({ names = [], emails = [], phones = '' }) =>
        emails.map((e) => byEmail.get(nameKey(e))).find(Boolean)
        || names.map((n) => byName.get(nameKey(n))).find(Boolean)
        || numbersOf(phones).filter((n) => numberUses.get(n) === 1).map((n) => byNumber.get(n)).find(Boolean)
        || null;
}
