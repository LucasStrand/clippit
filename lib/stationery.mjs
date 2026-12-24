export const pens = {
  Ballpoint: {font:'Caveat', ink:'#203876', size:32, variation:65},
  Fountain: {font:'Marck Script', ink:'#122d49', size:28, variation:9},
  Pencil: {font:'Kalam', ink:'#464243', size:25, variation:85},
  Fineliner: {font:'Patrick Hand', ink:'#232527', size:27, variation:34},
  Brush: {font:'Kaushan Script', ink:'#862634', size:25, variation:38},
  Marker: {font:'Permanent Marker', ink:'#242633', size:23, variation:51},
};
export const initial = {pen:'Ballpoint', ...pens.Ballpoint, paper:'Lemon', tint:'#fcda93', tilt:1.6};

export function cleanStyle(input) {
  const s = {...initial, ...input};
  if (!Object.hasOwn(pens,s.pen) || !/^#[a-f\d]{6}$/i.test(s.ink) || !/^#[a-f\d]{6}$/i.test(s.tint) ||
      typeof s.font !== 'string' || !s.font.trim() || s.font.length > 120 ||
      !['Lemon','Rose','Mint','Sky','Cream','Lilac','Tint','Image'].includes(s.paper) ||
      (s.image && !/^[a-f0-9-]{36}\.png$/.test(s.image)) ||
      (s.kind && !['sticky','polaroid'].includes(s.kind)) ||
      (s.layout && !['chin','photo','pair'].includes(s.layout)) ||
      (s.mate && !/^[a-f0-9-]{36}$/.test(s.mate))) throw Error('Invalid stationery');
  for (const [k,min,max] of [['size',14,54],['variation',0,100],['tilt',0,4]]) {
    if (!Number.isFinite(s[k]) || s[k]<min || s[k]>max) throw Error('Invalid '+k);
  }
  return s;
}
