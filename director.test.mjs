import test from 'node:test';
import assert from 'node:assert/strict';
import { begin, decide, guidance, interval, plan, pending, undoChanges } from './director.js';
import { parseStory, promptFor, schedulePatch } from './core.js';
import { baseUrl } from './connection.js';

const chat = [{is_user:true,mes:'U1'}, {mes:'A1'}, {is_user:true,mes:'U2'}, {mes:'A2'}];
const file = JSON.stringify({format:'encore',version:1,title:'T',outline:'secret outline',stages:[{text:'one',target:4},{text:'future',target:1}]});
function card() {
    const c={...parseStory(file),enabled:true,auto:true};
    begin(c,'a',0);
    return c;
}
const result=(valid,done=false,id=0)=>({id,valid,done,pace:'normal',reason:'evidence'});
const answer=(...results)=>JSON.stringify({results});
test('scheduling uses only replies, batches cards and excludes manual cards',()=>{
    const c=card();
    const b=card();
    b.stages[0].target=10;
    assert.equal(interval(b),3);
    assert.equal(plan([c],chat.slice(0,2),'a'),null);
    assert.equal(plan([c],chat,'b'),null);
    const j=plan([c,b,{...card(),auto:false}],chat,'a');
    assert.deepEqual(j.work.map(w=>w.ids),[[1,3],[1,3]]);
    const next=decide([c,b],j,answer(result([1]),result([],false,1)),chat);
    assert.equal(next[0].stages[0].count,1);
    assert.equal(next[1].stages[0].count,0);
    assert.equal(plan(next,chat,'a',true),null);
    assert.doesNotMatch(promptFor(next),/future|secret|evidence/);
});
test('early finish, automatic stop and rewind on editing/swiping',()=>{
    const a=[card()];
    const midway=decide(a,plan(a,chat,'a'),answer(result([3],true)),chat);
    assert.equal(midway[0].current,1);
    const longer=chat.concat({mes:'A3'});
    const done=decide(midway,plan(midway,longer,'a'),answer(result([4],true)),longer);
    assert.equal(promptFor(done),'');
    assert.equal(done[0].run.done,true);
    const clone=JSON.parse(JSON.stringify(done))[0];
    assert.equal(undoChanges(clone,longer),false);
    assert.equal(undoChanges(clone,chat.concat({mes:'different'})),true);
    assert.equal(clone.current,1);
    assert.equal(clone.enabled,true);
    assert.equal(clone.stages[1].count,0);
    assert.equal(undoChanges(clone,chat.slice(0,3)),true);
    assert.equal(clone.current,0);
    assert.equal(clone.stages[0].count,0);
});
test('estimated layers do not force completion, irrelevant scenes do not count',()=>{
    const a=[card()];
    a[0].stages[0].count=3;
    const next=decide(a,plan(a,chat,'a'),answer(result([1])),chat);
    assert.equal(next[0].current,0);
    assert.equal(interval(next[0]),1);
    const more=chat.concat({mes:'B'});
    const other=decide(next,plan(next,more,'a'),answer({...result([]),pace:'wait'}),more);
    assert.equal(other[0].stages[0].count,4);
    assert.ok( guidance(other[0],'a') );
    assert.deepEqual(pending(other[0],more),[]);
});
test('bad results reject the entire batch without changing cards',()=>{
    const a=[card()];
    const j=plan(a,chat,'a');
    for(const raw of ['bad',answer(result([1,1])),answer(result([2])),answer(result([],true)),answer(result([1],false,9)),answer()]){
        assert.throws(()=>decide(a,j,raw,chat));
    }
    assert.equal(a[0].run.from,0);
});
test('hidden messages and reasoning are excluded',()=>{
    const j=plan([card()],chat.concat({is_system:true,mes:'private'},{mes:'<think>private</think>ok'}),'a');
    assert.doesNotMatch(j.payload,/private/);
    assert.deepEqual(j.work[0].ids,[1,3,5]);
});
test('old card can receive estimates without losing progress',()=>{
    const prev=card();prev.current=1;prev.stages[1].count=2;prev.outline='personal';delete prev.stages[1].target;
    const update=schedulePatch(file,[prev]);
    assert.equal(update.card.stages[1].target,1);
    assert.equal(update.card.current,1);
    assert.equal(update.card.stages[1].count,2);
    assert.equal(update.card.outline,'personal');
    assert.equal(schedulePatch(file,[update.card]),null);
    assert.throws(()=>parseStory(file.replace('"target":4','"target":-1')));
});
test('URLs do not carry credentials or query strings',()=>{
    assert.equal(baseUrl('https://example.org/v1/chat/completions'),'https://example.org/v1');
    for(const x of ['http://example.org/','https://u:p@example.org','https://example.org/?token=x'])assert.throws(()=>baseUrl(x));
});

test('retry after reload only counts the unprocessed batch, even below interval',()=>{
    const initial=[card()];
    const saved=decide(initial,plan(initial,chat,'a'),answer(result([1])),chat);
    const more=chat.concat({is_user:true,mes:'U3'},{mes:'A3'});
    assert.equal(plan(saved,more,'a'),null);
    const timedOut=plan(saved,more,'a',true);
    const restored=JSON.parse(JSON.stringify(saved));
    const retry=plan(restored,more,'a',true);
    assert.equal(retry.payload,timedOut.payload);
    assert.deepEqual(retry.work[0].ids,[5]);
    const next=decide(restored,retry,answer(result([5])),more);
    assert.equal(next[0].stages[0].count,2);
    assert.equal(plan(next,more,'a',true),null);
});
