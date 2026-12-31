import test from 'node:test';
import assert from 'node:assert/strict';
import { blankCard, promptFor, removeStage } from './core.js';

function fixture() {
    return { ...blankCard(), title: 'hiddenTitle', outline: 'hiddenPlot', current: 1,
        stages: ['hiddenPast', 'visible', 'hiddenFuture'].map(text => ({ name: 'hiddenName', text })) };
}
test('only enabled current body is allowed, including after retry', () => {
    const c = fixture(), paused = { ...fixture(), current: 2, enabled: false };
    const snapshot = JSON.stringify(c);
    for (let i = 0; i < 10; i++) {
        const p = promptFor([c, paused]);
        assert.equal(p.includes('hidden'), false);
        assert.equal(p.split('visible').length, 2);
    }
    assert.equal(JSON.stringify(c), snapshot);
});
test('off, invalid and blank stay silent', () => {
    assert.equal(promptFor([blankCard(), { ...fixture(), enabled: false }, { ...fixture(), current: 7 }, null]), '');
});
test('independent cards and manual switch', () => {
    const a = fixture(), b = fixture();
    b.current = 2;
    assert.match(promptFor([a, b]), /visible[\s\S]*hiddenFuture/);
    a.enabled = false;
    assert.doesNotMatch(promptFor([a, b]), /visible/);
    a.enabled = true;
    assert.match(promptFor([a]), /visible/);
});
test('remove earlier stage retains selection, removing current pauses', () => {
    const c = fixture();
    removeStage(c, 0);
    assert.match(promptFor([c]), /visible/);
    removeStage(c, 0);
    assert.equal(promptFor([c]), '');
    assert.equal(c.current, 0);
    removeStage(c, 0);
    assert.equal(c.stages.length, 1);
});
