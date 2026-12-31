import { promptFor } from './core.js';
import { createPanel } from './panel.js';

const KEY = 'encorePlotV1';
const ctx = () => SillyTavern.getContext();
const chatKey = c => {
    const id = c.getCurrentChatId?.() ?? c.chatId;
    return id && c.chatMetadata ? JSON.stringify([c.groupId ?? null, c.characters?.[c.characterId]?.avatar ?? null, id]) : '';
};
const cardsIn = c => Array.isArray(c.chatMetadata?.[KEY]) ? c.chatMetadata[KEY] : [];

function init() {
    if (document.getElementById('encore-plot-host')) return;
    const { eventSource, eventTypes } = ctx();
    let silent = false;
    function sync() {
        const c = ctx();
        const text = !silent && chatKey(c) ? promptFor(cardsIn(c)) : '';
        // In-chat, one message back, no world-info scan, system role.
        c.setExtensionPrompt(KEY, text, 1, 1, false, 0);
    }
    const panel = createPanel();
    function open() {
        const c = ctx();
        const owner = chatKey(c);
        if (!owner) {
            panel.notice('请先打开一段聊天。');
            return;
        }
        const original = c.chatMetadata[KEY];
        if (original != null && !Array.isArray(original)) {
            panel.notice('无法识别这份剧情卡，已保留原数据。');
            return;
        }
        let expected = original;
        panel.open(cardsIn(c), async cards => {
            const live = ctx();
            if (owner !== chatKey(live) || live.chatMetadata[KEY] !== expected) {
                throw Error('聊天或卡片已变化，请关闭面板后重新打开。');
            }
            const previous = expected;
            expected = live.chatMetadata[KEY] = cards;
            try {
                sync();
                await live.saveMetadata();
            } catch (error) {
                if (live.chatMetadata[KEY] === cards) {
                    if (previous === undefined) delete live.chatMetadata[KEY];
                    else live.chatMetadata[KEY] = previous;
                    expected = previous;
                }
                sync();
                console.error('[Encore] 保存失败', error);
                throw Error('保存失败，请检查酒馆连接后重试。');
            }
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
    on('APP_READY', () => { mount(); sync(); });
    on('CHAT_CHANGED', () => { panel.reset(); silent = false; sync(); });
    on('GENERATION_STARTED', type => { silent = type === 'quiet' || type === 'impersonate'; sync(); });
    on('GENERATION_AFTER_COMMANDS', type => { silent = type === 'quiet' || type === 'impersonate'; sync(); });
    on('GENERATION_ENDED', () => { silent = false; sync(); });
    on('GENERATION_STOPPED', () => { silent = false; sync(); });
    mount();
    sync();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
