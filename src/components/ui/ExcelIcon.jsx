// A green spreadsheet with an X, for the price Excel files. Has its own colours, unlike the line icons.
export default function ExcelIcon(props) {
    return (
        <svg className="excel-icon" viewBox="0 0 32 32" {...props}>
            <g stroke="none">
                <rect x="9" y="3" width="21" height="26" rx="2.5" fill="#21a366" />
                <path d="M19.5 3H27.5A2.5 2.5 0 0 1 30 5.5V9.5H19.5Z" fill="#33c481" />
                <path d="M9 16H30V22.5H9Z" fill="#107c41" />
                <path d="M9 22.5H30V26.5A2.5 2.5 0 0 1 27.5 29H11.5A2.5 2.5 0 0 1 9 26.5Z" fill="#185c37" />
                <path d="M9 9.5H30M9 16H30M9 22.5H30M19.5 3V29" stroke="#fff" strokeOpacity="0.55" strokeWidth="0.9" />
                <rect x="2" y="8" width="16" height="16" rx="2" fill="#0e6b38" />
            </g>
            <path d="M6.5 11.5 13.5 20.5M13.5 11.5 6.5 20.5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
    );
}
