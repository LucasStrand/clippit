// Run with electron test/desktop-smoke.mjs. Optional --versions checks local CLI versions.
import {app,BrowserWindow,clipboard} from 'electron';
import {writeFileSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {desktop,popup} from '../app/commands.mjs';
import {storage,defaults} from '../lib/commands.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(),'clippit-smoke-'));
app.setPath('userData',dir);
app.whenReady().then(async () => {
clipboard.clear();
const store = storage(dir);
const command = process.platform === 'win32' ? ['Write-Output','{text}'] : ['echo','{text}'];
store.save({actions:[...defaults,{key:'!test',name:'Test',type:'tiles',commands:Array(4).fill(command)}],open:{}});
const run = desktop(dir);
const list = () => BrowserWindow.getAllWindows();
const js = (w,source) => w.webContents.executeJavaScript(source);
const versions = process.argv.includes('--versions');
if (versions) {
  const data = store.load();
  data.actions.at(-1).commands = defaults.at(-1).commands.map(([name]) => [name,'--version']);
  store.save(data);
}
try {
  run('!settings');
  const [settings] = list();
  await delay(1000);
  assert.equal(await js(settings,'document.querySelectorAll("details").length'),defaults.length+1);
  await js(settings,'document.querySelector("details input").value = "~"; document.querySelector("#save").click()');
  await delay(200);
  assert.equal(store.load().actions[0].key,'~');
  run('~"quoted" 50%20');
  run('~Buy milk, coffee & flowers for Anna!');
  await delay(600);
  const notes = list().filter(w=>w!==settings);
  assert.equal(notes.length,2);
  assert.deepEqual((await Promise.all(notes.map(w=>js(w,'document.querySelector("#paper").value')))).sort(),['"quoted" 50%20','Buy milk, coffee & flowers for Anna!']);
  assert.equal(await js(settings,'document.querySelector("details.disabled code").textContent'),'!ai4');
  await js(settings, 'document.querySelector("#stationery").click()');
  await delay(800);
  const editor = list().find(w=>!notes.includes(w) && w!==settings);
  assert.ok(editor);
  if (process.env.CLIPPIT_CAPTURE) {
    for (const [name,window] of [['settings',settings],['preview',editor],['note',notes[0]]])
      writeFileSync(path.join(process.env.CLIPPIT_CAPTURE,name+'.png'),(await window.webContents.capturePage()).toPNG());
  }
  await js(editor, "const pen=document.querySelector('#pen');pen.value='Fountain';pen.dispatchEvent(new Event('input'));document.querySelector('#apply').click()");
  await delay(300);
  assert.equal(store.load().stationery.pen,'Fountain');
  assert.equal(store.load().stationery.variation,9);
  assert.ok(Object.values(store.load().styles).every(s=>s.pen==='Ballpoint'));
  await js(notes[0], "document.querySelector('#customize').click()");
  await delay(600);
  const personal = list().find(w=>!notes.includes(w) && w!==settings);
  await js(personal, "document.querySelector('[title=Mint]').click();document.querySelector('#apply').click()");
  await delay(250);
  assert.equal(Object.values(store.load().styles).filter(s=>s.paper==='Mint').length,1);
  await js(notes[0], 'panel.call("edit","edited")');
  assert.ok(Object.keys(store.load().open).some(id=>readFileSync(store.file(id),'utf8')==='edited'));
  notes.forEach(w=>w.close());
  let toggled = false;
  popup([{label:'Settings',submenu:[{label:'Sounds',type:'checkbox',checked:false,click:item=>{toggled=item.checked;}}]}]);
  await delay(500);
  const menu = list().find(w=>w!==settings);
  await js(menu, "document.querySelector('[aria-haspopup]').click();document.querySelector('[role=menuitemcheckbox]').click()");
  await delay(200);
  assert.equal(toggled,true);
  run('!test smoke-ok');
  await delay(1000);
  const terminals = list().filter(w=>w!==settings);
  assert.equal(terminals.length,4);
  for (const w of terminals) {
    const until = Date.now()+30000;
    let out;
    do {
      await delay(250);
      out = await js(w,'document.querySelector("#terminal").innerText');
    } while (!out.trim() && Date.now()<until);
    console.log(w.getBounds(),out.slice(0,200));
    assert.match(out,versions ? /\d+\.\d+/ : /smoke-ok/);
  }
  console.log('Desktop smoke passed');
  terminals.forEach(w=>w.close());
  await delay(400);
  app.exit(0);
} catch(e) { console.error(e); app.exit(1); }
finally { try { rmSync(dir,{recursive:true,force:true}); } catch {} }

});
