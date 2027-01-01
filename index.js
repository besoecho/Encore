import { begin, decide, guidance, managed, mark, plan, requestMessages, undoChanges } from './director.js';
import { api, backup, settings, tokenFor } from './connection.js';
import { activeText, promptFor } from './core.js';
import { createPanel } from './panel.js';

const KEY = 'encorePlotV1';
const REVIEW_TIMEOUT = 180000;

// Release the retry button even if a transport ignores AbortSignal or returns late.
async function requestReview(cfg, key, job, controller) {
    const { signal } = controller;
    const cancelled = new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {once:true});
    });
    const timeout = setTimeout(() => controller.abort(), REVIEW_TIMEOUT);
    try {
        return await Promise.race([api(cfg,key,requestMessages(job),signal), cancelled]);
    } finally {
        clearTimeout(timeout);
    }
}

const ctx = () => SillyTavern.getContext();
const chatKey = c => {
    const id = c.getCurrentChatId?.() ?? c.chatId;
    return id && c.chatMetadata ? JSON.stringify([c.groupId ?? null, c.groupId ? null : (c.characters?.[c.characterId]?.avatar ?? null), id]) : '';
};
const cardsIn = c => Array.isArray(c.chatMetadata?.[KEY]) ? c.chatMetadata[KEY] : [];

function init() {
    if (document.getElementById('encore-plot-host')) return;
    const { eventSource, eventTypes } = ctx();
    let version=0, timer, flight, writing=false, active=false, status='', warning='', muted=false;
    const trust = new Set();
    let loading;
    const notify = text => { status=text; panel.update(); };
    function stop() {
        version++;
        clearTimeout(timer);
        flight?.abort();
        flight=null;
        if (status==='正在统筹…') notify('已暂停本次判断。');
    }
    function valid(c, card) {
        return managed(card,chatKey(c)) && trust.has(card.run.id);
    }
    function schedule(force=false) {
        clearTimeout(timer);
        timer = setTimeout(()=>{ timer=null; review(force); },force ? 0 : 500);
    }
    async function store(c, next, old) {
        if (writing || chatKey(c)!==chatKey(ctx()) || ctx().chatMetadata[KEY]!==old) throw Error('聊天已变化，请重新打开。');
        writing=true;
        const owner=chatKey(c);
        c.chatMetadata[KEY]=next;
        sync();
        const local = { cards:next, previous:mark(JSON.stringify(old || [])), integrity:c.chatMetadata.integrity,
            grants:next.filter(x=>valid(c,x)).map(x=>x.run.id) };
        try {
            await c.saveMetadata();
            try {
                await backup(owner,local);
                if (owner===chatKey(ctx())) warning='';
            } catch {
                if (owner===chatKey(ctx())) warning='本机备份不可用，已请求酒馆保存。';
            }
        } catch {
            if (c.chatMetadata[KEY]===next) {
                if (!old) delete c.chatMetadata[KEY];
                else c.chatMetadata[KEY]=old;
            }
            sync();
            throw Error('保存失败，请检查酒馆连接后重试。');
        } finally { writing=false; }
    }
    function sync() {
        const c=ctx(), owner=chatKey(c);
        const cards = !muted && owner ? cardsIn(c) : [];
        const text = promptFor(cards.map(card=>{
            const hint = valid(c,card) && card.enabled ? guidance(card, owner) : '';
            if (!hint || !activeText(card)) return card;
            const copy={...card,stages:card.stages.slice()};
            copy.stages[card.current]={...card.stages[card.current],text:activeText(card)+'\n'+hint};
            return copy;
        }));
        c.setExtensionPrompt(KEY,text,1,1,false,0);
        return text;
    }
    function restore() {
        loading=restoreLocal().catch(()=>{ warning='恢复失败，请检查本机存储。'; });
    }
    async function restoreLocal() {
        stop();
        const ticket=version;
        trust.clear();
        const c=ctx(), owner=chatKey(c), old=c.chatMetadata?.[KEY];
        if (!owner) return;
        try {
            const local=await backup(owner);
            if (ticket!==version || owner!==chatKey(ctx()) || ctx().chatMetadata[KEY]!==old) return;
            if (local && local.integrity===c.chatMetadata.integrity) {
                for (const id of local.grants || []) trust.add(id);
                if (JSON.stringify(local.cards)!==JSON.stringify(old||[]) &&
                    local.previous===mark(JSON.stringify(old||[])) && local.cards.length && !panel.opened()) {
                    // Recover only an exact predecessor. Never overwrite an unrelated revision.
                    ctx().chatMetadata[KEY]=local.cards;
                    notify('已从本机恢复上次保存的剧情卡。');
                    ctx().saveMetadataDebounced?.();
                }
            }
        } catch { warning='本机存储不可用，请检查浏览器权限。'; }
        if (ticket!==version || owner!==chatKey(ctx())) return;
        rewind(0);
        sync();
        if (cardsIn(ctx()).some(card=>card.enabled && card.auto && !valid(ctx(),card)))
            notify('自动统筹待确认，请打开剧情卡并保存。');
        panel.refresh(cardsIn(ctx()));
    }
    function rewind(since) {
        const c=ctx();
        let changed=false;
        for (const card of cardsIn(c)) {
            if (valid(c,card) && undoChanges(card,c.chat,since)) changed=true;
        }
        if (changed) {
            status='已撤回变动楼层的判断';
            sync();
            panel.refresh(cardsIn(c));
            c.saveMetadataDebounced?.();
        }
    }
    async function review(force=false) {
        await loading;
        const c=ctx(), owner=chatKey(c);
        if (active || !owner || flight || writing || panel.editing()) {
            if (force) notify('请等本次生成或保存结束。');
            return;
        }
        const ticket=version;
        rewind(Math.max(0,c.chat.length-2));
        const all=cardsIn(c);
        const eligible = all.map(card=>valid(c,card) ? card : {...card,auto:false});
        if (!eligible.some(card=>card.enabled && card.auto)) {
            if (force) notify('请先在剧情卡中开启自动统筹。');
            return;
        }
        const controller = new AbortController();
        flight=controller;
        const current=()=>ticket===version && chatKey(ctx())===owner && ctx().chatMetadata[KEY]===all;
        try {
            const job=plan(eligible,c.chat,owner,force);
            if (!job) { notify(force?'没有待判断的新回复。':''); return; }
            const cfg=await settings();
            if (!current()) return;
            if (!cfg.enabled) throw Error('统筹未连接，请在设置中保存 API Key。');
            const key=await tokenFor(cfg);
            if (!current()) return;
            notify('正在统筹…');
            const answer=await requestReview(cfg,key,job,controller);
            if (!current() || controller.signal.aborted || active || panel.editing()) {
                if (current()) notify('稍后可点「重新统筹」补判。');
                return;
            }
            if (plan(eligible,ctx().chat,owner,true)?.payload!==job.payload) { notify('正文已变化，本次不计数。'); return; }
            const next=decide(all,job,answer,ctx().chat);
            await store(c,next,all);
            if (ticket===version && owner===chatKey(ctx())) {
                panel.refresh(next);
                notify('已统筹 · '+job.work.length+' 条剧情线');
            }
        } catch (err) {
            if (current()) {
                const msg=controller.signal.aborted?'统筹超时，进度未变。':err.message;
                notify(msg);
                globalThis.toastr?.warning(msg+' 可在剧情列表点「重新统筹」。','好戏在后头',{escapeHtml:true});
            }
        } finally {
            if (flight===controller) {
                flight=null;
                panel.update();
            }
        }
    }
    const panel=createPanel({
        status:()=>[status,warning].filter(Boolean).join(' '),
        preview:sync,
        running:()=>!!flight,
        review:()=>{ if (!flight) schedule(true); },
        interrupt:()=>{ if (flight) stop(); },
        changed:()=>{stop();notify('');},
        registered:card=>valid(ctx(),card),
    });
    async function open() {
        const original=chatKey(ctx());
        await loading;
        const c=ctx(), owner=chatKey(c);
        if (original!==owner) return;
        if (!owner) {panel.notice('请先打开一段聊天。');return;}
        if (c.chatMetadata[KEY]!=null && !Array.isArray(c.chatMetadata[KEY])) {
            panel.notice('无法识别这份剧情卡，已保留原数据。');return;
        }
        panel.open(cardsIn(c),async (next, previous, editIndex)=>{
            stop();
            const live=ctx(), old=live.chatMetadata[KEY];
            if (owner!==chatKey(live) || (old && old!==previous)) throw Error('聊天或卡片已变化，请重新打开。');
            if (editIndex>=0) {
                const card=next[editIndex], before=previous[editIndex];
                if (card.auto && card.enabled) {
                    const cfg=await settings();
                    if (!cfg.enabled) throw Error('请先在首页「统筹」保存 API 设置。');
                    if (owner!==chatKey(ctx())) throw Error('聊天已切换。');
                    if (!before?.enabled || !before.auto || !valid(live,before) ||
                        before.current!==card.current || JSON.stringify(before.stages)!==JSON.stringify(card.stages) ||
                        before.outline!==card.outline) {
                        if (card.run?.done && before.current===card.current) {
                            card.current=0;
                            card.stages=card.stages.map(s=>({...s,count:0}));
                        }
                        begin(card,owner,live.chat.length);
                        card.run.id=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('.');
                        trust.add(card.run.id);
                    }
                } else if (!card.enabled || !card.auto) delete card.run;
            }
            await store(live,next,old);
            status='';
        });
    }
    function mount() {
        const root = document.getElementById('extensionsMenu');
        if (!root || document.getElementById('encore-plot-wand')) return;
        const entry = document.createElement('div');
        entry.id = 'encore-plot-wand';
        entry.className = 'list-group-item flex-container flexGap5 interactable';
        entry.tabIndex = 0;
        entry.setAttribute('role', 'button');
        entry.innerHTML = '<i class="fa-solid fa-masks-theater extensionsMenuExtensionButton" aria-hidden="true"></i><span>好戏在后头</span>';
        entry.addEventListener('click', open);
        entry.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        });
        root.append(entry);
    }
    function on(name, callback) {
        if (eventTypes[name]) eventSource.on(eventTypes[name], callback);
    }
    on('APP_READY', () => { mount(); sync(); restore(); });
    on('CHAT_CHANGED', () => {
        panel.reset(); received=active=muted=false; status=warning=''; trust.clear(); sync(); restore();
    });
    function generation(type, options, dry) {
        muted=type==='quiet' || type==='impersonate';
        if (!dry && !muted) {
            active=true;
            if (flight || timer) stop();
        }
        if (!dry && ['swipe','regenerate','continue'].includes(type)) {
            const c=ctx();
            const shortened=c.chat.slice(0,-1);
            for (const card of cardsIn(c)) if(valid(c,card) && card.run.log.at(-1)?.end===c.chat.length-1)
                undoChanges(card,shortened,c.chat.length-1);
        }
        sync();
    }
    on('GENERATION_STARTED', generation);
    on('GENERATION_AFTER_COMMANDS', generation);
    let received=false;
    on('MESSAGE_RECEIVED', (id,type)=>{
        if (type==='first_message' || muted || ['quiet','impersonate'].includes(type)) return;
        received=true;
        if (!active) schedule();
    });
    on('GENERATION_ENDED', () => {
        const run = !muted && (active || received);
        received=muted=active=false;
        sync();
        if (run) schedule();
    });
    on('GENERATION_STOPPED', () => {stop(); received=muted=active=false;sync();});
    for (const event of ['MESSAGE_SWIPED','MESSAGE_EDITED','MESSAGE_DELETED','MESSAGE_UPDATED']) on(event,id=>{
        stop();
        rewind(Number.isInteger(id) ? id : 0);
        sync();
        if (!active && !muted && event!=='MESSAGE_DELETED') schedule();
    });
    mount();
    sync();
    restore();

}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
