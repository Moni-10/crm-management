import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, BetweenHorizontalStart, BetweenVerticalStart, Bold, BoxSelect, ClipboardPaste, Copy, CopyPlus, Files, Grid2x2X, Italic, Scissors, Trash2, Underline, Undo2 } from 'lucide-react';
import { copyRich } from './richText';
import { showToast } from '../../utils/helpers';

/**
 * Buttons for a sheet that is edited like a Word page (see richEditing.js).
 *   editor     - ref with the object attachRich() returned
 *   onChanged  - called after a button changed the sheet
 *   columns    - also show the buttons for table columns (price lists)
 *   getAll     - () => ({ html, text }) of the complete sheet, for "Copy all"
 */
export default function RichToolbar({ editor, onChanged, columns = false, getAll, canEdit = true }) {
    const run = (name) => () => {
        if (!editor.current?.command(name)) showToast(/Column|Row|move/.test(name) ? 'Click in the table on the sheet first' : 'Click on the text in the sheet first', 'error');
        else if (name !== 'selectAll') onChanged?.();
    };
    const copy = async (cut) => {
        const part = editor.current?.selected();
        if (!part) {
            showToast('Select the text on the sheet first', 'error');
            return;
        }
        await copyRich(part.html, part.text);
        if (cut) {
            editor.current.cut();
            onChanged?.();
        }
        showToast(cut ? 'Cut. Now paste it where you want it.' : 'Copied');
    };
    const paste = async () => {
        const position = editor.current?.caret() ?? null;
        if (position === null) {
            showToast('Click on the sheet where the text should go first', 'error');
            return;
        }
        try {
            const [item] = await navigator.clipboard.read();
            const read = async (type) => (item?.types.includes(type) ? (await item.getType(type)).text() : '');
            const [html, text] = [await read('text/html'), await read('text/plain')];
            // The browser may have asked for permission meanwhile, which takes the cursor out of the sheet.
            if (editor.current.caret() === null) editor.current.focusAt(position);
            editor.current.paste(html, text);
            onChanged?.();
        } catch {
            showToast('Click on the sheet and press Ctrl+V to paste', 'error');
        }
    };
    const copyAll = async () => {
        const all = getAll();
        await copyRich(all.html, all.text);
        showToast('The complete sheet is copied. Paste it in Word, WhatsApp or email.');
    };

    // Buttons must not take the cursor out of the sheet.
    const button = (label, Icon, onClick, text) => (
        <button key={label} type="button" className="rich-btn" onMouseDown={(e) => e.preventDefault()} onClick={onClick} title={label} aria-label={label}><Icon />{text && <span className="rich-word">{text}</span>}</button>
    );
    return (
        <div className="rich-bar" role="toolbar" aria-label="Edit the sheet">
            {canEdit && <>
                <span>
                    {button('Undo (Ctrl+Z)', Undo2, run('undo'))}
                    {button('Bold', Bold, run('bold'))}
                    {button('Italic', Italic, run('italic'))}
                    {button('Underline', Underline, run('underline'))}
                    <button type="button" className="rich-btn" onMouseDown={(e) => e.preventDefault()} onClick={run('larger')} title="Larger text" aria-label="Larger text">A+</button>
                    <button type="button" className="rich-btn" onMouseDown={(e) => e.preventDefault()} onClick={run('smaller')} title="Smaller text" aria-label="Smaller text">A-</button>
                    {button('Left', AlignLeft, run('justifyLeft'))}
                    {button('Centre', AlignCenter, run('justifyCenter'))}
                    {button('Right', AlignRight, run('justifyRight'))}
                </span>
                <span>
                    {button('Cut', Scissors, () => copy(true), 'Cut')}
                    {button('Copy', Copy, () => copy(false), 'Copy')}
                    {button('Paste', ClipboardPaste, paste, 'Paste')}
                    {button('Select everything (Ctrl+A)', BoxSelect, run('selectAll'), 'Select all')}
                </span>
                <span>
                    {button('Add a row below', BetweenHorizontalStart, run('addRow'), 'Row')}
                    {button('Copy the row', CopyPlus, run('copyRow'))}
                    {button('Move the row up', ArrowUp, run('moveUp'))}
                    {button('Move the row down', ArrowDown, run('moveDown'))}
                    {button('Delete the row', Trash2, run('deleteRow'))}
                    {columns && button('Add a column', BetweenVerticalStart, run('addColumn'), 'Column')}
                    {columns && button('Delete the column', Grid2x2X, run('deleteColumn'), 'Column')}
                </span>
            </>}
            <span>{button('Copy the complete sheet', Files, copyAll, 'Copy all')}</span>
        </div>
    );
}
