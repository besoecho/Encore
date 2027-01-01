import test from 'node:test';
import assert from 'node:assert/strict';
import { blankCard, parseStory, prepareStory, promptFor, removeStage } from './core.js';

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

const pack = { format: 'encore', version: 1, ...fixture() };
const json = JSON.stringify(pack);
test('import accepts UTF-8 BOM, resets progress, ignores external switches and unknown keys', () => {
    const card = parseStory('\uFEFF' + JSON.stringify({ ...pack, metadata: { hidden: true } }));
    assert.equal(card.current, 0);
    assert.equal(card.enabled, false);
    assert.deepEqual(card.stages, pack.stages);
    assert.equal('metadata' in card, false);
    assert.equal(promptFor([card]), '');
    const p = promptFor([{ ...card, enabled: true }]);
    assert.match(p, /hiddenPast/);
    assert.doesNotMatch(p, /hiddenFuture|visible|hiddenTitle|hiddenPlot|hiddenName/);
});
test('title and one stage body suffice', () => {
    const data = { format: 'encore', version: 1, title: ' A ', stages: [{ text: ' B ' }] };
    assert.deepEqual(parseStory(JSON.stringify(data)), {title:'A', outline:'', current:0, enabled:false, stages:[{name:'',text:'B'}]});
});
test('invalid package never returns a partial card', () => {
    for (const raw of ['bad', 'null', '{}', '[]', '1']) assert.throws(() => parseStory(raw));
    for (const invalid of [{format:'other'}, {version:2}, {title:' '}, {outline:12}, {stages:[]},
        {stages:[null]}, {stages:[{}, {}]}, {stages:Array(101).fill({text:'a'})}, {stages:[{text:'ok'},{text:' '}]},
        {stages:[{text:'ok'},{text:'{{command}}'}]}, {stages:[{text:1}]}]) {
        assert.throws(() => parseStory(JSON.stringify({...pack,...invalid})));
    }
});
test('identical stages keep old progress and renamed copies are skipped', () => {
    const cards = [fixture()];
    const snapshot = JSON.stringify(cards);
    assert.throws(() => prepareStory(json, cards), /已经/);
    assert.throws(() => prepareStory(JSON.stringify({...pack,title:'new'}), cards), /已经/);
    const next = prepareStory(JSON.stringify({...pack,stages:[{text:'different'}]}), cards);
    assert.equal(next.title, pack.title+'（2）');
    assert.equal(JSON.stringify(cards), snapshot);
});
