import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, renameSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

export const defaults = [
  { key: '#', name: 'Sticky note', type: 'note' },
  ...[
    ['!g', 'Google', 'https://www.google.com/', 'search?q='],
    ['!ai', 'ChatGPT', 'https://chatgpt.com/', '?q='],
    ['!ant', 'Claude', 'https://claude.ai/new', '?q='],
    ['!xai', 'Grok', 'https://grok.com/', '?q='],
    ['!alphabet', 'Gemini', 'https://gemini.google.com/app', '?q='],
  ].map(([key, name, home, search]) => ({ key, name, type: 'web', home, url: home + search + '{text}' })),
  { key: '!ai4', name: 'Ask four assistants', enabled: false, type: 'tiles', commands: [
    ['claude', '--', '{text}'], ['codex', '--', '{text}'], ['agy', '-i', '{text}'], ['grok', '--', '{text}'],
  ] },
];

export function validate(actions) {
  if (!Array.isArray(actions)) throw Error('Expected a list of shortcuts.');
  const used = new Set(['!settings']);
  for (const a of actions) {
    if (typeof a.key !== 'string' || !/^[^\s\w][^\s]*$/u.test(a.key) || used.has(a.key.toLowerCase()))
      throw Error('Use a unique prefix starting with punctuation. !settings is reserved.');
    used.add(a.key.toLowerCase());
    if (a.enabled !== undefined && typeof a.enabled !== 'boolean') throw Error('Invalid enabled state.');
    if (typeof a.name !== 'string' || !a.name.trim()) throw Error('Give every shortcut a name.');
    if (a.type === 'web') {
      for (const value of [a.home, a.url]) {
        if (!/^https?:\/\//i.test(value) || new URL(value).hostname.includes('{'))
          throw Error('Enter a web address starting with https:// or http://.');
      }
    } else if (a.type === 'tiles' || a.type === 'run' || (a.type === 'note' && a.commands !== undefined)) {
      // A note may also run programs after it is made ({text} = the note, {note} = its file).
      if (!Array.isArray(a.commands) || !a.commands.length || a.commands.length > 16 ||
          a.commands.some(c => !Array.isArray(c) || !c.length || c.some(v => typeof v !== 'string' || v.includes('\0')) ||
            !c[0].trim() || c[0].includes('{text}') || c[0].includes('{note}')))
        throw Error('Provide 1–16 commands, each an array of a program and its arguments.');
    } else if (a.type !== 'note') throw Error('Unknown action.');
  }
  return actions;
}

export function match(raw, actions = defaults) {
  if (raw.toLowerCase() === '!settings') return { type: 'settings' };
  const action = [...actions].sort((a,b) => b.key.length - a.key.length).find(a =>
    raw.toLowerCase().startsWith(a.key.toLowerCase()) &&
    (a.type === 'note' || !raw[a.key.length] || /\s/.test(raw[a.key.length])));
  if (!action) throw Error('Unknown shortcut. Try !settings.');
  if (action.enabled === false) throw Error('This shortcut is disabled. Enable it in !settings.');
  const text = raw.slice(action.key.length).trim();
  if (action.type === 'web') return { type: 'web', url: text ? action.url.replaceAll('{text}', () => encodeURIComponent(text)) : action.home };
  const fill = c => c.map(v => v.replaceAll('{text}', () => text));
  if (action.type === 'note') return action.commands ? { type: 'note', text, commands: action.commands.map(fill) } : { type: 'note', text };
  return { type: action.type, commands: action.commands.map(fill) };
}

export function tiles({x,y,width,height}, count) {
  const cols = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / cols);
  return Array.from({length: count}, (_, i) => {
    const row = Math.floor(i / cols), col = i % cols, n = Math.min(cols, count - row * cols);
    const left = j => Math.round(j * width / n), top = j => Math.round(j * height / rows);
    return { x: x + left(col), y: y + top(row), width: left(col+1)-left(col), height: top(row+1)-top(row) };
  });
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;

function unquote(value) {
  return value.replace(/^(['"])(.*)\1$/, '$2');
}

function looksLikeImagePath(value) {
  const path = unquote(value);
  return IMAGE_EXT.test(path) && !/\s/.test(path) && (path.includes('\\') || path.includes('/') || /^[a-z]:/i.test(path) || path.startsWith('~') || path.startsWith('.'));
}

export function splitImageJot(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return { caption: '', path: null };
  if (looksLikeImagePath(trimmed))
    return { caption: '', path: unquote(trimmed) };
  const quoted = trimmed.match(/^(.*?)(?:\s+)["']([^"']+)["']$/);
  if (quoted && IMAGE_EXT.test(quoted[2])) return { caption: quoted[1].trim(), path: quoted[2] };
  const parts = trimmed.match(/^(.*\S)\s+(\S+)$/);
  if (parts && looksLikeImagePath(parts[2])) return { caption: unquote(parts[1]).trim(), path: unquote(parts[2]) };
  return { caption: trimmed, path: null };
}

export function storage(dir) {
  const notes = path.join(dir, 'notes'), config = path.join(dir, 'commands.json');
  mkdirSync(notes, { recursive: true });
  const file = id => path.join(notes, id + '.txt');
  const image = id => path.join(notes, id + '.png');
  function load() {
    if (!existsSync(config)) return { actions: structuredClone(defaults), open: {} };
    const data = JSON.parse(readFileSync(config, 'utf8'));
    for (const action of data.actions) {
      if (action.key.toLowerCase() === '!ai4' && action.enabled === undefined) action.enabled = false;
    }
    return data;
  }
  function save(data) {
    writeFileSync(config + '.tmp', JSON.stringify(data, null, 2), {mode: 0o600});
    renameSync(config + '.tmp', config);
  }
  function create(text, bounds, png) {
    const id = randomUUID(), data = load();
    writeFileSync(file(id), text, {flag: 'wx', mode: 0o600});
    if (png) writeFileSync(image(id), png, {flag: 'wx', mode: 0o600});
    data.open[id] = bounds;
    save(data);
    return id;
  }
  return { notes, file, image, load, save, create };
}
