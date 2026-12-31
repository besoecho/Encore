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
