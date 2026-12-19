// Stable pen pressure and baseline variation. Leave connected scripts intact.
function drawHandwriting(text, s, id) {
  const hand = $('hand');
  let seed = parseInt(id.slice(0,8),16) || 1;
  function noise() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - .5;
  }
  const amount = s.variation / 100;
  const fragment = document.createDocumentFragment();
  if (text.length > 20000 || !amount) { hand.textContent = text; hand.scrollTop = $('paper').scrollTop; return; }
  for (const word of text.split(/(\s+)/u)) {
    if (!word.trim()) { fragment.append(word); continue; }
    const span = document.createElement('span');
    span.style.top = (noise()*amount*.16)+'em';
    span.style.opacity = 1 - amount * (.5+noise()) * (s.pen === 'Pencil' ? .42 : .22);
    span.style.webkitTextStrokeWidth = (noise()+.5)*amount*.55+'px';
    if (['Caveat','Patrick Hand','Kalam','Permanent Marker'].includes(s.font) && /^[a-zA-ZÀ-ÿ]+$/.test(word) && text.length < 3000) {
      for (const letter of word) {
        const glyph = document.createElement('span');
        glyph.style.top = (noise()*amount*.095)+'em';
        glyph.style.opacity = 1 - (.5+noise())*amount*.16;
        glyph.textContent = letter;
        span.append(glyph);
      }
    } else span.textContent = word;
    fragment.append(span);
  }
  hand.replaceChildren(fragment);
  hand.scrollTop = $('paper').scrollTop;
}

const papers = {
  Lemon:['#ffe681','none'], Rose:['#ffafbb','hue-rotate(-59deg) saturate(.78)'],
  Mint:['#a8edbd','hue-rotate(86deg) saturate(.58)'], Sky:['#a4d9fa','hue-rotate(150deg) saturate(.68)'],
  Cream:['#f7edd1','saturate(.24) brightness(1.06)'], Lilac:['#d4b8ff','hue-rotate(220deg) saturate(.6)'],
};
function paint(s, id, photo) {
  const sheet = document.querySelector('.sheet'), texture = sheet.querySelector('.texture');
  const paper = $('paper');
  const polaroid = !!(photo || s.kind === 'polaroid');
  const layout = polaroid ? (s.layout || 'chin') : '';
  const angle = (parseInt(id.slice(0,2),16) % 2 ? 1 : -1) * (polaroid ? Math.max(s.tilt, 1.8) : s.tilt);
  sheet.classList.toggle('polaroid', polaroid);
  sheet.dataset.layout = layout;
  sheet.style.transform = 'rotate('+angle+'deg)';
  sheet.style.setProperty('--ink', polaroid && layout === 'photo' ? '#f7f1e4' : s.ink);
  sheet.style.setProperty('--size', (polaroid ? Math.min(s.size, 26) : s.size)+'px');
  sheet.style.setProperty('--writing','"'+CSS.escape(s.font)+'", cursive');
  texture.style.filter = papers[s.paper]?.[1] || 'none';
  texture.style.backgroundImage = s.paper === 'Image' && s.src ? 'url("'+s.src+'")' : '';
  texture.style.backgroundColor = s.paper === 'Tint' ? s.tint : '';
  texture.classList.toggle('tinted',s.paper === 'Tint');
  sheet.dataset.pen = s.pen;
  const frame = sheet.querySelector('.photo'), img = frame?.querySelector('img');
  if (frame) frame.hidden = !polaroid;
  if (img && photo) img.src = photo;
  for (const tape of sheet.querySelectorAll('.tape')) tape.hidden = !polaroid;
  const layoutBtn = $('layout');
  if (layoutBtn) {
    layoutBtn.hidden = !polaroid;
    layoutBtn.textContent = layout === 'photo' ? 'On photo' : layout === 'pair' ? 'Sticky + photo' : 'On chin';
  }
  sheet.querySelector('.writing').hidden = polaroid && layout === 'pair';
  drawHandwriting(paper.value, s, id);
}

async function note() {
  document.body.classList.add('noteWindow');
  $('note').append($('sheet').content.cloneNode(true));
  const {text,windows,id,style,photo:initialPhoto} = await call('init');
  if (initialPhoto) document.body.classList.add('polaroidWindow');
  let current = style, photo = initialPhoto;
  const paper = $('paper');
  paper.value = text;
  paint(current,id,photo);
  listen(value => {
    if (typeof value === 'string') paper.value = value;
    else {
      if (value.style) current = value.style;
      if (value.photo) photo = value.photo;
    }
    paint(current,id,photo);
  });
  paper.onkeydown = e => { if (e.key === 'Escape') paper.blur(); };
  paper.onblur = () => paint(current,id,photo);
  paper.onscroll = () => { $('hand').scrollTop = paper.scrollTop; };
  paper.oninput = async () => {
    try { await call('edit', paper.value); $('status').textContent = ''; }
    catch { $('status').textContent = 'Save failed — copy your text'; }
  };
  if (windows) $('open').textContent = 'Notepad ↗';
  $('open').onclick = () => call('open');
  $('close').onclick = () => call('close');
  $('customize').onclick = () => call('stationery');
  $('layout').onclick = async () => {
    try { current.layout = await call('layout'); paint(current,id,photo); }
    catch { $('status').textContent = 'Could not change the writing'; }
  };
  $('pin').onclick = async () => {
    const on = await call('pin');
    $('pin').setAttribute('aria-pressed', on);
    $('pin').textContent = on ? 'Unpin' : 'Pin';
  };
}

async function styleEditor() {
  const {pens,style,sample,individual} = await call('init');
  $('preview').append($('sheet').content.cloneNode(true));
  $('paper').value = sample || 'Pick up coffee,\nflowers & a card\non the way home!';
  $('paper').disabled = true;
  $('also').hidden = !individual;
  if (individual) $('heading').textContent = 'Style this note';
  for (const [name,preset] of Object.entries(pens)) {
    $('pen').add(new Option(name,name));
    $('faces').append(new Option(preset.font,preset.font));
  }
  const fields = ['pen','font','ink','size','variation','tilt','tint'];
  function preview() {
    for (const key of fields) $(key).value = style[key];
    for (const b of $('swatches').children) b.setAttribute('aria-pressed', b.title === style.paper);
    paint(style,'12345678');
  }
  for (const [name,[color]] of Object.entries(papers)) {
    const b = document.createElement('button');
    b.title = name;
    b.setAttribute('aria-label',name);
    b.style.background = color;
    b.onclick = () => { style.paper = name; preview(); };
    $('swatches').append(b);
  }
  for (const key of fields) $(key).oninput = () => {
    const field = $(key);
    style[key] = field.type === 'range' ? field.valueAsNumber : field.value;
    if (key === 'pen') Object.assign(style,pens[style.pen]);
    if (key === 'tint') style.paper = 'Tint';
    preview();
  };
  $('import').onclick = async () => {
    try {
      const result = await call('import');
      if (result) { Object.assign(style,result,{paper:'Image'}); preview(); }
    } catch { $('problem').textContent = 'Choose a readable PNG or JPEG.'; }
  };
  $('apply').onclick = async () => {
    try {
      const {src,...values} = style;
      await call('save',{style:values,makeDefault:$('makeDefault').checked});
    } catch { $('problem').textContent = 'Check the font name and try again.'; }
  };
  preview();
}
