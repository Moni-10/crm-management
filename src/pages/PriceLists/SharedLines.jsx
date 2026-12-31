import { useCallback, useState } from 'react';
import { Check, Loader2, Undo2 } from 'lucide-react';
import { priceListsApi } from '../../api';
import { Modal } from '../../components/ui';
import { placeFor, withChange } from '../../utils/priceLines';

const AT_ONCE = 6;
async function inTurns(items, work) {
    const results = [];
    for (let i = 0; i < items.length; i += AT_ONCE) results.push(...await Promise.all(items.slice(i, i + AT_ONCE).map(work)));
    return results;
}

/**
 * Finds the other price lists where the changed lines are too.
 * -> [{ id, change, label, same, lists: [id] }], one entry for each tick box
 */
export async function findShared(changes, others) {
    const full = await inTurns(others, (l) => priceListsApi.get(l.id));
    return changes.flatMap((change, n) => {
        const groups = new Map();
        for (const list of full) {
            const place = list && placeFor(change, list.body);
            if (!place) continue;
            const set = list.priceSet || 'Other price lists';
            const label = change.from ? `${set}: now ${place.value}` : `${set}: ${list.category}`;
            const id = `${n}|${label}`;
            if (!groups.has(id)) groups.set(id, { id, change, label, same: place.same, lists: [] });
            groups.get(id).lists.push({ id: list.id, title: list.title });
        }
        return [...groups.values()].sort((a, b) => b.same - a.same || b.lists.length - a.lists.length);
    });
}

// After saving: the same line is on other price lists as well. Ticked groups get the change together.
export default function SharedLines({ groups, onClose, onChanged }) {
    const [ticked, setTicked] = useState(() => new Set(groups.filter((g) => g.same).map((g) => g.id)));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null); // the sheets as they were: [{ id, body }]
    const close = useCallback(() => onClose(), [onClose]);

    const changes = [...new Set(groups.map((g) => g.change))];
    const picked = groups.filter((g) => ticked.has(g.id));
    const count = new Set(picked.flatMap((g) => g.lists.map((l) => l.id))).size;
    const tick = (id) => setTicked((t) => { const next = new Set(t); if (!next.delete(id)) next.add(id); return next; });

    const apply = async () => {
        setBusy(true);
        setError('');
        const before = [];
        try {
            const work = new Map(); // list id -> changes
            picked.forEach((g) => g.lists.forEach((l) => work.set(l.id, [...(work.get(l.id) || []), g.change])));
            await inTurns([...work], async ([id, list]) => {
                const { body } = await priceListsApi.get(id);
                await priceListsApi.update({ id, body: list.reduce((text, change) => withChange(change, text), body) });
                before.push({ id, body });
            });
        } catch (err) {
            setError(`${err.message}. ${before.length} of ${count} price lists were changed.`);
        }
        if (before.length) { setDone(before); onChanged(); }
        setBusy(false);
    };
    const undo = async () => {
        setBusy(true);
        try {
            await inTurns(done, ({ id, body }) => priceListsApi.update({ id, body }));
            onChanged();
            onClose();
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <Modal title={done ? 'Changed in all of them' : 'Change it in the other price lists too?'} onClose={close} footer={done
            ? <><button type="button" className="btn" onClick={undo} disabled={busy}>{busy ? <Loader2 className="spin" /> : <Undo2 />} Undo</button><button type="button" className="btn btn-primary" onClick={onClose} disabled={busy}>Done</button></>
            : <><button type="button" className="btn" onClick={onClose} disabled={busy}>Only this one</button><button type="button" className="btn btn-primary" onClick={apply} disabled={busy || !count}>{busy ? <Loader2 className="spin" /> : <Check />} Change in {count} price list{count === 1 ? '' : 's'}</button></>}>
            {error && <div className="alert error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
            {done ? <p>{done.length} price list{done.length === 1 ? ' has' : 's have'} the new line now.</p> : changes.map((change) => (
                <section key={change.to.text} className="shared-line">
                    {change.from && <p className="was">{change.from.text}</p>}
                    <p><strong>{change.to.text}</strong>{!change.from && ' (new line)'}</p>
                    {groups.filter((g) => g.change === change).map((g) => (
                        <label key={g.id} title={g.lists.map((l) => l.title).join('\n')}>
                            <input type="checkbox" checked={ticked.has(g.id)} onChange={() => tick(g.id)} />
                            <span>{g.label}</span> <b>{g.lists.length}</b>
                        </label>
                    ))}
                </section>
            ))}
        </Modal>
    );
}
