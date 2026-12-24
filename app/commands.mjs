import { randomUUID } from 'node:crypto';
import { cleanStyle, pens } from '../lib/stationery.mjs';
import { nativeImage, app, BrowserWindow, clipboard, ipcMain, dialog, screen, shell } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, watchFile, unwatchFile, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaults, match, splitImageJot, storage, tiles, validate } from '../lib/commands.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const area = () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
const error = e => dialog.showErrorBox('Clippit commands', e.message);
const windows = new Map();
let quitting = false;
app.on('before-quit', () => { quitting = true; });

function panel(kind, options, handle) {
  const classic = kind === 'settings' || kind === 'style';
  const w = new BrowserWindow({
    frame: !classic,
    show: false, autoHideMenuBar: true, ...options,
    webPreferences: { preload: path.join(here, 'commands.cjs'), sandbox: true },
  });
  const wc = w.webContents;
  windows.set(wc, (op,value) => {
    if (classic && op === 'minimize') return w.minimize();
    if (classic && op === 'maximize') return w.isMaximized() ? w.unmaximize() : w.maximize();
    if (classic && op === 'dismiss') return w.close();
    return handle(op,value);
  });
  w.once('closed', () => windows.delete(wc));
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', e => e.preventDefault());
  w.removeMenu();
  const luna = classic && existsSync(path.join(here,'assets/luna/caption.png'));
  if (luna) {
    w.on('maximize', () => wc.send('update', {maximized:true}));
    w.on('unmaximize', () => wc.send('update', {maximized:false}));
  }
  w.loadFile(path.join(here, 'commands.html'), {query: {kind, luna:luna ? '1' : '0'}}).catch(error);
  w.once('ready-to-show', () => w.show());
  return w;
}

ipcMain.handle('command-panel', (e, op, value) => windows.get(e.sender)?.(op, value));

let activeMenu;
export function popup(template) {
  activeMenu?.close();
  const cursor = screen.getCursorScreenPoint(), display = area();
  const width = Math.min(350, display.width);
  const height = Math.min(display.height, 6 + template.reduce((sum,item) =>
    sum + (item.type === 'separator' ? 7 : 17), 0));
  const position = (coord, start, extent, size) => Math.max(start, Math.min(coord, start+extent-size));
  const actions = new Map();
  function entries(items) {
    return items.map(({label,type,enabled,checked,click,submenu,sublabel}) => {
      const key = enabled !== false && click ? actions.size : null;
      if (enabled !== false && click) actions.set(key, () => click({checked:!checked}));
      return {key,label,type,enabled,checked,sublabel,submenu:submenu && entries(submenu)};
    });
  }
  const menu = panel('popup',{frame:false,skipTaskbar:true,resizable:false,alwaysOnTop:true,
    backgroundColor:'#ffffff',width,height,
    x:position(cursor.x,display.x,display.width,width), y:position(cursor.y,display.y,display.height,height)},
    (op,key) => {
      if (op === 'init') return entries(template);
      if (op === 'choose' || op === 'cancel') {
        menu.close();
        if (op === 'choose') actions.get(key)?.();
      }
    });
  activeMenu = menu;
  menu.once('blur', () => menu.close());
  menu.once('closed', () => { if (activeMenu === menu) activeMenu = null; });
}

export function desktop(dir, startAssistant) {
  const store = storage(dir);
  let settings;
  const editors = new Map();
  function styleData(style) {
    const data = cleanStyle(style);
    const image = data.image && path.join(dir, data.image);
    if (image && existsSync(image)) data.src = 'data:image/png;base64,' + readFileSync(image,'base64');
    return data;
  }
  function stationery(id, owner, sample) {
    const old = editors.get(id);
    if (old) { old.show(); old.focus(); return; }
    const editor = panel('style', {title:id ? 'Style this note' : 'New note defaults',
      width:740, height:515, minWidth:645, minHeight:510, parent:owner}, async (op, value) => {
      if (op === 'init') {
        const data = store.load();
        return {pens, style:styleData(data.styles?.[id] ?? data.stationery), sample, individual:!!id};
      }
      if (op === 'import') {
        const result = await dialog.showOpenDialog(editor,{properties:['openFile'],
          filters:[{name:'Paper texture',extensions:['png','jpg','jpeg','webp']}]});
        if (result.canceled) return;
        const img = nativeImage.createFromPath(result.filePaths[0]);
        if (img.isEmpty()) throw Error('Cannot read that picture.');
        const {width,height} = img.getSize();
        const png = Math.max(width,height) > 1400 ? img.resize(width>height ? {width:1400} : {height:1400}) : img;
        const image = randomUUID()+'.png';
        writeFileSync(path.join(dir,image),png.toPNG(),{mode:0o600});
        return {image,src:png.toDataURL()};
      }
      if (op === 'save') {
        const data = store.load(), style = cleanStyle(value.style);
        delete style.src;
        if (!id || value.makeDefault) data.stationery = style;
        if (id && data.open[id]) {
          (data.styles ??= {})[id] = style;
          owner.webContents.send('update', {style:styleData(style)});
        }
        store.save(data);
        editor.close();
      }
    });
    editors.set(id,editor);
    editor.on('closed', () => editors.delete(id));
  }
  function showSettings() {
    if (settings && !settings.isDestroyed()) { settings.show(); settings.focus(); return; }
    settings = panel('settings', {title:'Clippit commands', width:835, height:548, minWidth:700, minHeight:480}, (op, value) => {
      if (op === 'init') return {actions: store.load().actions, defaults};
      if (op === 'stationery') return stationery(null,settings);
      if (op === 'assistant') return startAssistant?.();
      if (op === 'folder') return shell.openPath(store.notes);
      if (op === 'save') store.save({...store.load(), actions: validate(value)});
      if (op === 'run') execute(value);
    });
  }

  function photoData(id) {
    const image = store.image(id);
    return existsSync(image) ? 'data:image/png;base64,' + readFileSync(image,'base64') : null;
  }
  function pngFrom(img) {
    if (!img || img.isEmpty()) return null;
    const {width,height} = img.getSize();
    const sized = Math.max(width,height) > 1400 ? img.resize(width>height ? {width:1400} : {height:1400}) : img;
    return sized.toPNG();
  }
  async function clipboardPhoto() {
    const items = await clipboard.read();
    for (const item of items) {
      const mime = ['image/png','image/jpeg','image/webp','image/gif'].find(type => item.types.includes(type));
      if (mime) {
        const blob = await item.getType(mime);
        const png = pngFrom(nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer())));
        if (png) return png;
      }
      if (item.types.includes('text/uri-list')) {
        const list = await (await item.getType('text/uri-list')).text();
        for (const line of list.split(/\r?\n/)) {
          const uri = line.trim();
          if (!uri || uri.startsWith('#')) continue;
          try {
            const file = fileURLToPath(uri);
            if (existsSync(file)) {
              const png = pngFrom(nativeImage.createFromPath(file));
              if (png) return png;
            }
          } catch {}
        }
      }
    }
    return null;
  }
  function nextSpot(width, height) {
    const a = area(), occupied = Object.values(store.load().open);
    const cols = Math.max(1, Math.floor(a.width / (width+10))), rows = Math.max(1, Math.floor(a.height / (height+10)));
    let bounds;
    for (let index = 0; index <= occupied.length; index++) {
      const offset = Math.floor(index / (rows*cols)) % 5 * 9;
      bounds = {x:a.x+16+index%cols*(width+10)+offset, y:a.y+16+Math.floor(index/cols)%rows*(height+10)+offset,
        width, height};
      if (!occupied.some(b => b.x === bounds.x && b.y === bounds.y)) break;
    }
    return bounds;
  }
  function sticky(id, bounds) {
    const file = store.file(id), image = store.image(id);
    if (!existsSync(file)) return;
    if (!screen.getAllDisplays().some(({workArea:a}) => bounds.x >= a.x && bounds.y >= a.y &&
        bounds.x < a.x+a.width-60 && bounds.y < a.y+a.height-40))
      bounds = {...bounds, x:area().x+30, y:area().y+30};
    let text = readFileSync(file, 'utf8');
    const saved = store.load();
    const polaroid = existsSync(image);
    if (!saved.styles?.[id]) {
      (saved.styles ??= {})[id] = cleanStyle({...saved.stationery, ...(polaroid && {kind:'polaroid', layout:'chin'})});
      store.save(saved);
    } else if (polaroid && saved.styles[id].kind !== 'polaroid') {
      saved.styles[id] = cleanStyle({...saved.styles[id], kind:'polaroid', layout:saved.styles[id].layout || 'chin'});
      store.save(saved);
    }
    const polaroidWindow = polaroid || store.load().styles[id]?.kind === 'polaroid';
    const w = panel('note', {...bounds, frame:false, transparent:true, hasShadow:false,
      backgroundColor:'#00000000', minWidth:polaroidWindow ? 250 : 246, minHeight:polaroidWindow ? 292 : 205,
      // Notes live on the desktop: keep them out of Alt-Tab, Task View, the taskbar and Mission Control.
      skipTaskbar:true, hiddenInMissionControl:true, ...(process.platform === 'win32' && {type:'toolbar'}),
      title: polaroidWindow ? 'Clippit polaroid' : 'Clippit note'}, (op, value) => {
      if (op === 'init') return {text,id,style:styleData(store.load().styles[id]),windows:process.platform === 'win32',
        photo:photoData(id)};
      if (op === 'stationery') return stationery(id,w,text);
      if (op === 'edit' && typeof value === 'string') {
        if (readFileSync(file, 'utf8') !== text) throw Error('File changed in another editor. Reopen it before editing.');
        const previous = text;
        writeFileSync(file, value);
        text = value;
        // Only the photo stores the link. Look it up in reverse for sticky edits.
        const {styles} = store.load();
        const peer = styles[id]?.mate ?? Object.keys(styles).find(key => styles[key].mate === id);
        if (peer && existsSync(store.file(peer)) && readFileSync(store.file(peer),'utf8') === previous)
          writeFileSync(store.file(peer), value);
      }
      if (op === 'layout') {
        const data = store.load(), style = cleanStyle(data.styles[id] || {});
        const order = ['chin','photo','pair'];
        const layout = order[(order.indexOf(style.layout || 'chin') + 1) % order.length];
        style.kind = 'polaroid';
        style.layout = layout;
        if (layout === 'pair' && text.trim()) {
          if (!style.mate || !existsSync(store.file(style.mate))) {
            const mateBounds = nextSpot(280, 280);
            mateBounds.x = Math.min(bounds.x + bounds.width - 40, area().x + area().width - 290);
            mateBounds.y = bounds.y + 36;
            style.mate = store.create(text, mateBounds);
            sticky(style.mate, mateBounds);
          }
        } else if (style.mate) {
          // Keep a divergent sticky as an independent note. The file watcher
          // may not have delivered the last edit to this window yet.
          const mateFile = store.file(style.mate);
          text = readFileSync(file, 'utf8');
          w.webContents.send('update', text);
          if (existsSync(mateFile) && readFileSync(mateFile, 'utf8') === text)
            unlinkSync(mateFile);
          delete style.mate;
        }
        const latest = store.load();
        latest.styles[id] = style;
        store.save(latest);
        w.webContents.send('update', {style:styleData(style), photo:photoData(id)});
        return layout;
      }
      if (op === 'pin') { w.setAlwaysOnTop(!w.isAlwaysOnTop()); return w.isAlwaysOnTop(); }
      if (op === 'close') w.close();
      if (op === 'open') {
        if (process.platform === 'win32') spawn('notepad.exe',[file],{stdio:'ignore'}).on('error',error);
        else return shell.openPath(file);
      }
    });
    watchFile(file, {interval:500}, () => {
      if (w.isDestroyed()) return;
      if (!existsSync(file)) {
        try { unlinkSync(image); } catch {}
        return w.close();   // note file removed → sticky goes away
      }
      let next;
      try { next = readFileSync(file,'utf8'); } catch { return; }
      if (next !== text) { text = next; w.webContents.send('update', text); }
    });
    if (polaroid) watchFile(image, {interval:500}, () => {
      if (w.isDestroyed()) return;
      if (!existsSync(image) || !existsSync(file)) return w.close();
      w.webContents.send('update', {style:styleData(store.load().styles[id]), photo:photoData(id)});
    });
    function remember() {
      const data = store.load();
      data.open[id] = w.getBounds();
      store.save(data);
    }
    w.on('moved', remember);
    w.on('resized', remember);
    w.on('closed', () => {
      unwatchFile(file);
      unwatchFile(image);
      if (!quitting) {
        const data = store.load();
        delete data.open[id];
        delete data.styles?.[id];
        store.save(data);
      }
    });
  }

  async function execute(raw) {
    try {
      if (raw === '!settings') return showSettings();
      const action = match(raw, validate(store.load().actions));
      if (action.type === 'settings') return showSettings();
      if (action.type === 'web') return await shell.openExternal(action.url);
      if (action.type === 'note') {
        const parsed = splitImageJot(action.text);
        let png = null, caption = action.text;
        if (parsed.path) {
          const resolved = parsed.path.startsWith('~') ? path.join(homedir(), parsed.path.slice(1)) : parsed.path;
          if (existsSync(resolved)) {
            png = pngFrom(nativeImage.createFromPath(resolved));
            if (png) caption = parsed.caption;
          }
        }
        if (!png) {
          png = await clipboardPhoto();
          if (png) caption = parsed.path ? action.text : parsed.caption;
        }
        if (!png && !caption.trim()) throw Error('Type a note after the prefix, or copy an image first.');
        const polaroid = !!png;
        const bounds = nextSpot(polaroid ? 292 : 320, polaroid ? 352 : 320);
        const id = store.create(caption, bounds, png);
        if (polaroid) {
          const data = store.load();
          (data.styles ??= {})[id] = cleanStyle({...data.stationery, kind:'polaroid', layout:'chin'});
          store.save(data);
        }
        sticky(id, bounds);
        for (const [program,...args] of action.commands ?? [])
          spawn(program, args.map(v => v.replaceAll('{note}', () => store.file(id)).replaceAll('{text}', () => caption)),
            {cwd:homedir(), detached:true, stdio:'ignore', shell:false, windowsHide:true}).on('error', error).unref();
        return;
      }
      const grid = tiles(area(), action.commands.length);
      action.commands.forEach(([program,...args], i) => {
        if (action.type === 'tiles') terminal(program, args, grid[i]);
        else spawn(program, args, {cwd:homedir(), detached:true, stdio:'ignore', shell:false}).on('error', error).unref();
      });
    } catch (e) { error(e); }
  }
  const saved = store.load();
  for (const [id,bounds] of Object.entries(saved.open)) {
    if (existsSync(store.file(id))) sticky(id, bounds);
    else delete saved.open[id];
  }
  store.save({...store.load(),open:saved.open});
  return execute;
}

function terminal(program, args, bounds) {
  let proc, starting = false;
  const w = panel('terminal', {...bounds, title:program, backgroundColor:'#151822'}, async (op, value) => {
    if (op === 'input') return proc?.write(value);
    if (op === 'resize') return proc?.resize(value.cols, value.rows);
    if (op !== 'init' || starting) return;
    starting = true;
    const {default:pty} = await import('node-pty');
    if (w.isDestroyed()) return;
    const env = {...process.env, TERM:'xterm-256color'};
    const win = process.platform === 'win32';
    if (win) {
      // Only fixed PowerShell source is executed. User text travels in a JSON argument array.
      env.CLIPPIT_ARGV = JSON.stringify({program,args});
      env.PATH = path.join(homedir(), '.grok','bin') + ';' + (env.PATH || env.Path);
      delete env.Path;
      args = ['-NoLogo','-NoProfile','-NoExit','-Command',
        '$c=ConvertFrom-Json $env:CLIPPIT_ARGV; Remove-Item Env:CLIPPIT_ARGV; ' +
        '$p=Get-Command $c.program -ErrorAction Stop; ' +
        'if ($p.Extension -in ".cmd",".bat") {throw "Use a native executable or PowerShell script instead of a batch file"}; ' +
        '$a=@($c.args); if ($PSVersionTable.PSVersion.Major -lt 7) { $a=@($a | ForEach-Object { $_.Replace([string][char]34,([string][char]92+[char]34)) }) }; & $p @a'];
      program = 'powershell.exe';
    } else {
      env.PATH = [env.PATH, '/opt/homebrew/bin','/usr/local/bin',path.join(homedir(),'.local/bin'),path.join(homedir(),'.grok/bin')].join(':');
    }
    proc = pty.spawn(program, args, {...value, useConptyDll:win, cwd:homedir(), env, name:'xterm-256color'});
    proc.onData(data => { if (!w.isDestroyed()) w.webContents.send('update',data); });
    proc.onExit(({exitCode}) => {
      proc = null;
      if (!w.isDestroyed()) w.webContents.send('update','\r\nExited (' + exitCode + ')');
    });
  });
  w.on('closed', () => proc?.kill());
}
