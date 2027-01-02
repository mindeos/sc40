// Dibujos de la recreativa («Maze»). Parten de los del juego original de Cait (el perro y la estrella son los suyos, píxel
// a píxel; el manzano, la manzana y la hierba con flores están redibujados a partir de los suyos) y llevan el contorno de
// tinta del resto del juego, todos con el mismo tamaño de píxel. Cada casilla mide CELL píxeles.
import { PX, rng } from './art.js';

export const CELL = 38;
const INK = '#2b2320';

const DOG = {
  pal: {'a': '#b07d4d', 'b': '#5c452f', 'c': '#c19770', 'd': '#91653b', 'e': '#a36c39', 'f': '#000000', 'g': '#cfc0c0', 'h': '#342b20'},
  rows: [
    '................aaaaa...bbb.....',
    '............aaaaaaaaccbbaaab....',
    '......bbbbaaaaaaaaaaaaccccaab...',
    '.....bbdeeaaaaaaaaaaaacccccaab..',
    '....bdddeeaaaaaaaaaaaaacccccaab.',
    '...bddeeeaaaaaaaaaaaaaaaaacccab.',
    '...dddeeaaabaaaaaaaaaaaaaaaaccd.',
    '..bdddeeaabaaaaaaaaaaaaaaaaacca.',
    '.bdddddeaabaaaaafgaaaaaafgaaaaca',
    '.bdddddaaabaaaaaffaaaaaaffaaaaca',
    '..dddddaaabaaaaaaaaaaaaaaaaaaaab',
    '..bbbdddaabaaaaaaaahhhhaaaaaaaaa',
    '....bbddbbaaaaaaaaaahhhaaaaaaaaa',
    '..b..dbbbaaaaaaaaaaaaaaaaaaaaaaa',
    '.bab.dddddaaaaaaaaaaaaaaaaaaaaaa',
    'bddb..ddddaaaaaaabaaabaabaaaaaa.',
    'bddab..ddddaaaaaaabbbabbaaaaaab.',
    '.bddabbbdddddaaaaaaaaaaaaaaaab..',
    '..bddaaaaddddddaaaaaaaaaaaaab...',
    '...bddddddddddddaaaaaaaaaaab....',
    '....bbbbbbdddddddaaaaaaaabb.....',
    '..........bbbbbbbbbbbbbbb.......',
  ],
};
const STAR = {
  pal: {'a': '#ff9000', 'b': '#ffe36d', 'c': '#fece00', 'd': '#ffb600'},
  rows: [
    '.......a.......',
    '......aba......',
    '......aba......',
    '.....abcca.....',
    '.....abcda.....',
    'aaaaaccccdaaaaa',
    'abbbbccccccccda',
    '.accccccbcccda.',
    '..acbccbcccda..',
    '...accccccda...',
    '...aaccdcbaa...',
    '..acccdadccda..',
    '..acdda.adcda..',
    '.addaa...aadda.',
    '.aaa.......aaa.',
  ],
};

function decode({ pal, rows }) {
  const p = new PX(rows[0].length, rows.length);
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') p.set(x, y, pal[c]); }));
  return p;
}
// Dobla el tamaño redondeando los escalones (Scale2x), para que la estrella no quede con píxeles más gordos que el resto
function double(o) {
  const p = new PX(o.w * 2, o.h * 2);
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const e = o.get(x, y), b = o.get(x, y - 1), d = o.get(x - 1, y), f = o.get(x + 1, y), h = o.get(x, y + 1), ok = b !== h && d !== f;
    p.set(x * 2, y * 2, ok && d === b ? d : e).set(x * 2 + 1, y * 2, ok && b === f ? f : e);
    p.set(x * 2, y * 2 + 1, ok && d === h ? d : e).set(x * 2 + 1, y * 2 + 1, ok && h === f ? f : e);
  }
  return p;
}
const framed = (o) => new PX(o.w + 2, o.h + 2).blit(o, 1, 1).outline(INK); // con sitio para el contorno

function apple(R, D, H) {
  const p = new PX(26, 28);
  p.ell(8.5, 16, 7, 8, D).ell(17.5, 16, 7, 8, D).rect(8, 10, 10, 15, D).ell(8.5, 14.5, 7, 7, R).ell(17.5, 14.5, 7, 7, R).rect(8, 9, 10, 12, R);
  p.rect(4, 11, 3, 2, H).rect(3, 13, 2, 3, H).px(H, [9, 17], [14, 14], [18, 18], [20, 12], [12, 20]).rect(11, 8, 4, 2, D);
  p.rect(12, 4, 2, 6, '#1f8a4c').ell(10, 4, 2.2, 3.4, '#35d463').ell(17, 5, 3.6, 2, '#1fa35c');
  return p.outline(INK);
}

// La misma estrella a tamaño natural, para el mapa del juego y los iconos del menú
export const smallStar = () => framed(decode(STAR));

export const MAZE_ART = {
  dog: () => framed(decode(DOG)),
  star: () => framed(double(decode(STAR))),
  apple: () => apple('#ff463c', '#d92849', '#ff9a70'),
  gold: () => apple('#ffc928', '#e08a1a', '#fff0a8'),
  tree() {
    const p = new PX(38, 38), G = '#3f9a3a', D = '#266b45', L = '#79c142', T = '#8a5234';
    p.ell(19, 34, 11, 2.6, '#6fae45');
    p.rect(16, 25, 6, 9, T).rect(13, 32, 3, 2, T).rect(22, 32, 3, 2, T).rect(20, 26, 2, 8, '#6b3c26');
    p.ell(11, 19, 9.5, 8, D).ell(27, 19, 9.5, 8, D).ell(24, 10, 9, 8, D).ell(14, 11, 10, 8, D);
    p.ell(11, 17, 8.5, 6.5, G).ell(26, 17, 8.5, 6.5, G).ell(24, 9, 8, 6.5, G).ell(14, 10, 9, 7, G);
    p.ell(12, 8, 5, 3, L).ell(25, 6, 4, 2.6, L).ell(8, 15, 3.4, 2, L).ell(24, 15, 4, 2, L);
    for (const [x, y] of [[10, 5], [18, 9], [27, 8], [6, 17], [14, 20], [22, 18], [30, 19]]) p.rect(x, y, 3, 3, '#c8373f').px('#ff9a70', [x, y]);
    return p.outline(INK);
  },
  hog() {
    const p = new PX(32, 24), S = '#7d6045', L = '#a5835f', F = '#e0bd92';
    p.ell(14, 13, 12, 9, S);
    for (const [x, y] of [[4, 8], [8, 5], [13, 3], [18, 4], [22, 7], [2, 13]]) p.line(x, y, x - 2, y - 2, S);
    for (const [x, y] of [[6, 10], [10, 7], [15, 6], [8, 14], [12, 11], [17, 10], [5, 17], [11, 17], [15, 14]]) p.line(x, y, x - 1, y - 2, L);
    p.ell(23, 16, 6, 5, F).rect(8, 21, 4, 2, F).rect(19, 21, 4, 2, F);
    p.rect(23, 13, 2, 3, '#1a1412').px('#fff', [24, 13]).rect(28, 15, 2, 2, '#1a1412');
    return p.outline(INK);
  },
  hole1: () => hole('#e2574c'),
  hole2: () => hole('#3f8fd8'),
  sprout() {
    const p = new PX(32, 26);
    p.ell(16, 19, 12, 5, '#91653b').ell(16, 18, 10, 3.5, '#b07d4d');
    p.rect(15, 9, 2, 9, '#1f8a4c').ell(11, 8, 5, 3, '#5cb83a').ell(21, 6, 5, 3, '#3f9a3a').rect(9, 7, 3, 1, '#a4dd5e').rect(19, 5, 3, 1, '#8fce52');
    return p.outline(INK);
  },
  fence() {
    const p = new PX(38, 34), W = '#c8935a', D = '#a5733f';
    p.rect(1, 12, 36, 4, D).rect(1, 23, 36, 4, D);
    for (const x of [2, 11, 20, 29]) p.rect(x, 6, 6, 26, W).rect(x + 1, 4, 4, 2, W).rect(x + 4, 6, 2, 26, D).px(INK, [x + 2, 13], [x + 2, 24]);
    return p.outline(INK);
  },
  posts() {
    const p = new PX(38, 34);
    for (const x of [1, 33]) p.rect(x, 8, 4, 24, '#c8935a').rect(x + 3, 8, 1, 24, '#a5733f');
    return p.outline(INK);
  },
  // Hierba clara con florecitas amarillas, en un mosaico de 5×5 casillas que encaja consigo mismo
  grass() {
    const n = CELL * 5, p = new PX(n, n).rect(0, 0, n, n, '#93dc58'), r = rng(40), w = (v) => (v + n) % n;
    for (let i = 0; i < 260; i++) { const x = (r() * n) | 0, y = (r() * n) | 0; p.set(x, y, '#7fca48').set(x, w(y + 1), '#7fca48'); }
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
      const x = i * CELL + 5 + ((r() * 28) | 0), y = j * CELL + 5 + ((r() * 28) | 0);
      p.rect(x - 2, y, 6, 2, '#ffe23c').rect(x, y - 2, 2, 6, '#ffe23c').rect(x - 1, y - 1, 4, 4, '#ffe23c').rect(x, y, 2, 2, '#fff6b0');
    }
    return p;
  },
};
function hole(c) {
  const p = new PX(36, 30);
  p.ell(18, 17, 16, 11, '#b07d4d').ell(18, 18, 13, 8, '#91653b').ell(18, 19, 11, 6.5, '#2c1d12');
  for (const [x, y] of [[4, 14], [9, 9], [26, 9], [31, 15], [8, 25], [27, 25]]) p.rect(x, y, 2, 2, '#c19770');
  p.rect(29, 1, 2, 12, '#5c452f').rect(21, 2, 8, 6, c);
  return p.outline(INK);
}
