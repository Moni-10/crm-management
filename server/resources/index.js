import { calls } from './calls.js';
import { cards } from './cards.js';
import { enquiries } from './enquiries.js';
import { events } from './events.js';
import { machines } from './machines.js';
import { parties } from './parties.js';
import { priceLists, quotationLibrary } from './quotation-library.js';
import { quotations } from './quotations.js';
import { salespersons } from './salespersons.js';
import { visits } from './visits.js';
import { websites } from './websites.js';

// URL segment -> resource. Order matters for backups: parents before children.
export const resources = { salespersons, parties, machines, quotations, events, calls, enquiries, visits, websites, cards, 'quotation-library': quotationLibrary, 'price-lists': priceLists };
