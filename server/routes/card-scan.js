import Anthropic from '@anthropic-ai/sdk';
import { Router } from 'express';
import { requirePermission } from '../auth/middleware.js';
import { HttpError } from '../lib/mapping.js';

const router = Router();

// Reads ANTHROPIC_API_KEY from .env. Created on first use so the rest of the app runs without a key.
let client;
const getClient = () => {
    if (!process.env.ANTHROPIC_API_KEY) {
        throw new HttpError(503, 'Card reading is not set up: add ANTHROPIC_API_KEY to the server .env file and restart the server');
    }
    client ??= new Anthropic();
    return client;
};

const KINDS = ['phone', 'email', 'website', 'address', 'text'];

// Cards differ, so the details are a free list rather than fixed fields. kind lets the page make links.
const CARD_SCHEMA = {
    type: 'object',
    properties: {
        name: { type: 'string', description: 'Main person name, in normal capitalisation (e.g. "Uday Goyal"). Empty if the card shows no person.' },
        company: { type: 'string', description: 'Main company or business name. Empty if none.' },
        details: {
            type: 'array',
            description: 'Every other piece of information on the card, in reading order',
            items: {
                type: 'object',
                properties: {
                    label: { type: 'string', description: 'Short English label, e.g. Designation, Mobile, Office phone, Email, Website, Address, GSTIN, Products, Branch, Instagram' },
                    value: { type: 'string', description: 'The text as printed' },
                    kind: { type: 'string', enum: KINDS, description: 'phone for any phone/mobile/WhatsApp/landline number (one number per entry), email, website, address for a postal address, text for anything else' }
                },
                required: ['label', 'value', 'kind'],
                additionalProperties: false
            }
        }
    },
    required: ['name', 'company', 'details'],
    additionalProperties: false
};

const PROMPT = `These are photos (or PDF scans) of the front and (if given) back of one visiting card. Cards differ: show the card exactly as it is printed.
In details, give every line of text on the card as its own entry, in the order it appears (front first, then back), copied exactly as printed, with label as an empty string. Set kind to phone, email, website or address when the line is one, else text.
Copy phone numbers, emails and websites exactly: check every digit and letter. Text in Hindi or another language: give it as printed. Leave out logos and decorative marks.
Also give the main person's name and the company name (empty string if the card shows none).`;

// "data:image/jpeg;base64,...." -> an image block; "data:application/pdf;base64,..." -> a document block
function imageBlock(dataUrl) {
    const match = /^data:(image\/(?:jpeg|png|webp|gif)|application\/pdf);base64,(.+)$/.exec(String(dataUrl || ''));
    if (!match) throw new HttpError(400, 'The card must be a JPEG, PNG or WebP image, or a PDF');
    const type = match[1] === 'application/pdf' ? 'document' : 'image';
    return { type, source: { type: 'base64', media_type: match[1], data: match[2] } };
}

// POST /api/cards/scan  { front, back? } (image data URLs) -> the details read from the card
router.post('/scan', requirePermission('cards', 'add'), async (req, res, next) => {
    try {
        const { front, back } = req.body || {};
        if (!front) throw new HttpError(400, 'Upload the front of the card');
        const images = [front, back].filter(Boolean).map(imageBlock);

        let response;
        try {
            response = await getClient().beta.messages.create({
                model: 'claude-opus-5-5',
                max_tokens: 16000,
                betas: ['server-side-fallback-2026-07-01'],
                fallbacks: 'default',
                output_config: { effort: 'medium', format: { type: 'json_schema', schema: CARD_SCHEMA } },
                messages: [{ role: 'user', content: [...images, { type: 'text', text: PROMPT }] }]
            });
        } catch (error) {
            if (error instanceof Anthropic.AuthenticationError) throw new HttpError(503, 'The ANTHROPIC_API_KEY in .env is not valid');
            if (error instanceof Anthropic.RateLimitError) throw new HttpError(429, 'Too many cards read at once. Wait a minute and try again');
            if (error instanceof Anthropic.APIError) {
                console.error('Card scan failed:', error.status, error.message);
                throw new HttpError(502, 'Could not read the card right now. Try again, or fill in the details by hand');
            }
            throw error;
        }

        if (response.stop_reason === 'refusal') throw new HttpError(422, 'This image could not be read as a visiting card');
        const output = response.content.find((block) => block.type === 'text');
        if (!output) throw new HttpError(502, 'Could not read the card. Try a clearer photo');

        const card = JSON.parse(output.text);
        res.json({
            name: card.name.trim(),
            company: card.company.trim(),
            details: card.details.filter((d) => d.value.trim()).map((d) => ({ label: d.label.trim(), value: d.value.trim(), kind: KINDS.includes(d.kind) ? d.kind : 'text' }))
        });
    } catch (error) {
        next(error);
    }
});

export default router;
