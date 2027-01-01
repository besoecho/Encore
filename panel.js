import { activeText, blankCard, blankStage, maxImportBytes, prepareStory, promptFor, removeStage } from './core.js';
import { theme } from './theme.js';

function el(tag, cls = '', value = '') {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = value;
    return node;
}
function button(label, action, cls = '', name = '') {
    const node = el('button', cls, label);
    node.type = 'button';
    if (name) node.setAttribute('aria-label', name);
    node.onclick = action;
    return node;
}
function toggle(label, checked, change) {
    const node = button('', change, 'switch', label);
    node.setAttribute('role', 'switch');
    node.setAttribute('aria-checked', String(checked));
    node.append(el('span'));
    return node;
}
function field(obj, key, hint, rows, update) {
    const node = el(rows ? 'textarea' : 'input');
    if (rows) node.rows = rows;
    node.placeholder = hint;
    node.setAttribute('aria-label', hint);
    node.value = obj[key];
    node.oninput = () => {
        obj[key] = node.value;
        update?.();
    };
    return node;
}
const spacer = () => el('span', 'grow');
const titleOf = card => card.title.trim() || '未命名剧情';

export function createPanel() {
    const host = el('div');
    host.id = 'encore-plot-host';
    const root = host.attachShadow({ mode: 'open' });
    const box = el('dialog');
    box.setAttribute('aria-labelledby', 'encore-heading');
    const head = el('header'), body = el('main'), foot = el('footer'), message = el('div', 'error');
    message.setAttribute('role', 'alert');
    box.append(head, body, message, foot);
    root.append(el('style', '', theme), box);
    document.body.append(host);

    let cards, save, draft, draftIndex, busy = false, revision = 0, back;
    const viewport = window.visualViewport;
    function fit() {
        if (viewport) box.style.setProperty('--visual', Math.max(140, viewport.height - 16) + 'px');
    }
    function reset() {
        revision++;
        busy = false;
        draft = save = cards = back = null;
        box.inert = false;
        if (box.open) box.close();
        viewport?.removeEventListener('resize', fit);
    }
    function page(title, previous, action) {
        back = previous;
        const heading = el('h2', 'grow cut', title);
        heading.id = 'encore-heading';
        head.replaceChildren();
        if (previous) head.append(button('‹', previous, 'icon', '返回'));
        else head.append(el('span', '', '🎬'));
        head.append(heading);
        if (action) head.append(action);
        else head.append(button('×', reset, 'icon', '关闭'));
        body.replaceChildren();
        body.scrollTop = 0;
        foot.replaceChildren();
        foot.style.display = 'none';
        message.textContent = '';
        if (!box.open) {
            fit();
            viewport?.addEventListener('resize', fit);
            box.showModal();
        }
    }
    function footer(...children) {
        foot.style.display = '';
        foot.replaceChildren(...children);
    }
    box.addEventListener('cancel', e => {
        e.preventDefault();
        if (!busy) (back || reset)();
    });
    box.addEventListener('keydown', e => e.stopPropagation());

    async function commit(next) {
        if (busy) return;
        const token = revision;
        busy = box.inert = true;
        try {
            await save(next);
            if (revision !== token) return;
            cards = next;
            home();
        } catch (err) {
            if (revision === token) message.textContent = err.message;
        } finally {
            if (revision === token) busy = box.inert = false;
        }
    }
    function previewImport(card) {
        page('导入剧情', home);
        const top = el('div', 'row');
        top.append(el('b', 'grow cut', card.title), el('span', 'badge', '共 ' + card.stages.length + ' 个阶段'));
        const detail = el('details');
        detail.append(el('summary', '', '查看第一阶段正文'), el('pre', '', card.stages[0].text));
        body.append(top, detail, el('small', '', '添加到当前聊天。启用后从第一阶段开始，其他卡片保持原样。'));
        const add = enabled => commit([{ ...card, enabled }, ...cards]);
        footer(button('取消', home, 'muted'), spacer(), button('仅导入', () => add(false), 'soft'),
            button('导入并启用', () => add(true), 'primary'));
    }
    function importer() {
        const input = el('input');
        input.type = 'file';
        input.style.display = 'none';
        input.accept = '.json,application/json';
        const choose = button('导入', () => {
            message.textContent = '';
            input.value = '';
            input.click();
        }, 'soft');
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file || !input.isConnected || !box.open || busy) return;
            const token = revision;
            const stillHere = () => token === revision && input.isConnected && box.open;
            if (file.size > maxImportBytes) {
                message.textContent = '剧情包太大，请选择不超过 1 MB 的文件。';
                return;
            }
            choose.disabled = true;
            choose.textContent = '读取中';
            try {
                const source = await file.text();
                if (stillHere() && !busy) previewImport(prepareStory(source, cards));
            } catch (err) {
                if (stillHere()) message.textContent = err instanceof DOMException ? '读取失败，请重新选择本机文件。' : err.message;
            } finally {
                choose.disabled = false;
                choose.textContent = '导入';
            }
        };
        return [input, choose];
    }
    function home() {
        draft = null;
        page('好戏在后头');
        const tools = el('div', 'tools');
        const count = cards.filter(activeText).length;
        tools.append(el('small', 'grow cut', '已开启 ' + count + ' / ' + cards.length), ...importer(),
            button('＋ 新建剧情', () => edit(-1), 'soft'));
        body.append(tools);
        if (!cards.length) {
            const empty = el('div', 'empty');
            empty.append(el('b', '', '下一幕，你来定。'), el('small', '', '只发送开启卡片的当前阶段正文。'));
            body.append(empty);
            return;
        }
        cards.forEach((card, i) => {
            const title = titleOf(card);
            const row = el('div', 'row card');
            const open = button('', () => edit(i), 'grow', '编辑 ' + title);
            open.append(el('span', 'grow cut', title), el('small', '', '第 ' + (card.current + 1) + '/' + card.stages.length + ' 阶段'));
            row.append(open, toggle('启用 ' + title, card.enabled, () => {
                const updated = { ...card, enabled: !card.enabled };
                if (updated.enabled && !activeText(updated)) {
                    edit(i);
                    message.textContent = '请填写当前阶段正文，再开启卡片。';
                    return;
                }
                commit(cards.map((item, j) => i === j ? updated : item));
            }));
            body.append(row);
        });
        footer(el('small', 'grow', '仅注入当前阶段正文'), button('查看注入', () => {
            page('注入预览', home);
            body.append(el('pre', '', promptFor(cards) || '当前没有注入内容。'));
        }, 'soft'));
    }
    function discard() {
        const before = draftIndex === -1 ? blankCard() : cards[draftIndex];
        if (JSON.stringify(before) === JSON.stringify(draft) || confirm('放弃未保存的改动？')) home();
    }
    function edit(index) {
        draftIndex = index;
        draft = index === -1 ? blankCard() : structuredClone(cards[index]);
        const enabled = toggle('启用剧情', draft.enabled, () => {
            draft.enabled = !draft.enabled;
            enabled.setAttribute('aria-checked', String(draft.enabled));
        });
        const controls = el('div', 'row');
        controls.append(el('small', '', '启用'), enabled);
        page(index < 0 ? '新建剧情' : '编辑剧情', discard, controls);
        const outline = el('details');
        const summary = el('summary');
        summary.append(el('span', 'grow', '整体剧情'), el('small', '', '仅自己看'));
        outline.append(summary, field(draft, 'outline', '写下完整构思或结局（选填）', 3));
        const stages = el('div');
        const add = button('＋ 添加阶段', () => {
            draft.stages.push(blankStage());
            drawStages(draft.stages.length - 1);
        }, 'add');
        body.append(field(draft, 'title', '剧情名称', 0), outline, stages, add);

        function drawStages(openIndex, reveal = true) {
            stages.replaceChildren();
            draft.stages.forEach((stage, i) => {
                const current = draft.current === i;
                const item = el('details', 'stage');
                item.open = i === openIndex;
                const label = el('summary');
                const name = el('span', 'cut grow', stage.name);
                label.append(el('span', '', '阶段 ' + (i + 1)), name);
                if (current) label.append(el('span', 'badge', '当前'));
                const tools = el('div', 'tools');
                if (current) tools.append(el('small', '', '开启后仅发送这一段正文'));
                else tools.append(button('设为当前', () => {
                    draft.current = i;
                    message.textContent = '';
                    drawStages(i);
                }, 'soft'));
                if (draft.stages.length > 1) tools.append(button('删除', () => {
                    if (!confirm(current ? '删除当前阶段会同时关闭这张卡，继续吗？' : '删除这个阶段？')) return;
                    removeStage(draft, i);
                    enabled.setAttribute('aria-checked', String(draft.enabled));
                    drawStages(draft.current);
                }, 'warn', '删除阶段 ' + (i + 1)));
                item.append(label, field(stage, 'name', '阶段名（选填，不发送）', 0, () => name.textContent = stage.name),
                    field(stage, 'text', '阶段正文，写给模型的演绎指导', 3), tools);
                item.ontoggle = () => {
                    if (!item.open || !item.isConnected) return;
                    for (const other of stages.children) if (item !== other) other.open = false;
                };
                stages.append(item);
            });
            if (reveal) stages.children[openIndex].scrollIntoView({ block: 'nearest' });
        }
        drawStages(draft.current, false);
        const remove = button('删除剧情', () => {
            if (confirm('删除这张剧情卡和它的全部阶段？')) commit(cards.filter((_, i) => i !== index));
        }, 'warn');
        const apply = button('保存', () => {
            if (draft.enabled && !activeText(draft)) {
                drawStages(draft.current);
                message.textContent = '请填写当前阶段正文，或关闭启用后保存。';
                return;
            }
            const next = cards.slice();
            next[index < 0 ? next.length : index] = draft;
            commit(next);
        }, 'primary');
        footer(...(index < 0 ? [] : [remove]), spacer(), button('取消', discard, 'muted'), apply);
    }
    return {
        open(initial, persist) {
            if (box.open) return;
            cards = initial;
            save = persist;
            home();
        },
        notice(text) {
            if (box.open) return;
            page('好戏在后头');
            body.append(el('div', 'empty', text));
        },
        reset,
    };
}
