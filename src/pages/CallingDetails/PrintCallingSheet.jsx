export function PrintCallingSheet({ visible, onClose, data, firstRow, formatDate }) {
    if (!visible) return null;

    const headerStyle = {
        padding: '10px 8px',
        textAlign: 'center',
        fontWeight: 'bold',
        fontSize: '11px',
        color: '#000',
        background: '#f8f8f8',
        borderRight: '1px solid #ddd',
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        whiteSpace: 'nowrap'
    };

    const cellStyle = {
        padding: '8px',
        fontSize: '11px',
        color: '#333',
        borderRight: '1px solid #eee',
        textAlign: 'left'
    };

    return (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: '#f5f5f5', zIndex: 9999, padding: 20, overflowY: 'auto', width: '100vw', height: '100vh' }}>
            {/* Control Panel */}
            <div style={{ maxWidth: '1200px', margin: '0 auto 20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'white', padding: '15px 20px', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
                    <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 'bold' }}>📋 Print Preview - Calling Data Report</h2>
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button className="btn btn-primary" onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>🖨️ Print</span>
                        </button>
                        <button className="btn" onClick={onClose}>Close</button>
                    </div>
                </div>
            </div>

            {/* Professional Print Report - A4 Landscape */}
            <div style={{ maxWidth: '1200px', margin: '0 auto', background: 'white', padding: '20px', boxShadow: '0 0 10px rgba(0,0,0,0.1)' }}>
                {/* Title */}
                <div style={{ marginBottom: '20px', paddingBottom: '15px', borderBottom: '3px solid #333', textAlign: 'center' }}>
                    <h1 style={{ margin: '0 0 5px 0', fontSize: '20px', fontWeight: 'bold', letterSpacing: '0.5px' }}>CALLING DATA REPORT</h1>
                    <p style={{ margin: '5px 0 0', fontSize: '12px', color: '#666' }}>
                        Generated: {new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' })} | Total Records: {data.length.toLocaleString()}
                    </p>
                </div>

                {/* Professional Table */}
                <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '11px',
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    marginBottom: '20px'
                }}>
                    <thead>
                        <tr style={{ borderTop: '2px solid #333', borderBottom: '2px solid #333' }}>
                            <th style={headerStyle}>#</th>
                            <th style={headerStyle}>S.NO.</th>
                            <th style={headerStyle}>DATE</th>
                            <th style={headerStyle}>MACHINE</th>
                            <th style={headerStyle}>LOCATION</th>
                            <th style={headerStyle}>COMING</th>
                            <th style={headerStyle}>CONTACT</th>
                            <th style={headerStyle}>EMAIL ID</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.map((call, index) => (
                            <tr key={call.id} style={{ borderBottom: '1px solid #ddd', pageBreakInside: 'avoid' }}>
                                <td style={cellStyle}>{firstRow + index}</td>
                                <td style={cellStyle}>{firstRow + index}</td>
                                <td style={cellStyle}>{formatDate(call.callDate)}</td>
                                <td style={cellStyle}>{call.machineInterest || '—'}</td>
                                <td style={cellStyle}>{call.city || call.state || call.address || '—'}</td>
                                <td style={cellStyle}>{call.callType || '—'}</td>
                                <td style={cellStyle}>{call.contactPerson || call.mobileNumber || '—'}</td>
                                <td style={cellStyle}>{call.email || '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {/* Footer */}
                <div style={{ marginTop: '20px', paddingTop: '15px', borderTop: '1px solid #ddd', display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#666' }}>
                    <span>Mohindra Mechanical Works - CRM System</span>
                    <span>Printed: {new Date().toLocaleString('en-IN')}</span>
                </div>
            </div>

            {/* Print CSS */}
            <style>{`
                @page {
                    size: A4 landscape;
                    margin: 15mm;
                }

                @media print {
                    body {
                        margin: 0 !important;
                        padding: 0 !important;
                        background: white !important;
                    }

                    body > div {
                        display: none !important;
                    }

                    div[style*="position: fixed"] {
                        display: block !important;
                        position: static !important;
                        top: auto !important;
                        left: auto !important;
                        width: 100% !important;
                        height: auto !important;
                        padding: 0 !important;
                        margin: 0 !important;
                        background: white !important;
                        z-index: auto !important;
                        overflow: visible !important;
                    }

                    div[style*="position: fixed"] > div:first-child {
                        display: none !important;
                    }

                    div[style*="position: fixed"] > div {
                        display: block !important;
                        width: 100% !important;
                        margin: 0 !important;
                        padding: 20px !important;
                    }

                    div[style*="position: fixed"] h1,
                    div[style*="position: fixed"] h2,
                    div[style*="position: fixed"] p {
                        margin: 0 !important;
                        padding: 5px 0 !important;
                        font-family: Arial, sans-serif !important;
                        color: black !important;
                        background: white !important;
                    }

                    div[style*="position: fixed"] table {
                        width: 100% !important;
                        border-collapse: collapse !important;
                        font-family: Arial, sans-serif !important;
                        font-size: 11pt !important;
                        color: black !important;
                        margin: 20px 0 !important;
                    }

                    div[style*="position: fixed"] th,
                    div[style*="position: fixed"] td {
                        padding: 8px !important;
                        border: 1px solid #999 !important;
                        text-align: left !important;
                        background: white !important;
                        color: black !important;
                        font-family: Arial, sans-serif !important;
                    }

                    div[style*="position: fixed"] th {
                        background: #f0f0f0 !important;
                        font-weight: bold !important;
                        text-transform: uppercase !important;
                    }

                    div[style*="position: fixed"] thead {
                        display: table-header-group !important;
                    }

                    div[style*="position: fixed"] tbody tr {
                        page-break-inside: avoid !important;
                    }

                    .btn, button {
                        display: none !important;
                    }
                }
            `}</style>
        </div>
    );
}
