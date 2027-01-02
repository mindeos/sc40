// «Maze», el primer juego de Colgadín, programado por Cait. Aquí van los laberintos y las reglas; lo que se ve está en
// js/scenes/maze.js. Solo se juega en la recreativa que sustituye al gachapón al llegar al 100 %.
//
// # árbol · a manzana · * estrella · @ Colgadín · A manzana dorada (abre las vallas) · = valla · 1 y 2 madrigueras (por
// parejas) · ~ hielo · , brote (crece un árbol al salir de la casilla) · h y v erizos (en horizontal y en vertical)
// `max`: pasos permitidos. `night`: a oscuras. Todos los niveles están comprobados con un buscador de soluciones.
export const LEVELS = [
  // El único laberinto del juego original, tal como lo hizo Cait. Los demás son nuevos
  { name: 'El primero', hint: 'Pick up the apples!',
    rows: ['@....#..a.', '####.#.##.', '...a.#.##.', '.###..a#..', '.a######.#', '###a#a....', '....###.#.', '.#a.#...#a', '.##.#.####', '.*#.....a#'] },
  { name: 'El segundo', hint: 'Sin todas las manzanas no hay estrella',
    rows: ['@.....###.', '#a#a#.a#..', '.#*#..#..#', '...#.#..#.', '#.#a.a#...', '#..#.#a#.#', '..#a.....a', '.#.###a#.#', '.....##...', '.#.#....#.'] },
  { name: 'El tercero', hint: 'Más árboles, más manzanas, mismo protagonista',
    rows: ['@....#a..a', '####.a##.#', '..*#.#...a', '#.#a.#.#.#', '...#...#.a', '.#..###a.#', '#..#...#..', '..#..#.a#.', '#.#.#a.##.', '.....#....'] },
  { name: 'La manzana dorada', hint: 'La manzana dorada abre las vallas',
    rows: ['....#=@...', '=##a#.#.#.', 'a#.#.#..#.', '.....#.#..', '.#.#....#.', '#...#.#.#.', '.a#...#a#.', '.#A##....a', '.#..*#.#..', '...#....##'] },
  { name: 'Madrigueras', hint: 'Sales por la madriguera del mismo color',
    rows: ['.a##...#..', '.##..#2.@.', '....#1##.#', '##.##.a2.#', '...#..###a', '.#.#.##.1.', '..##.*.#.#', '###a.##...', '#.##...##a', '.#..a#.##.'] },
  { name: 'El estanque helado', hint: 'En el hielo resbalas hasta topar',
    rows: ['.*#.......', '#~~~~#~##.', '.~~~~~~a.#', '.#~~~~~#..', '.~~#~~~##.', '.#~~#~~@#.', '#~#~~~~...', '..#.a#.##.', 'a..##....#', '#.....#...'] },
  { name: 'Brotes', hint: 'Al salir de un brote, crece un árbol',
    rows: ['..#...@..,', '.#.,#,#.#.', '........#.', '.#.#.###.,', '..#..a..#,', '#.a.##a.#,', '.#.#...#,.', '....#..#*#', '.###.##...', ',.,....#aa'] },
  { name: 'De noche', hint: 'Menos mal que la estrella brilla', night: true,
    rows: ['....#..#..', '.##...#.#.', '@#.#.#*...', '#....##a#a', '##.#a...##', '#..#.###a.', '...#....#.', 'a#..#.#...', '..#..#a#.#', '#........#'] },
  { name: 'Erizos', hint: 'Si das un paso, los erizos también',
    rows: ['a..#......', '#.#..#.#.@', '..#.#...#.', '#h..a..h.a', '.##.#.#.#.', '.....a...#', '.##.##.#..', '.#.#..##a#', '....h#.#..', '.#.#*.....'] },
  { name: 'Patas cansadas', hint: 'Solo tienes 44 pasos. ¡Piensa!', max: 44,
    rows: ['...#......', '.##*a#.#..', '...##...#.', '.#...##...', 'a.##..#.#.', '.#.@#..#a.', '.#..#.#a..', '..a#..a...', '.##..#....', 'a..a..####'] },
  { name: 'Un poco de todo', hint: 'Si te encierras, deshaz',
    rows: ['.a.....#..', '.#a#,#..#a', '..#.,.#1..', '.#.~~~#.#.', '#..#~~~...', '..#~~~~#.#', '.#.##~##*.', '#a.a#.#..#', '@##...#.#.', ',..,#,.1..'] },
  { name: 'El último', hint: 'Aquí está todo lo que has aprendido',
    rows: ['...#..#1..', 'a#,*...#.@', '..#.#.#.#.', '#.A#...h#.', 'a1#..#.#.=', '.#...#.#.#', ',...#.#...', '.#.#....#.', '#.,v#.##..', '..#..a....'] },
];

// Reglas puras (sin dibujo ni sonido). Un estado no se modifica nunca: cada paso devuelve otro, y así deshacer es
// volver al anterior.
const N = 10;
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const id = (x, y) => y * N + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

export function begin(level) {
  const cells = level.rows.join('').split('');
  const s = { x: 0, y: 0, left: [], open: false, grown: [], hogs: [], steps: 0, cells, max: level.max || 0 };
  cells.forEach((c, i) => {
    const x = i % N, y = Math.floor(i / N);
    if (c === '@') { s.x = x; s.y = y; }
    if (c === 'a' || c === 'A') s.left.push(i);
    if (c === 'h') s.hogs.push({ x, y, dx: 1, dy: 0 });
    if (c === 'v') s.hogs.push({ x, y, dx: 0, dy: 1 });
  });
  return s;
}

export function solid(s, x, y) {
  if (!inside(x, y)) return true;
  const i = id(x, y), c = s.cells[i];
  return c === '#' || (c === '=' && !s.open) || s.grown.includes(i);
}

// Da un paso. Devuelve null si no se puede; si no, { s, path, got, gold, warp, grew, end }, donde path son las casillas
// por las que pasa y end vale 'win', 'hog' (erizo), 'steps' (sin pasos) o nada.
export function step(s, dir) {
  const [dx, dy] = VEC[dir], from = id(s.x, s.y);
  if (solid(s, s.x + dx, s.y + dy)) return null;
  const n = { ...s, left: s.left.slice(), steps: s.steps + 1 };
  const r = { s: n, path: [], got: [], gold: false, warp: false, grew: false, end: null };
  if (s.cells[from] === ',') { n.grown = [...s.grown, from]; r.grew = true; }
  for (;;) {
    n.x += dx; n.y += dy;
    r.path.push([n.x, n.y]);
    const i = id(n.x, n.y), c = s.cells[i], k = n.left.indexOf(i);
    if (k >= 0) { n.left.splice(k, 1); r.got.push(i); if (c === 'A') { n.open = true; r.gold = true; } }
    if (c === '1' || c === '2') { // madriguera: se sale por su pareja
      const j = s.cells.findIndex((q, m) => q === c && m !== i);
      n.x = j % N; n.y = Math.floor(j / N); r.warp = true;
      break;
    }
    if (c !== '~' || solid(n, n.x + dx, n.y + dy)) break; // en el hielo se resbala hasta topar con algo
  }
  const stop = (x, y) => solid(n, x, y) || '*12~'.includes(s.cells[id(x, y)]);
  n.hogs = s.hogs.map((h) => {
    let { dx: hx, dy: hy } = h;
    if (stop(h.x + hx, h.y + hy)) { hx = -hx; hy = -hy; }
    if (stop(h.x + hx, h.y + hy)) return { x: h.x, y: h.y, dx: hx, dy: hy };
    return { x: h.x + hx, y: h.y + hy, dx: hx, dy: hy };
  });
  const hit = n.hogs.some((h, i) => (h.x === n.x && h.y === n.y) || (h.x === s.x && h.y === s.y && s.hogs[i].x === n.x && s.hogs[i].y === n.y));
  if (hit) r.end = 'hog';
  else if (s.cells[id(n.x, n.y)] === '*' && !n.left.length) r.end = 'win';
  else if (n.max && n.steps >= n.max) r.end = 'steps';
  return r;
}
