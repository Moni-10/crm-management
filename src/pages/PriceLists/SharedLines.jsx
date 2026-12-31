import { useState } from 'react';
import { Check, Loader2, Undo2 } from 'lucide-react';
import { priceListsApi } from '../../api';
import { Modal } from '../../components/ui';
import { changeInDollars, isDollar, placesFor, rateOf, withChange } from '../../utils/priceLines';

const AT_ONCE = 6;
async function inTurns(items, work) {
    const results = [];
    for (let i = 0; i < items.length; i += AT_ONCE) results.push(...await Promise.all(items.slice(i, i + AT_ONCE).map(work)));
    return results;
}

/**
 * Finds the other price lists where the changed lines are too. A change in rupees goes to the dollar lists in dollars.
 * -> [{ id, change, label, same, lists: [{ id, title, edit, at }] }], one entry for each tick box; `edit` is the change for that list
 */
export async function findShared(changes, others) {
    const full = await inTurns(others, (l) => priceListsApi.get(l.id));
    return changes.flatMap((change, n) => {
        const groups = new Map();
        for (const list of full) {
            if (!list) continue;
            const foreign = /dollar/i.test(list.priceSet || '') && !isDollar((change.from || change.to).value);
            const edit = foreign ? changeInDollars(change, rateOf(list)) : change;
            if (!edit) continue;
            for (const place of placesFor(edit, list.body)) {
                const set = list.priceSet || 'Other price lists';
                const label = change.from ? `${set}: now ${place.value}` : `${set}: ${list.category}`;
                const id = `${n}|${label}`;
                if (!groups.has(id)) groups.set(id, { id, change, label, same: place.same, lists: [] });
                groups.get(id).lists.push({ id: list.id, title: list.title, edit, at: place.at });
            }
        }
        return [...groups.values()].sort((a, b) => b.same - a.same || b.lists.length - a.lists.length);
    });
}

/** Makes the changes of these groups. -> { before: [{ id, body }] as the sheets were, error } */
export async function changeGroups(groups) {
    const before = [];
    const work = new Map(); // list id -> its changes
    groups.forEach((g) => g.lists.forEach((l) => work.set(l.id, [...(work.get(l.id) || []), l])));
    try {
        await inTurns([...work], async ([id, edits]) => {
            const { body } = await priceListsApi.get(id);
            await priceListsApi.update({ id, body: edits.reduce((text, { edit, at }) => withChange(edit, text, at), body) });
            before.push({ id, body });
        });
        return { before, error: '' };
    } catch (err) {
        return { before, error: `${err.message}. ${before.length} of ${work.size} price lists were changed.` };
    }
}

const countOf = (groups) => new Set(groups.flatMap((g) => g.lists.map((l) => l.id))).size;

/**
 * After saving: lists that had the same old price are changed already (`changed`: { groups, before, error }), with Undo.
 * `groups` are the lists where the item has another price, or a line is new: those are changed when ticked.
 */
export default function SharedLines({ changed, groups, onClose, onChanged }) {
    const [ticked, setTicked] = useState(() => new Set());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(changed.error);
    const [done, setDone] = useState(changed); // what was changed so far
    const left = groups.filter((g) => !done.groups.includes(g));
    const picked = left.filter((g) => ticked.has(g.id));
    const count = countOf(picked);
    const tick = (id) => setTicked((t) => { const next = new Set(t); if (!next.delete(id)) next.add(id); return next; });

    const apply = async () => {
        setBusy(true);
        const { before, error: problem } = await changeGroups(picked);
        const known = new Set(done.before.map((b) => b.id)); // Undo goes back to the first version
        setDone({ groups: problem ? done.groups : [...done.groups, ...picked], before: [...done.before, ...before.filter((b) => !known.has(b.id))] });
        setError(problem);
        if (before.length) onChanged();
        setBusy(false);
    };
    const undo = async () => {
        setBusy(true);
        try {
            await inTurns(done.before, ({ id, body }) => priceListsApi.update({ id, body }));
            onChanged();
            onClose();
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    const sections = (shown, box) => [...new Set(shown.map((g) => g.change))].map((change) => (
        <section key={change.to.text} className="shared-line">
            {change.from && <p className="was">{change.from.text}</p>}
            <p><strong>{change.to.text}</strong>{!change.from && ' (new line)'}</p>
            {shown.filter((g) => g.change === change).map(box)}
        </section>
    ));
    const total = done.before.length;
    return (
        <Modal title={total ? `Changed in ${total} other price list${total === 1 ? '' : 's'} too` : 'Change it in the other price lists too?'} onClose={onClose} footer={<>
            {total > 0 && <button type="button" className="btn" onClick={undo} disabled={busy}><Undo2 /> Undo</button>}
            {left.length > 0 && <button type="button" className="btn" onClick={apply} disabled={busy || !count}>{busy ? <Loader2 className="spin" /> : <Check />} Change in {count} more</button>}
            <button type="button" className="btn btn-primary" onClick={onClose} disabled={busy}>{total ? 'Done' : 'Only this one'}</button>
        </>}>
            {error && <div className="alert error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
            {sections(done.groups, (g) => <p key={g.id} className="done" title={g.lists.map((l) => l.title).join('\n')}><Check size={15} aria-hidden="true" /> {g.label.replace(': now ', ': was ')} <b>({g.lists.length})</b></p>)}
            {left.length > 0 && <>
                {total > 0 && <h3 className="shared-more">These have another price. Tick the ones to change as well.</h3>}
                {sections(left, (g) => (
                    <label key={g.id} title={g.lists.map((l) => l.title).join('\n')}>
                        <input type="checkbox" checked={ticked.has(g.id)} onChange={() => tick(g.id)} />
                        <span>{g.label}</span> <b>{g.lists.length}</b>
                    </label>
                ))}
            </>}
        </Modal>
    );
}
