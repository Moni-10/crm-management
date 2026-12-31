import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { healthApi } from '../api';
import Layout from '../components/layout/Layout';
import { ConfirmProvider, EmptyState, Loading, Toaster } from '../components/ui';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { CompanyProvider } from '../context/CompanyContext';
import { ThemeProvider } from '../context/ThemeContext';
import Backup from '../pages/Backup/Backup';
import Calendar from '../pages/Calendar/Calendar';
import CallingDetails from '../pages/CallingDetails/CallingDetails';
import ImportedData from '../pages/ImportedData/ImportedData';
import { importedDataApi, newPartyDataApi } from '../api';
import CompanyTeam from '../pages/Company/CompanyTeam';
import CompanyProfile from '../pages/Company/CompanyProfile';
import OurWebsites from '../pages/Company/OurWebsites';
import Dashboard from '../pages/Dashboard/Dashboard';
import FollowUps from '../pages/FollowUps/FollowUps';
import Login from '../pages/Login/Login';
import Machines from '../pages/Machines/Machines';
import Parties from '../pages/Parties/Parties';
import PartyDetail from '../pages/PartyDetail/PartyDetail';
import PartyVisits from '../pages/PartyVisits/PartyVisits';
import Quotations from '../pages/Quotations/Quotations';
import PriceLists from '../pages/PriceLists/PriceLists';
import Reports from '../pages/Reports/Reports';
import Salespersons from '../pages/Salespersons/Salespersons';
import SalespersonDetail from '../pages/Salespersons/SalespersonDetail';
import Search from '../pages/Search/Search';
import Settings from '../pages/Settings/Settings';
import WebsiteEnquiries from '../pages/WebsiteEnquiries/WebsiteEnquiries';
import Websites from '../pages/Websites/Websites';
import VisitingCards from '../pages/VisitingCards/VisitingCards';
import { canView } from '../utils/roleCheck';

const centered = {
    display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center',
    gap: '12px', minHeight: '100vh', textAlign: 'center', padding: '20px'
};

// Waits for the backend (and its MySQL connection) before rendering the app.
function useBackendStatus() {
    const [status, setStatus] = useState('connecting');

    const connect = useCallback(() => {
        setStatus('connecting');
        healthApi.check().then(() => setStatus('ready')).catch(() => setStatus('failed'));
    }, []);

    useEffect(connect, [connect]);

    return { status, retry: connect };
}

// Everything inside requires a login; otherwise go to /login and come back afterwards.
function RequireAuth() {
    const { status } = useAuth();
    const location = useLocation();

    if (status === 'loading') return <div style={centered}><Loading label="Checking your login..." /></div>;
    if (status !== 'authed') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
    return <Outlet />;
}

// A page the user's role may not see (Settings > Roles) says so instead of opening.
function Section({ name, children }) {
    const { user } = useAuth();
    if (canView(user, name)) return children;
    return <div className="card"><EmptyState icon={Lock} title="You don't have access to this page">Ask an admin if you need it.</EmptyState></div>;
}

function AppRoutes() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route element={<RequireAuth />}>
                    <Route element={<Layout />}>
                        <Route index element={<Dashboard />} />
                        <Route path="dashboard" element={<Navigate to="/" replace />} />
                        <Route path="company" element={<CompanyTeam />} />
                        <Route path="company-profile" element={<CompanyProfile />} />
                        <Route path="our-websites" element={<OurWebsites />} />
                        <Route path="search" element={<Search />} />
                        <Route path="salespersons" element={<Section name="salespersons"><Salespersons /></Section>} />
                        <Route path="salespersons/:id" element={<Section name="salespersons"><SalespersonDetail /></Section>} />
                        <Route path="parties" element={<Section name="parties"><Parties /></Section>} />
                        <Route path="parties/:id" element={<Section name="parties"><PartyDetail /></Section>} />
                        <Route path="party-visits" element={<Section name="visits"><PartyVisits /></Section>} />
                        <Route path="quotations" element={<Section name="quotations"><Quotations /></Section>} />
                        <Route path="price-lists" element={<Section name="quotations"><PriceLists /></Section>} />
                        <Route path="machines" element={<Section name="parties"><Machines /></Section>} />
                        <Route path="calling-details" element={<Section name="calls"><CallingDetails /></Section>} />
                        <Route path="website-enquiries" element={<Section name="enquiries"><WebsiteEnquiries /></Section>} />
                        <Route path="websites" element={<Section name="websites"><Websites /></Section>} />
                        <Route path="visiting-cards" element={<Section name="cards"><VisitingCards /></Section>} />
                        <Route path="new-party-data" element={<Section name="importedData"><ImportedData key="new" api={newPartyDataApi} title="New Party Data" fileBase="new-party-data" ownFile="New Party Data" /></Section>} />
                        <Route path="imported-data" element={<Section name="importedData"><ImportedData key="old" api={importedDataApi} title="Old Party Data" fileBase="old-party-data" ownFile="Old Party Data" /></Section>} />
                        <Route path="calendar" element={<Section name="events"><Calendar /></Section>} />
                        <Route path="followups" element={<Section name="events"><FollowUps /></Section>} />
                        <Route path="reports" element={<Section name="reports"><Reports /></Section>} />
                        <Route path="backup" element={<Section name="backup"><Backup /></Section>} />
                        <Route path="settings" element={<Settings />} />
                    </Route>
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </BrowserRouter>
    );
}

export default function App() {
    const { status, retry } = useBackendStatus();

    let content;
    if (status === 'connecting') {
        content = <div style={centered}><Loading label="Connecting to the CRM server..." /></div>;
    } else if (status === 'failed') {
        content = (
            <div style={centered}>
                <h2>Cannot reach the CRM server</h2>
                <p style={{ maxWidth: 420 }}>
                    Make sure MySQL (WAMP) is running, then start the app with <code>npm run dev</code>.
                </p>
                <button className="btn btn-primary" onClick={retry}>Try again</button>
            </div>
        );
    } else {
        content = <AuthProvider><AppRoutes /></AuthProvider>;
    }

    return (
        <ThemeProvider>
            <ConfirmProvider>
                {status === 'ready' ? <CompanyProvider>{content}</CompanyProvider> : content}
                <Toaster />
            </ConfirmProvider>
        </ThemeProvider>
    );
}
