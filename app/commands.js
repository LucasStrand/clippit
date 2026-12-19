const $ = id => document.getElementById(id);
const kind = new URLSearchParams(location.search).get('kind');
$(kind).hidden = false;
const {call,listen} = window.panel;

if (kind === 'settings' || kind === 'style') {
  document.body.classList.add('classic');
  if (new URLSearchParams(location.search).get('luna') === '1') {
    document.body.classList.add('luna');
    const sync = () => document.body.classList.toggle('inactive', !document.hasFocus());
    window.addEventListener('focus',sync);
    window.addEventListener('blur',sync);
    sync();
    listen(({maximized}) => document.body.classList.toggle('maximized',maximized));
  }
  $('caption').hidden = false;
  $('windowTitle').textContent = kind === 'style' ? 'Clippit - Note Properties' : 'Clippit - Desktop Commands';
  for (const op of ['minimize','maximize','dismiss']) $(op).onclick = () => call(op);
}

async function settings() {
  $('cancel').onclick = () => call('dismiss');
  const {actions,defaults} = await call('init');
  const main = document.querySelector('main');
  const feedback = text => { $('feedback').textContent = text; };
  const labels = {note:'Sticky note',web:'Web search',tiles:'Tiled terminals',run:'Run programs'};
  function row(action) {
    const item = document.createElement('details');
    item.innerHTML = '<summary><code></code><span></span><small></small></summary>' +
      '<div class="editor"><div class="line"><input aria-label="Prefix"><input aria-label="Name">' +
      '<select aria-label="Action"></select><button>Remove</button></div>' +
      '<input placeholder="Home URL" aria-label="Home URL"><input placeholder="Search URL with {text}" aria-label="Search URL">' +
      '<p>One JSON array per line. Each starts with a program or script, followed by its arguments. Only add programs you trust.</p>' +
      '<textarea aria-label="Commands" spellcheck="false"></textarea><label><input type="checkbox"> Enabled</label></div>';
    const [key,name,home,url,enabled] = item.querySelectorAll('input');
    const select = item.querySelector('select'), commands = item.querySelector('textarea');
    for (const [type,label] of Object.entries(labels)) select.add(new Option(label,type));
    enabled.checked = action.enabled !== false;
    key.value = action.key;
    name.value = action.name;
    select.value = action.type;
    home.value = action.home || '';
    url.value = action.url || '';
    commands.value = (action.commands || [['my-program','{text}']]).map(c => JSON.stringify(c)).join('\n');
    function preview() {
      item.querySelector('code').textContent = key.value || 'Prefix';
      item.querySelector('span').textContent = name.value || 'New shortcut';
      item.querySelector('small').textContent = enabled.checked ? labels[select.value] : 'Disabled';
      item.classList.toggle('disabled', !enabled.checked);
      item.dataset.type = select.value;
      home.hidden = url.hidden = select.value !== 'web';
      commands.hidden = item.querySelector('p').hidden = !['tiles','run'].includes(select.value);
    }
    item.read = () => {
      const result = {key:key.value, name:name.value, type:select.value, enabled:enabled.checked};
      if (!home.hidden) Object.assign(result, {home:home.value,url:url.value});
      if (!commands.hidden) result.commands = commands.value.split('\n').filter(s => s.trim()).map(s => JSON.parse(s));
      else if (select.value === 'note' && action.commands) result.commands = action.commands; // kept from commands.json
      return result;
    };
    item.ontoggle = () => { if (item.open) item.scrollIntoView({block:'nearest'}); };
    item.oninput = () => { preview(); feedback('Unsaved changes'); };
    item.querySelector('button').onclick = () => { item.remove(); feedback('Unsaved changes'); };
    preview();
    main.append(item);
    return item;
  }
  actions.forEach(row);
  $('add').onclick = () => {
    const item = row({type:'run',key:'',name:''});
    item.open = true;
    item.scrollIntoView();
    item.querySelector('input').focus();
  };
  $('reset').onclick = () => { main.replaceChildren(); defaults.forEach(row); feedback('Save to restore defaults'); };
  $('save').onclick = async () => {
    try { await call('save', [...main.children].map(item => item.read())); feedback('Saved'); }
    catch(e) { feedback(e.message); }
  };
  $('assistant').onclick = () => call('assistant');
  $('stationery').onclick = () => call('stationery');
  $('folder').onclick = () => call('folder');
  document.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    await call('run',$('query').value);
    $('query').value = '';
  };
}

async function terminal() {
  const term = new Terminal({fontSize:14, theme:{background:'#151822'}, cursorBlink:true});
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open($('terminal'));
  fit.fit();
  listen(data => term.write(data));
  term.onData(data => call('input', data));
  term.onResize(size => call('resize',size));
  window.onresize = () => fit.fit();
  term.focus();
  try { await call('init',{cols:term.cols,rows:term.rows}); }
  catch(e) { term.writeln(e.message); }
}

async function popup() {
  const root = $('popup'), stack = [];
  let depth = 0;
  function show(items, back) {
    root.replaceChildren();
    function row(name, icon, invoke, disabled = false) {
      const b = document.createElement('button');
      b.setAttribute('role','menuitem');
      b.disabled = disabled;
      b.dataset.icon = icon;
      b.textContent = name;
      b.onclick = invoke;
      b.onmouseenter = () => b.focus();
      root.append(b);
      return b;
    }
    if (back) row('Back', '\u25c0', previous);
    for (const item of items) {
      if (item.type === 'separator') { root.append(document.createElement('hr')); continue; }
      const mark = item.checked ? (item.type === 'radio' ? '\u25cf' : '\u2713') : '';
      const button = row(item.label,mark,() => {
        if (item.submenu) {
          stack.push({items, index:[...root.children].indexOf(button)});
          show(item.submenu,true);
        } else call('choose',item.key);
      },item.enabled === false);
      if (item.sublabel) button.title = item.sublabel;
      if (item.submenu) button.setAttribute('aria-haspopup','menu');
      if (item.type === 'radio' || item.type === 'checkbox') {
        button.setAttribute('role','menuitem'+item.type);
        button.setAttribute('aria-checked',!!item.checked);
      }
    }
    root.scrollTop = 0;
    root.querySelector('button:enabled')?.focus();
  }
  function previous() {
    const parent = stack.pop();
    if (!parent) return call('cancel');
    show(parent.items,stack.length > 0);
    root.children[parent.index]?.focus();
  }
  document.onkeydown = e => {
    const buttons = [...root.querySelectorAll('button:enabled')];
    const i = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'ArrowLeft') previous();
    else if (e.key === 'ArrowRight' && buttons[i]?.hasAttribute('aria-haspopup')) buttons[i].click();
    else if (e.key === 'ArrowDown') buttons[(i+1)%buttons.length]?.focus();
    else if (e.key === 'ArrowUp') buttons[(i-1+buttons.length)%buttons.length]?.focus();
    else if (e.key === 'End') buttons.at(-1)?.focus();
    else if (e.key === 'Home') buttons[0]?.focus();
    else return;
    e.preventDefault();
  };
  show(await call('init'));
}

({note,style:styleEditor,settings,terminal,popup})[kind]();
