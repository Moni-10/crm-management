import { cleanHtml, cleanRows, htmlToText, rowsToText } from './richText';

// Editing a whole sheet like a Word page: select over several lines, cut, copy, paste (also from Word and Excel),
// Enter for a new line, undo. Used by the free quotation format (rows: true) and the price lists.

const EMPTY_CELL = '<td><br></td>';
const EMPTY_ROW = `<tr>${EMPTY_CELL.repeat(3)}</tr>`;
const AMOUNT = /^(RS|USD|INR|₹|\$)?[\s.:]*-?\d[\d,. ]*(\/-)?$/i;

/**
 *   doc     - document of the sheet's iframe; its [data-rich] elements are edited
 *   rows    - the sheet is a table of No. | Particulars | Amount rows
 *   history - array kept by the page: earlier versions, for undo
 *   onDraw  - (html, caret) => void; the sheet must be drawn again with this content
 * Returns { html(), text(), changed(), command(name, value), focusAt(caret), paste(html, text) }.
 */
export function attachRich(doc, { rows = false, history, onDraw }) {
    const hosts = [...doc.querySelectorAll('[data-rich]')];
    const win = doc.defaultView;
    const boxOf = (host) => (rows ? host.querySelector('.ftb') : host);
    const clean = rows ? cleanRows : cleanHtml;
    const html = () => hosts.map((host) => clean(boxOf(host).innerHTML)).join('');
    const start = html();
    let touched = 0;

    const selection = () => doc.getSelection();
    const range = () => {
        const s = selection();
        const r = s.rangeCount && hosts.some((h) => h.contains(s.getRangeAt(0).commonAncestorContainer)) ? s.getRangeAt(0) : null;
        if (!r || !rows || r.collapsed || (rowOf(r.startContainer) && rowOf(r.endContainer))) return r;
        // "Select all" and dragging past the last line end outside the rows: from the first cell to the last one instead.
        const inside = hosts.flatMap((h) => [...boxOf(h).children]).filter((row) => r.intersectsNode(row));
        if (!inside.length) return r;
        const whole = r.cloneRange();
        if (!rowOf(r.startContainer)) whole.setStart(inside[0].firstElementChild, 0);
        if (!rowOf(r.endContainer)) whole.setEnd(inside.at(-1).lastElementChild, inside.at(-1).lastElementChild.childNodes.length);
        return whole;
    };
    const elementAt = (node) => (node?.nodeType === 1 ? node : node?.parentElement);
    // The rows and cells of the sheet itself, not those of a table inside a cell.
    const rowOf = (node) => {
        let row = elementAt(node)?.closest('tr');
        while (row && row.parentElement && !row.parentElement.classList.contains('ftb')) row = row.parentElement.closest('tr');
        return row || null;
    };
    const cellOf = (node) => {
        const row = rowOf(node);
        return row ? [...row.children].find((cell) => cell.contains(node)) || null : null;
    };
    const placeCaret = (node, atEnd = false) => {
        const r = doc.createRange();
        r.selectNodeContents(node);
        r.collapse(!atEnd);
        selection().removeAllRanges();
        selection().addRange(r);
    };

    // Caret as a number of characters from the start of the sheet: survives drawing the sheet again.
    const caret = () => {
        const r = range();
        if (!r) return null;
        const before = doc.createRange();
        let count = 0;
        for (const host of hosts) {
            before.selectNodeContents(host);
            if (host.contains(r.startContainer)) {
                before.setEnd(r.startContainer, r.startOffset);
                return count + before.toString().length;
            }
            count += before.toString().length;
        }
        return null;
    };
    const focusAt = (position) => {
        let left = position;
        for (const host of hosts) {
            const walker = doc.createTreeWalker(host, 4 /* texts */);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                if (left <= node.length) {
                    host.focus({ preventScroll: true });
                    selection().collapse(node, left);
                    return;
                }
                left -= node.length;
            }
        }
    };

    const remember = (now = false) => {
        const time = Date.now();
        if (!now && time - touched < 900) {
            touched = time;
            return;
        }
        touched = time;
        const current = html();
        if (history.at(-1)?.html !== current) history.push({ html: current, caret: caret() ?? 0 });
        if (history.length > 100) history.shift();
    };
    const undo = () => {
        const current = html();
        while (history.length && history.at(-1).html === current) history.pop();
        const last = history.pop();
        if (last) onDraw(last.html, last.caret);
    };

    // The page is full: draw it again, so that the text goes on on the next sheet.
    let timer = 0;
    const afterChange = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (rows && doc.defaultView && hosts.some((h) => h.scrollHeight > h.clientHeight + 2)) onDraw(html(), caret());
        }, 500);
    };

    const rowsFromHtml = (markup) => {
        const holder = doc.createElement('tbody');
        holder.innerHTML = cleanRows(markup);
        return [...holder.children].filter((r) => r.nodeName === 'TR');
    };
    // Any table row -> a row of this sheet.
    const fitRow = (row) => {
        const cells = [...row.children];
        if (row.classList.contains('wide') || (cells.length === 3 && !row.querySelector('[colspan]'))) return row;
        if (cells.length === 1) return rowsFromHtml(`<tr>${EMPTY_CELL}<td>${cells[0].innerHTML}</td>${EMPTY_CELL}</tr>`)[0];
        if (cells.length === 2) {
            const money = AMOUNT.test(cells[1].textContent.trim());
            return rowsFromHtml(money ? `<tr>${EMPTY_CELL}<td>${cells[0].innerHTML}</td><td>${cells[1].innerHTML}</td></tr>` : `<tr><td>${cells[0].innerHTML}</td><td>${cells[1].innerHTML}</td>${EMPTY_CELL}</tr>`)[0];
        }
        return rowsFromHtml(`<tr class="wide"><td colspan="3"><table class="spec"><tbody>${row.outerHTML}</tbody></table></td></tr>`)[0];
    };
    const insertRows = (list, replaceEmpty = true) => {
        const at = rowOf(range()?.startContainer) || boxOf(hosts[0]).lastElementChild;
        if (!list.length) return;
        if (!at) boxOf(hosts[0]).append(...list);
        else at.after(...list);
        if (at && replaceEmpty && !at.textContent.trim() && !at.querySelector('img')) at.remove();
        placeCaret(list.at(-1).children[1] || list.at(-1).children[0], true);
    };

    // Deletes what is selected. Over several rows, the rows in between go and what is left of the two ends stays.
    const deleteSelection = () => {
        const r = range();
        if (!r || r.collapsed) return;
        const first = rowOf(r.startContainer);
        const last = rowOf(r.endContainer);
        if (!rows || !first || first === last) {
            if (rows && first && cellOf(r.startContainer) !== cellOf(r.endContainer)) {
                [...first.children].forEach((cell) => {
                    if (!r.intersectsNode(cell)) return;
                    const part = doc.createRange();
                    part.selectNodeContents(cell);
                    if (cell.contains(r.startContainer)) part.setStart(r.startContainer, r.startOffset);
                    if (cell.contains(r.endContainer)) part.setEnd(r.endContainer, r.endOffset);
                    part.deleteContents();
                    if (!cell.childNodes.length) cell.innerHTML = '<br>';
                });
                placeCaret(first.children[1] || first.children[0]);
            } else doc.execCommand('delete');
            return;
        }
        const all = hosts.flatMap((h) => [...boxOf(h).children]);
        const whole = all.slice(all.indexOf(first), all.indexOf(last) + 1);
        const keep = doc.createRange();
        keep.selectNodeContents(first);
        keep.setEnd(r.startContainer, r.startOffset);
        const startsAtBeginning = !keep.toString().trim();
        keep.selectNodeContents(last);
        keep.setStart(r.endContainer, r.endOffset);
        const endsAtEnd = !keep.toString().trim();
        const removeStart = startsAtBeginning ? 0 : 1;
        const removeEnd = endsAtEnd ? whole.length : whole.length - 1;
        const cut = (row, from, node, offset) => [...row.children].forEach((cell) => {
            const part = doc.createRange();
            part.selectNodeContents(cell);
            if (cell.contains(node)) part[from ? 'setStart' : 'setEnd'](node, offset);
            else {
                const after = Boolean(node.compareDocumentPosition(cell) & 4);
                if (after !== from) return;
            }
            part.deleteContents();
            if (!cell.childNodes.length) cell.innerHTML = '<br>';
        });
        if (!startsAtBeginning) cut(first, true, r.startContainer, r.startOffset);
        if (!endsAtEnd) cut(last, false, r.endContainer, r.endOffset);
        let target = startsAtBeginning ? (endsAtEnd ? whole.at(-1).nextElementSibling || first.previousElementSibling : last) : first;
        whole.slice(removeStart, removeEnd).forEach((row) => row.remove());
        if (!target) {
            boxOf(hosts[0]).innerHTML = EMPTY_ROW;
            target = boxOf(hosts[0]).firstElementChild;
        }
        placeCaret(target.children[1] || target.children[0], !startsAtBeginning);
    };

    // Enter: the text behind the cursor goes to a new row, so that amounts stay beside their own line.
    const newRow = () => {
        deleteSelection();
        const r = range();
        const cell = cellOf(r?.startContainer);
        if (!cell) return;
        const row = cell.parentElement;
        const next = row.cloneNode(false);
        next.classList.remove('gap');
        const index = [...row.children].indexOf(cell);
        const tail = doc.createRange();
        tail.selectNodeContents(cell);
        tail.setStart(r.startContainer, r.startOffset);
        const rest = tail.extractContents();
        for (const old of row.children) {
            const copy = old.cloneNode(false);
            if (old === cell && rest.textContent.trim()) copy.append(rest);
            else copy.innerHTML = '<br>';
            next.append(copy);
        }
        if (!cell.textContent && !cell.querySelector('img, br')) cell.innerHTML = '<br>';
        row.after(next);
        placeCaret(next.children[index]);
    };
    // Backspace at the start of a line joins it with the line above.
    const joinAbove = () => {
        const r = range();
        const cell = cellOf(r?.startContainer);
        if (!cell || !r.collapsed) return false;
        const before = doc.createRange();
        before.selectNodeContents(cell);
        before.setEnd(r.startContainer, r.startOffset);
        const row = cell.parentElement;
        const above = row.previousElementSibling;
        if (before.toString() || !above) return false;
        const others = [...row.children].filter((c) => c !== cell).some((c) => c.textContent.trim());
        if (others) return false;
        remember(true);
        const target = above.children[Math.min([...row.children].indexOf(cell), above.children.length - 1)];
        if (cell.textContent.trim() || cell.querySelector('img')) {
            if (!target.textContent.trim()) target.innerHTML = '';
            const mark = doc.createTextNode('\u200b');
            target.append(mark, ...cell.childNodes);
            row.remove();
            above.classList.remove('gap');
            selection().collapse(mark, 1);
        } else {
            row.remove();
            placeCaret(target, true);
        }
        return true;
    };

    // What is selected, as clean HTML and text. Without a selection: null.
    const selected = () => {
        const r = range();
        if (!r || r.collapsed) return null;
        const holder = doc.createElement('div');
        holder.append(r.cloneContents());
        const inner = rows && rowOf(r.startContainer) !== rowOf(r.endContainer);
        if (inner || (rows && cellOf(r.startContainer) !== cellOf(r.endContainer))) {
            const list = inner ? [...holder.querySelectorAll('tr')].filter((row) => !row.parentElement.closest('tr')) : [Object.assign(doc.createElement('tr'), { innerHTML: holder.innerHTML })];
            // The first row starts at the selected cell: fill up the columns before it.
            if (inner) while (list[0] && !list[0].classList.contains('wide') && list[0].children.length < 3) list[0].prepend(doc.createElement('td'));
            const body = cleanRows(list.map((row) => { while (!row.classList.contains('wide') && row.children.length < 3) row.append(doc.createElement('td')); return row.outerHTML; }).join(''));
            return { html: `<table>${body}</table>`, text: rowsToText(body) };
        }
        const markup = cleanHtml(holder.innerHTML);
        return { html: markup, text: htmlToText(markup) };
    };

    const paste = (markup, text) => {
        if (!range()) return;
        remember(true);
        deleteSelection();
        const holder = doc.createElement('div');
        holder.innerHTML = cleanHtml(markup, { pasted: true });
        const table = holder.querySelector('table');
        if (rows && table) {
            // Text before or after the table comes along, in its own rows.
            const list = [];
            const walk = (node) => node.childNodes.forEach((child) => {
                if (child.nodeName === 'TABLE') [...child.querySelectorAll('tr')].filter((row) => row.closest('table') === child).forEach((row) => list.push(fitRow(row)));
                else if (child.nodeType === 1 && child.querySelector('table')) walk(child);
                else if (child.textContent.trim()) list.push(...rowsFromHtml(`<tr>${EMPTY_CELL}<td>${child.outerHTML || cleanHtml(child.data)}</td>${EMPTY_CELL}</tr>`));
            });
            walk(holder);
            insertRows(list);
        } else if (rows) {
            const blocks = holder.querySelectorAll('p, div').length
                ? [...holder.querySelectorAll('p, div')].filter((b) => !b.querySelector('p, div')).map((b) => b.innerHTML)
                : holder.innerHTML.trim() ? holder.innerHTML.split('<br>') : String(text || '').replace(/\r/g, '').replace(/\n$/, '').split('\n').map((line) => cleanHtml(line.replace(/&/g, '&amp;').replace(/</g, '&lt;')));
            doc.execCommand('insertHTML', false, blocks[0] || '');
            const list = blocks.slice(1).map((line) => {
                const [, left, money] = /^(.*)\t([^\t]*)$/.exec(line) || [];
                const amount = money && AMOUNT.test(money.trim()) ? money.trim() : '';
                return rowsFromHtml(`<tr>${EMPTY_CELL}<td>${(amount ? left : line) || '<br>'}</td><td>${amount || '<br>'}</td></tr>`)[0];
            });
            insertRows(list, false);
        } else if (holder.innerHTML.trim()) doc.execCommand('insertHTML', false, holder.innerHTML);
        else doc.execCommand('insertText', false, text || '');
        afterChange();
    };

    const selectedRows = () => {
        const r = range();
        if (!r) return [];
        const all = hosts.flatMap((h) => [...boxOf(h).children]);
        const a = all.indexOf(rowOf(r.startContainer));
        const b = all.indexOf(rowOf(r.endContainer));
        return a < 0 ? [] : all.slice(a, Math.max(a, b) + 1);
    };
    const tableRow = () => elementAt(range()?.startContainer)?.closest('tr');

    const actions = {
        undo,
        selectAll: () => {
            const host = hosts.find((h) => h.contains(range()?.startContainer || null)) || hosts[0];
            host.focus({ preventScroll: true });
            const r = doc.createRange();
            r.selectNodeContents(boxOf(host));
            selection().removeAllRanges();
            selection().addRange(r);
        },
        addRow: () => {
            if (rows) {
                insertRows(rowsFromHtml(EMPTY_ROW), false);
                return;
            }
            const row = tableRow();
            if (!row) {
                doc.execCommand('insertParagraph');
                return;
            }
            const next = row.cloneNode(true);
            [...next.children].forEach((cell) => { cell.innerHTML = '<br>'; });
            row.after(next);
            placeCaret(next.children[0]);
        },
        copyRow: () => {
            const list = rows ? selectedRows() : [tableRow()].filter(Boolean);
            if (list.length) list.at(-1).after(...list.map((row) => row.cloneNode(true)));
        },
        deleteRow: () => {
            const list = rows ? selectedRows() : [tableRow()].filter(Boolean);
            if (!list.length) return;
            const next = list.at(-1).nextElementSibling || list[0].previousElementSibling;
            list.forEach((row) => row.remove());
            if (next) placeCaret(next.children[1] || next.children[0]);
            else if (rows) boxOf(hosts[0]).innerHTML = EMPTY_ROW;
        },
        moveUp: () => {
            const list = rows ? selectedRows() : [tableRow()].filter(Boolean);
            const above = list[0]?.previousElementSibling;
            if (above) list.at(-1).after(above); // the neighbour moves, so that the selection stays
        },
        moveDown: () => {
            const list = rows ? selectedRows() : [tableRow()].filter(Boolean);
            const below = list.at(-1)?.nextElementSibling;
            if (below) list[0].before(below);
        },
        // Price lists only: columns of the table with the cursor. Joined cells keep their place.
        addColumn: () => changeColumn(true),
        deleteColumn: () => changeColumn(false),
        larger: () => resize(1.15),
        smaller: () => resize(1 / 1.15)
    };
    const changeColumn = (add) => {
        const cell = elementAt(range()?.startContainer)?.closest('td');
        const table = cell?.closest('table');
        if (!table) return;
        const startOf = (td) => [...td.parentElement.children].slice(0, td.cellIndex).reduce((n, x) => n + x.colSpan, 0);
        const column = startOf(cell);
        table.querySelector('colgroup')?.remove();
        let next = null;
        [...table.rows].forEach((row) => {
            const target = [...row.children].find((td) => startOf(td) <= column && column < startOf(td) + td.colSpan);
            if (!target) return;
            if (target.colSpan > 1) target.colSpan += add ? 1 : -1;
            else if (add) {
                const copy = target.cloneNode(false);
                copy.innerHTML = '<br>';
                target.after(copy);
                if (row === cell.parentElement) next = copy;
            } else {
                if (row === cell.parentElement) next = target.nextElementSibling || target.previousElementSibling;
                target.remove();
            }
        });
        if (next) placeCaret(next); // in the new column, so that the next button works on that one
    };
    const resize = (factor) => {
        const r = range();
        if (!r || r.collapsed) return;
        // Every piece of text gets its own size times the factor, so that larger and smaller words keep their proportion.
        const walker = doc.createTreeWalker(elementAt(r.commonAncestorContainer), 4 /* texts */);
        const texts = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) if (r.intersectsNode(node)) texts.push(node);
        const { startContainer, startOffset, endContainer, endOffset } = r;
        const changed = texts.map((node) => {
            let part = node;
            if (node === endContainer && endOffset < node.length) part.splitText(endOffset);
            if (node === startContainer && startOffset > 0) part = part.splitText(startOffset);
            if (!part.data.trim()) return null;
            const parent = part.parentElement;
            const size = parseFloat(parent.style.fontSize);
            if (parent.nodeName === 'SPAN' && parent.childNodes.length === 1 && parent.style.fontSize.endsWith('em')) {
                parent.style.fontSize = `${Math.min(4, Math.max(0.4, size * factor)).toFixed(2)}em`;
                return parent;
            }
            const span = doc.createElement('span');
            span.style.fontSize = `${factor.toFixed(2)}em`;
            part.replaceWith(span);
            span.append(part);
            return span;
        }).filter(Boolean);
        // The text stays selected, so that the button can be pressed again.
        if (changed.length) {
            const again = doc.createRange();
            again.setStart(changed[0], 0);
            again.setEnd(changed.at(-1), changed.at(-1).childNodes.length);
            selection().removeAllRanges();
            selection().addRange(again);
        }
    };

    // With only the cursor in a cell or line, the text buttons work on all of that cell or line.
    const TEXT_BUTTONS = ['bold', 'italic', 'underline', 'larger', 'smaller'];
    const wholeBlock = () => {
        const r = range();
        const block = r.collapsed && (rows ? cellOf(r.startContainer) : elementAt(r.startContainer)?.closest('td, p, h1, div:not([data-rich])'));
        if (!block || !block.textContent.trim()) return;
        const all = doc.createRange();
        all.selectNodeContents(block);
        selection().removeAllRanges();
        selection().addRange(all);
    };

    const command = (name, value) => {
        if (!range() && !['undo', 'selectAll'].includes(name)) return false;
        if (!rows && /Column$/.test(name) && !elementAt(range().startContainer)?.closest('td')) return false;
        if (!rows && /^(copyRow|deleteRow|move)/.test(name) && !tableRow()) return false;
        if (TEXT_BUTTONS.includes(name)) wholeBlock();
        if (name === 'undo') {
            undo();
            return true;
        }
        if (name !== 'selectAll') remember(true);
        if (actions[name]) actions[name]();
        else {
            doc.execCommand('styleWithCSS', false, true);
            doc.execCommand(name, false, value);
        }
        afterChange();
        return true;
    };

    const inHost = (event) => event.target.closest?.('[data-rich]');
    doc.execCommand('defaultParagraphSeparator', false, 'div');
    doc.addEventListener('beforeinput', (event) => { if (inHost(event)) remember(event.inputType !== 'insertText'); });
    doc.addEventListener('input', (event) => { if (inHost(event)) afterChange(); });
    doc.addEventListener('keydown', (event) => {
        if (!inHost(event)) return;
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && !event.altKey) {
            if (key === 'z') { event.preventDefault(); undo(); }
            if (key === 'a') { event.preventDefault(); actions.selectAll(); }
            // The sheet is a page of its own: the CRM page around it gets Ctrl+S, and saves when it can.
            if (key === 's' && !window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true }))) event.preventDefault();
            return;
        }
        if (!rows) return;
        const several = range() && !range().collapsed && rowOf(range().startContainer) !== rowOf(range().endContainer);
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            remember(true);
            newRow();
            afterChange();
        } else if ((event.key === 'Backspace' || event.key === 'Delete') && range() && !range().collapsed) {
            if (!several && cellOf(range().startContainer) === cellOf(range().endContainer)) return;
            event.preventDefault();
            remember(true);
            deleteSelection();
        } else if (event.key === 'Backspace') {
            if (joinAbove()) event.preventDefault();
        } else if (event.key === 'Tab') {
            const cell = cellOf(range()?.startContainer);
            if (!cell) return;
            event.preventDefault();
            const cells = hosts.flatMap((h) => [...boxOf(h).children]).flatMap((row) => [...row.children]);
            const next = cells[cells.indexOf(cell) + (event.shiftKey ? -1 : 1)];
            if (next) placeCaret(next, true);
        } else if (several && event.key.length === 1) deleteSelection(); // typing replaces the selected lines
    });
    const toClipboard = (event, cut) => {
        if (!inHost(event)) return;
        const part = selected();
        if (!part) return;
        event.preventDefault();
        event.clipboardData.setData('text/html', part.html);
        event.clipboardData.setData('text/plain', part.text);
        if (cut) {
            remember(true);
            deleteSelection();
        }
    };
    doc.addEventListener('copy', (event) => toClipboard(event, false));
    doc.addEventListener('cut', (event) => toClipboard(event, true));
    doc.addEventListener('paste', (event) => {
        if (!inHost(event)) return;
        event.preventDefault();
        paste(event.clipboardData.getData('text/html'), event.clipboardData.getData('text/plain'));
    });
    doc.addEventListener('dragstart', (event) => { if (inHost(event)) event.preventDefault(); }); // a dragged text would lose its row
    win.addEventListener('pagehide', () => clearTimeout(timer));

    // The toolbar also cuts, copies and pastes in the plain texts around the table (customer, number, date: sheetEditing.js).
    const plain = () => doc.activeElement?.closest('[data-k]');
    const plainSelected = () => {
        const text = selection().toString();
        return text.trim() ? { html: text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'), text } : null;
    };
    const plainCommand = (name) => {
        if (name === 'selectAll') selection().selectAllChildren(plain());
        else if (name === 'undo') doc.execCommand('undo');
        else return false;
        return true;
    };
    const plainPaste = (text) => doc.execCommand('insertText', false, 'm' in plain().dataset ? text.trim() : text.replace(/\s+/g, ' ').trim());

    return {
        html, focusAt,
        command: (name, value) => (plain() ? plainCommand(name) : command(name, value)),
        paste: (pastedHtml, text) => (plain() ? plainPaste(text) : paste(pastedHtml, text)),
        selected: () => (plain() ? plainSelected() : selected()),
        caret: () => (plain() ? 0 : caret()),
        remember: () => remember(true),
        text: () => (rows ? rowsToText(html()) : htmlToText(html())),
        changed: () => html() !== start,
        cut: () => {
            if (plain()) {
                doc.execCommand('delete');
                return;
            }
            remember(true);
            deleteSelection();
        }
    };
}
