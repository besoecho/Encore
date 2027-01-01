import { activeText, blankCard, blankStage, maxImportBytes, prepareStory, removeStage, schedulePatch } from './core.js';
import { api, baseUrl, settings, configure, secure, tokenFor } from './connection.js';
import { target, count, pending } from './director.js';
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

export function createPanel(director) {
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
        box.inert = foot.inert = false;
        body.replaceChildren();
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

    async function commit(next, editIndex=-1) {
        if (busy) return;
        const token = revision;
        busy = box.inert = true;
        try {
            await save(next,cards,editIndex);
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
                if (!stillHere() || busy) return;
                const patch=schedulePatch(source,cards);
                if (!patch) return previewImport(prepareStory(source,cards));
                page('更新预计层数',home);
                body.append(el('b','',titleOf(patch.card)), el('p','','同一剧情已存在。只更新预计层数，保留原文、开关和当前进度。'),
                    el('pre','',patch.card.stages.map(s=>s.target).join(' / ')+' 层'));
                footer(button('取消',home,'muted'),spacer(),button('更新层数',()=>{
                    const next=cards.slice();
                    next[patch.index]=patch.card;
                    commit(next);
                },'primary'));
            } catch (err) {
                if (stillHere()) message.textContent = err instanceof DOMException ? '读取失败，请重新选择本机文件。' : err.message;
            } finally {
                choose.disabled = false;
                choose.textContent = '导入';
            }
        };
        return [input, choose];
    }
    async function setup() {
        director.interrupt();
        page('统筹设置',home);
        const pane=el('div','config');
        body.append(pane);
        const here=()=>pane.isConnected && box.open;
        let cfg;
        try { cfg=await settings(); }
        catch (e) { if (here()) message.textContent=e.message; return; }
        if (!here()) return;
        const address=field(cfg,'address','https://…/v1');
        address.setAttribute('aria-label','基础地址');
        const password=el('input');
        password.type='password';
        password.autocomplete='new-password';
        password.setAttribute('aria-label','API Key');
        const model=field(cfg,'model','填写或获取模型');
        model.setAttribute('aria-label','模型');
        const original=cfg.address;
        function hint() {
            password.placeholder=cfg.exists && address.value.trim()===original ? '已保存，留空沿用' : '输入 API Key';
        }
        hint();
        address.addEventListener('input',hint);
        const remembered=toggle('在此设备记住密钥',cfg.exists?cfg.remember:secure(),()=>{
            remembered.setAttribute('aria-checked',String(remembered.getAttribute('aria-checked')!=='true'));
        });
        const row=el('div','row');
        row.append(el('span','grow','在此设备记住密钥'),remembered);
        const controls=el('div','row');
        const select=el('select');
        select.setAttribute('aria-label','选择模型');
        select.hidden=true;
        select.onchange=()=>{model.value=select.value;cfg.model=select.value;};
        const info=el('small','hint',cfg.exists?(cfg.remember?'密钥已在本机加密保存。':'密钥仅本次可用。'):'使用兼容 OpenAI 的独立 API。');
        async function action(kind) {
            if (busy) return;
            const token=revision;
            const clear=kind==='clear';
            if (clear && !confirm('清除本机保存的统筹密钥？卡片和进度会保留。')) return;
            busy=true;
            pane.inert=foot.inert=true;
            message.textContent='';
            info.textContent='处理中…';
            try {
                const config={id:cfg.id,address:clear?original:baseUrl(address.value),
                    model:model.value.trim(),remember:remembered.getAttribute('aria-checked')==='true',enabled:true};
                const key=clear?'':password.value.trim() || await tokenFor(config);
                if (!here()) return;
                if (!clear && !key) throw Error('请输入 API Key。更换地址时需重填。');
                if (kind==='models' || kind==='test') {
                    if (kind==='test' && !config.model) throw Error('请填写模型名。');
                    const result=await api(config,key,kind==='test'?[{role:'user',content:'Reply only OK.'}]:null,AbortSignal.timeout(30000));
                    if (!here()) return;
                    if (kind==='test') info.textContent='连接成功。修改后请点保存设置。';
                    else {
                        select.replaceChildren(new Option('选择模型…',''),...result.map(id=>new Option(id,id)));
                        select.hidden=false;
                        info.textContent='已获取模型，也可直接填写。';
                    }
                } else {
                    await configure(config,key,clear);
                    if (!here()) return;
                    director.changed();
                    password.value='';
                    if (clear) { cfg.exists=false; hint(); info.textContent='密钥已清除。'; }
                    else home();
                }
            } catch (e) {
                if (here()) {
                    message.textContent=e instanceof DOMException?'操作失败，请检查本机存储和连接。':e.message;
                    info.textContent='';
                }
            } finally {
                if (revision===token) busy=false;
                pane.inert=foot.inert=false;
            }
        }
        const bar=el('div','row');
        bar.append(model,button('获取模型',()=>action('models'),'soft'));
        controls.append(button('测试连接',()=>action('test'),'soft'),info);
        pane.append(el('small','','基础地址 · OpenAI 兼容'),address,el('small','','API Key'),password,
            row,el('small','','模型'),bar,select,controls,
            el('small','hint','只处理开启自动统筹的卡，会发送大纲、各阶段和相关聊天片段。测试和统筹可能计费。'));
        footer(button('清除密钥',()=>action('clear'),'warn'),spacer(),button('保存设置',()=>action('save'),'primary'));
    }
    function update() {
        const row=body.querySelector('.director-status');
        if (!row) return;
        const tracked=cards.filter(c=>activeText(c) && director.registered(c));
        const chat=SillyTavern.getContext().chat;
        const waiting=new Set(tracked.flatMap(c=>pending(c,chat))).size;
        const line=el('small','hint grow',director.status());
        row.replaceChildren(line);
        if (!tracked.length) return;
        if (waiting) {
            if (line.textContent) line.append(el('br'));
            line.append('待判断 '+waiting+' 层');
        } else if (!line.textContent) line.textContent='暂无待判断的回复';
        const action=button(waiting?'重新统筹':'立即统筹',director.review,waiting?'primary':'soft');
        action.disabled=director.running() || !waiting;
        row.append(action);
    }
    function home() {
        draft = null;
        page('好戏在后头');
        head.insertBefore(button('统筹',setup,'soft'),head.lastChild);
        const tools = el('div', 'tools');
        const total = cards.filter(activeText).length;
        tools.append(el('small', 'grow cut', '已开启 ' + total + ' / ' + cards.length), ...importer(),
            button('＋ 新建剧情', () => edit(-1), 'soft'));
        body.append(tools);
        body.append(el('div','row director-status'));
        update();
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
            const stage=card.stages[card.current];
            const label=card.run?.done?'已完成':card.auto?'第'+(card.current+1)+'幕 · '+count(stage)+'/'+target(stage)+' 层'
                :'第 ' + (card.current + 1) + '/' + card.stages.length + ' 阶段';
            open.append(el('span', 'grow cut', title), el('small', '', label));
            row.append(open, toggle('启用 ' + title, card.enabled, () => {
                const updated = { ...card, enabled: !card.enabled };
                if (updated.enabled && !activeText(updated)) {
                    edit(i);
                    message.textContent = '请填写当前阶段正文，再开启卡片。';
                    return;
                }
                commit(cards.map((item, j) => i === j ? updated : item),i);
            }));
            body.append(row);
        });
        footer(el('small', 'grow', '仅注入当前阶段正文'), button('查看注入', () => {
            page('注入预览', home);
            body.append(el('pre', '', director.preview() || '当前没有注入内容。'));
        }, 'soft'));
    }
    function discard() {
        const before = draftIndex === -1 ? blankCard() : cards[draftIndex];
        if (JSON.stringify(before) === JSON.stringify(draft) || confirm('放弃未保存的改动？')) home();
    }
    function edit(index) {
        director.interrupt();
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
        const access=el('small');
        summary.append(el('span', 'grow', '整体剧情'), access);
        outline.append(summary, field(draft, 'outline', '写下完整构思或结局（选填）', 3));
        const stages = el('div');
        const add = button('＋ 添加阶段', () => {
            draft.stages.push(blankStage());
            drawStages(draft.stages.length - 1);
        }, 'add');
        const auto=el('div','row');
        const status=el('small','hint grow');
        const progress=el('div','row');
        const retry=button('重新统筹',()=>{
            if (JSON.stringify(cards[index])!==JSON.stringify(draft)) {
                message.textContent='有未保存的改动。要按原剧情补判，请先取消编辑。';
                return;
            }
            home();
            director.review();
        },'soft');
        const autoSwitch=toggle('自动统筹',!!draft.auto,()=>{
            draft.auto=!draft.auto;
            autoSwitch.setAttribute('aria-checked',String(draft.auto));
            drawStages(draft.current,false);
        });
        auto.append(el('span','grow','自动统筹'),autoSwitch);
        body.append(field(draft, 'title', '剧情名称', 0),auto,progress,outline,stages,add);

        function drawStages(openIndex, reveal = true) {
            access.textContent=draft.auto?'仅供统筹':'仅自己看';
            const last=draft.run?.log?.at(-1);
            const waiting=director.registered(draft) && draft.enabled ? pending(draft,SillyTavern.getContext().chat).length : 0;
            status.textContent=draft.auto?(last?.reason || '保存后把大纲、阶段和相关聊天发给独立 API。')+
                (waiting?' · 待判断 '+waiting+' 层':''):'';
            progress.replaceChildren(status);
            if (waiting) progress.append(retry);
            stages.replaceChildren();
            draft.stages.forEach((stage, i) => {
                const current = draft.current === i;
                const item = el('details', 'stage');
                item.open = i === openIndex;
                const label = el('summary');
                const name = el('span', 'cut grow', stage.name);
                label.append(el('span', '', '阶段 ' + (i + 1)), name);
                if (draft.auto) label.append(el('small','',count(stage)+'/'+target(stage)));
                if (current) label.append(el('span', 'badge', '当前'));
                const tools = el('div', 'tools');
                if (current) tools.append(el('small', '', draft.auto?'仅本幕正文发给演员':'开启后仅发送这一段正文'));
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
                const stageTitle=field(stage,'name',draft.auto?'阶段名（仅供统筹）':'阶段名（选填，不发送）',0,()=>name.textContent=stage.name);
                const stageRow=el('div','row');
                stageRow.append(stageTitle);
                if (draft.auto) {
                    const number=el('input','estimate');
                    number.type='number';
                    number.min='1';number.max='999';number.step='1';
                    number.setAttribute('aria-label','阶段 '+(i+1)+' 预计有效层数');
                    number.value=Number.isNaN(stage.target)?'':target(stage);
                    number.oninput=()=>{
                        stage.target=number.valueAsNumber;
                        label.querySelector('small').textContent=count(stage)+'/'+(number.value||'…');
                    };
                    stageRow.append(el('small','fixed','预计'),number,el('small','fixed','层'));
                }
                item.append(label,stageRow,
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
            if (draft.auto) {
                const invalid=draft.stages.findIndex(s=>!s.text.trim() || (s.target!==undefined &&
                    (!Number.isInteger(s.target) || s.target<1 || s.target>999)));
                if (invalid!==-1) {
                    drawStages(invalid);
                    message.textContent='请填好阶段正文和预计层数（1–999 的整数）。';
                    return;
                }
            }
            for (const s of draft.stages) if (!Number.isInteger(s.target) || s.target<1 || s.target>999) delete s.target;
            const next = cards.slice();
            next[index < 0 ? next.length : index] = draft;
            commit(next,index<0 ? next.length-1 : index);
        }, 'primary');
        footer(...(index < 0 ? [] : [remove]), spacer(), button('取消', discard, 'muted'), apply);
    }
    return {
        opened:()=>box.open,
        editing:()=>box.open && (!!back || busy),
        refresh(next) {
            if (box.open && !back && !busy) { cards=next; home(); }
        },
        update,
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
