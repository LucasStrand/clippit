// Run with electron test/polaroid-smoke.mjs
import {app, BrowserWindow, nativeImage} from 'electron';
import {once} from 'node:events';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {desktop} from '../app/commands.mjs';
import {storage} from '../lib/commands.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'clippit-pair-'));
app.setPath('userData', dir);
const store = storage(dir);
const bounds = {x:30, y:30, width:292, height:352};
const read = id => readFileSync(store.file(id), 'utf8');
const js = async (window, source) => {
  if (window.webContents.isLoadingMainFrame()) await once(window.webContents, 'did-finish-load');
  return window.webContents.executeJavaScript(source);
};

app.whenReady().then(async () => {
  let code = 1;
  try {
    const png = nativeImage.createFromBitmap(Buffer.alloc(4, 255), {width:1, height:1}).toPNG();
    const id = store.create('A', bounds, png);
    desktop(dir);
    const [photo] = BrowserWindow.getAllWindows();
    const cycle = () => js(photo, 'panel.call("layout")');
    assert.equal(await cycle(), 'photo');
    assert.equal(await cycle(), 'pair');
    const sticky = BrowserWindow.getAllWindows().find(w => w !== photo);
    const mate = store.load().styles[id].mate;
    await js(sticky, 'panel.call("edit", "B")');
    assert.equal(await cycle(), 'chin');
    assert.equal(await js(photo, 'document.querySelector("#paper").value'), 'B');
    assert.equal(read(id), 'B');
    assert.ok(!existsSync(store.file(mate)));

    photo.destroy();
    store.save({...store.load(), open:{[id]:bounds}});
    desktop(dir);
    const reopened = BrowserWindow.getAllWindows().find(w => w !== sticky);
    assert.equal((await js(reopened, 'panel.call("init")')).text, 'B');
    await js(reopened, 'panel.call("layout")');
    await js(reopened, 'panel.call("layout")');
    const other = store.load().styles[id].mate;
    writeFileSync(store.file(other), 'independent edit');
    await js(reopened, 'panel.call("layout")');
    assert.equal(read(other), 'independent edit');
    assert.equal(read(id), 'B');
    assert.equal(store.load().styles[id].mate, undefined);
    console.log('Polaroid smoke passed');
    code = 0;
  } catch (error) { console.error(error); }
  finally {
    for (const w of BrowserWindow.getAllWindows()) w.destroy();
    try { rmSync(dir, {recursive:true, force:true}); } catch {} // Chromium may still hold its cache open.
    app.exit(code);
  }
});
