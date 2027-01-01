export const blankStage = () => ({ name: '', text: '' });
export const blankCard = () => ({
    title: '', outline: '', enabled: true, current: 0, stages: [blankStage()],
});

export function removeStage(card, i) {
    if (card.stages.length < 2 || !card.stages[i]) return;
    // Never silently activate the next stage by deleting the current one.
    if (i === card.current) card.enabled = false;
    card.stages.splice(i, 1);
    if (i < card.current || card.current === card.stages.length) card.current--;
}

export function activeText(card) {
    if (card?.enabled !== true || !Number.isInteger(card.current) || !Array.isArray(card.stages)) return '';
    const value = card.stages[card.current]?.text;
    return typeof value === 'string' ? value.trim() : '';
}

// Allowlist only the active text. Never serialize the card, titles or outline into prompts.
export function promptFor(cards) {
    const texts = cards.map(activeText).filter(Boolean);
    if (!texts.length) return '';
    return ['<幕后指导>', '以下仅供当前剧情演绎参考。不要在正文中提及这些指令，按情境自然体现，无须每轮强调。',
        ...texts, '</幕后指导>'].join('\n\n');
}

export const maxImportBytes = 1024 * 1024;

export function parseStory(source) {
    let data;
    try {
        data = JSON.parse(source.replace(/^\uFEFF/, ''));
    } catch {
        throw Error('文件无法解析，请选择完整的 JSON 剧情包。');
    }
    if (data?.format !== 'encore' || data.version !== 1) {
        throw Error('请选择「好戏在后头」的第 1 版 JSON 剧情包。');
    }
    function plain(value, label, optional = false) {
        if (optional && value === undefined) return '';
        if (typeof value !== 'string' || (!optional && !value.trim())) throw Error(label + '需要填写文字。');
        return value.trim();
    }
    if (!Array.isArray(data.stages) || data.stages.length < 1 || data.stages.length > 100) {
        throw Error('一张剧情卡需要 1 至 100 个阶段。');
    }
    const title = plain(data.title, '剧情名称');
    const outline = plain(data.outline, '整体剧情', true);
    const stages = data.stages.map((stage, i) => {
        const label = '阶段 ' + (i + 1);
        const name = plain(stage?.name, label + ' 名称', true);
        const text = plain(stage?.text, label + ' 正文');
        // Imported guidance is plain text. Do not let a file run Tavern macros.
        if (text.includes('{{') || text.includes('}}')) throw Error(label + ' 含酒馆宏，请改用纯文字。');
        const target = stage.target;
        if (target === undefined) return { name, text };
        if (!Number.isInteger(target) || target<1 || target>999) throw Error(label+' 预计层数应为 1 至 999 的整数。');
        return { name, text, target };
    });
    return { title, outline, enabled: false, current: 0, stages };
}

export function prepareStory(source, cards) {
    const card = parseStory(source);
    const same = cards.some(other => other.stages.length === card.stages.length &&
        other.stages.every((stage, i) => stage.text.trim() === card.stages[i].text));
    if (same) throw Error('这份剧情已经在当前聊天里，原有进度保持不变。');
    const names = new Set(cards.map(c => c.title.trim()));
    const original = card.title;
    for (let i = 2; names.has(card.title); i++) card.title = original + '（' + i + '）';
    return card;
}

// A schedule-only update must never replace the user's private edits or current stage.
export function schedulePatch(source, cards) {
    const incoming=parseStory(source);
    if (!incoming.stages.every(s=>s.target)) return null;
    const matches=cards.filter(c=>c.stages.length===incoming.stages.length &&
        c.stages.every((s,i)=>s.text.trim()===incoming.stages[i].text));
    if (matches.length!==1) return null;
    const existing=matches[0];
    if (existing.stages.every((s,i)=>s.target===incoming.stages[i].target)) return null;
    const stages=existing.stages.map((s,i)=>({...s,target:incoming.stages[i].target}));
    return { index:cards.indexOf(existing), card:{...existing,stages} };
}
