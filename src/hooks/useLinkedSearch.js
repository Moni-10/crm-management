import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

// A result picked in the header search opens a page with ?q=... . When that page is already open it is not
// mounted again, so its search box has to be filled here. The key changes on every pick, also of the same result.
export function useLinkedSearch(onSearch) {
    const { key, search } = useLocation();
    const latest = useRef(onSearch);
    useEffect(() => { latest.current = onSearch; });
    useEffect(() => {
        const text = new URLSearchParams(search).get('q');
        if (text) latest.current(text);
    }, [key, search]);
}
