import { AppWindow, Building2, CalendarDays, Cog, Contact, FileText, Globe, MapPin, Phone, Users } from 'lucide-react';

// How each kind of search result is labelled, summarised and linked.
// Shared by the header search dropdown and the full results page.

export const SEARCH_GROUPS = [
    {
        key: 'parties',
        label: 'Parties',
        icon: Building2,
        title: (p) => p.companyName,
        subtitle: (p) => [p.partyName, p.primaryMobile, p.city].filter(Boolean).join(' · '),
        link: (p) => `/parties/${p.id}`
    },
    {
        key: 'salespersons',
        label: 'Salespersons',
        icon: Users,
        title: (s) => s.fullName + (s.nickname ? ` (${s.nickname})` : ''),
        subtitle: (s) => [s.mobile, s.department, s.employeeId].filter(Boolean).join(' · '),
        link: (s) => `/parties?salesperson=${s.id}`
    },
    {
        key: 'machines',
        label: 'Machines',
        icon: Cog,
        title: (m) => m.name,
        subtitle: (m) => [m.model, m.category, m.partyName].filter(Boolean).join(' · '),
        link: (m) => (m.partyId ? `/parties/${m.partyId}` : '/machines')
    },
    {
        key: 'quotations',
        label: 'Quotations',
        icon: FileText,
        title: (q) => q.quotationNumber,
        subtitle: (q) => [q.companyName, q.status, q.totalAmount ? `₹${Number(q.totalAmount).toLocaleString('en-IN')}` : ''].filter(Boolean).join(' · '),
        link: (q) => `/quotations?open=${q.id}`
    },
    {
        key: 'calls',
        label: 'Calling Data',
        icon: Phone,
        title: (c) => c.partyName + (c.nickname ? ` (${c.nickname})` : ''),
        subtitle: (c) => [c.contactPerson, c.mobileNumber, c.city, c.callDate].filter(Boolean).join(' · '),
        link: (c) => `/calling-details?q=${encodeURIComponent(c.mobileNumber || c.partyName)}`
    },
    {
        key: 'enquiries',
        label: 'Website Enquiry',
        icon: Globe,
        title: (e) => e.name || e.contactNo || e.machine,
        subtitle: (e) => [e.contactNo, e.machine, e.location].filter(Boolean).join(' · '),
        link: (e) => `/website-enquiries?q=${encodeURIComponent(e.contactNo || e.machine)}`
    },
    {
        key: 'cards',
        label: 'Visiting Cards',
        icon: Contact,
        title: (c) => c.name || c.company,
        subtitle: (c) => [c.name ? c.company : '', ...(Array.isArray(c.details) ? c.details.filter((d) => d.kind === 'phone').map((d) => d.value) : [])].filter(Boolean).join(' · '),
        link: (c) => `/visiting-cards?q=${encodeURIComponent(c.name || c.company)}`
    },
    {
        key: 'websites',
        label: 'Websites',
        icon: AppWindow,
        title: (w) => w.name,
        subtitle: (w) => w.url,
        link: (w) => `/websites?q=${encodeURIComponent(w.name)}`
    },
    {
        key: 'visits',
        label: 'Party Visit Details',
        icon: MapPin,
        title: (v) => v.name,
        subtitle: (v) => [v.mobile, v.date, v.location].filter(Boolean).join(' · '),
        link: (v) => `/party-visits?q=${encodeURIComponent(v.mobile)}`
    },
    {
        key: 'events',
        label: 'Events',
        icon: CalendarDays,
        title: (e) => e.title,
        subtitle: (e) => [e.date, e.eventType].filter(Boolean).join(' · '),
        link: (e) => `/calendar?date=${e.date}`
    }
];

export const countResults = (results) =>
    SEARCH_GROUPS.reduce((sum, group) => sum + (results?.[group.key]?.length || 0), 0);
