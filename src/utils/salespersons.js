// Salespersons to choose from: without the hidden ones, who no longer take work but keep their old records.
// keepId - someone already chosen on the record being edited stays in the list.
export const activeSalespersons = (list, keepId = '') => (list || []).filter((s) => !s.hidden || s.id === keepId);
