import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {defaults,match,splitImageJot,storage,tiles,validate} from '../lib/commands.mjs';

test('notes preserve literal text and stay separate across a restart', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'clippit-test-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const store = storage(dir);
  for (const text of ['50%20 off','"great idea" from Anna','"unfinished','Å ä 👋']) {
    const id = store.create(match('#'+text).text, {x:0,y:0});
    assert.equal(readFileSync(store.file(id),'utf8'),text);
  }
  assert.equal(Object.keys(storage(dir).load().open).length,4);
  assert.deepEqual(match('#'), {type:'note', text:''});
});

test('image jots keep captions and file paths apart', t => {
  assert.deepEqual(splitImageJot(''), {caption:'', path:null});
  assert.deepEqual(splitImageJot('buy milk'), {caption:'buy milk', path:null});
  assert.deepEqual(splitImageJot('C:\\pics\\shot.png'), {caption:'', path:'C:\\pics\\shot.png'});
  assert.deepEqual(splitImageJot('sunset "C:\\pics\\shot.jpg"'), {caption:'sunset', path:'C:\\pics\\shot.jpg'});
  assert.deepEqual(splitImageJot('lake C:/pics/a.webp'), {caption:'lake', path:'C:/pics/a.webp'});
  const dir = mkdtempSync(path.join(tmpdir(), 'clippit-test-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const store = storage(dir);
  const id = store.create('chin caption', {x:0,y:0}, Buffer.from('png'));
  assert.equal(readFileSync(store.file(id),'utf8'),'chin caption');
  assert.equal(readFileSync(store.image(id),'utf8'),'png');
});

test('a note can also run programs with its text', () => {
  const actions = validate([{...defaults[0], commands:[['jot','{text}','{note}']]}]);
  assert.deepEqual(match('#buy "milk"',actions), {type:'note', text:'buy "milk"', commands:[['jot','buy "milk"','{note}']]});
  assert.deepEqual(match('#buy milk'), {type:'note', text:'buy milk'});
  assert.throws(() => validate([{...defaults[0], commands:[['{note}']]}]));
  assert.throws(() => validate([{...defaults[0], commands:[]}]));
});

test('bangs use complete prefixes and encode queries exactly once', () => {
  for (const a of validate(defaults).filter(a => a.type === 'web')) {
    assert.equal(match(a.key).url,a.home);
    assert.equal(new URL(match(a.key+' a&b %20').url).searchParams.get('q'),'a&b %20');
  }
  assert.throws(() => match('!ai40 hello'));
  assert.equal(match('!SETTINGS').type,'settings');
});

test('macro arguments stay literal and may be remapped', () => {
  const text = '"hello"; $& $(whoami) | %20';
  assert.throws(() => match('!ai4 hello'), /disabled/);
  const actions = validate([{...defaults.at(-1),key:'!ask',enabled:true}]);
  const {commands} = match('!ask '+text,actions);
  assert.equal(commands.length,4);
  for (const args of commands) assert.equal(args.at(-1),text);
  assert.throws(() => validate([...defaults,defaults[0]]));
  assert.throws(() => validate([{...defaults[1],url:'file:///test'}]));
  assert.throws(() => validate([{...defaults.at(-1),commands:[['{text}']]}]));
});

test('tile grid fills the active monitor even with negative origin and odd size', () => {
  const rect = {x:-1901,y:32,width:1901,height:1031};
  for (let count=1;count<=16;count++) {
    const grid = tiles(rect,count);
    assert.equal(grid.length,count);
    assert.equal(grid.reduce((s,r)=>s+r.width*r.height,0),rect.width*rect.height);
    for (const [i,a] of grid.entries()) for (const b of grid.slice(i+1))
      assert.ok(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y);
  }
});

test('legacy four-way example stays off until explicitly enabled', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'clippit-test-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const store = storage(dir);
  const old = store.load();
  delete old.actions.at(-1).enabled;
  store.save(old);
  const updated = store.load();
  assert.throws(() => match('!ai4 question',updated.actions),/disabled/);
  updated.actions.at(-1).enabled = true;
  store.save(updated);
  assert.equal(match('!ai4 question',store.load().actions).commands.length,4);
});
