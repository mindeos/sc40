// La recreativa: «Maze», el primer juego de Colgadín (lo programó Cait). Sale al llegar al 100 %, donde estaba el gachapón.
// La pantalla recuerda a la de su juego (hierba con flores, cuadrícula fina y la banda blanca con «Pick up the apples!» y
// «SCORE») metida en el mueble de la máquina. Va en una capa propia, con más resolución que el lienzo del juego (320×180),
// para que quepa el Colgadín original. Dibujos: js/maze-art.js. Estilos: #maze en css/style.css.
import { State } from '../state.js';
import { Input } from '../input.js';
import { UI } from '../ui.js';
import { Sound } from '../audio.js';
import { MAZE_ART, CELL as T } from '../maze-art.js';
import { LEVELS, begin, step } from '../maze-levels.js';

const N = 10;                               // casillas por lado
const WALK = 95, SLIDE = 55;                // ms por casilla andando y resbalando
const MOUNT = 350, FLY = 1000;              // ms: se sube a la estrella y sale volando
const HURRY = 1.3;                          // la llegada al nivel siguiente es el mismo vuelo al revés, algo más rápido
const DIRS = ['up', 'down', 'left', 'right'];

export class MazeScene extends Phaser.Scene {
  constructor() { super('maze'); }

  create() {
    this.cameras.main.setBackgroundColor('#2b2320');
    UI.hud(false); UI.minibar(null);
    Sound.music('maze');
    this.lock = false; this.flight = null; this.hurt = 0; // la escena se reutiliza
    this.save = State.d.flags.maze || (State.d.flags.maze = { open: 0, best: [] }); // último nivel abierto y mejores pasos
    this.idx = Math.min(this.save.open, LEVELS.length - 1);

    const el = this.el = document.createElement('div');
    el.id = 'maze';
    el.innerHTML = `
      <aside><h1>Maze</h1><b data-n="level"></b><span data-n="name"></span><small data-n="best"></small></aside>
      <main>
        <header><p></p><div>SCORE: <b data-n="apples"></b><i>Pasos: <b data-n="steps"></b></i></div></header>
        <canvas width="${T * N}" height="${T * N}"></canvas><canvas class="sky"></canvas><section></section>
      </main>
      <nav><button class="btn" data-b="undo">Deshacer</button><button class="btn" data-b="reset">Reiniciar</button><button class="btn" data-b="exit">Salir</button></nav>`;
    document.getElementById('overlay').prepend(el);
    this.events.once('shutdown', () => { el.remove(); });
    this.msgEl = el.querySelector('p'); this.card = el.querySelector('section');
    this.num = Object.fromEntries([...el.querySelectorAll('[data-n]')].map((s) => [s.dataset.n, s]));
    this.g = el.querySelector('canvas').getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.sky = el.querySelector('.sky'); // por encima de todo, para que la estrella pueda salirse del tablero
    el.querySelector('nav').addEventListener('click', (e) => { const b = e.target.dataset.b; if (b && !UI.busy) this[b](); });
    this.card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b || UI.busy) return;
      if (b.dataset.c === 'go') this.accept(); else this.pick(+b.dataset.c);
    });
    this.img = Object.fromEntries(Object.entries(MAZE_ART).map(([k, f]) => [k, f().canvas()]));
    el.querySelector('main').style.backgroundImage = `url(${this.img.grass.toDataURL()})`; // la hierba sigue por detrás de la banda
    this.dark = document.createElement('canvas'); this.dark.width = this.dark.height = T * N;
    Input.clear();
    this.title();
  }

  // ---------------------------------------------------------------- Portada, niveles y final
  title() {
    this.mode = 'title'; this.lock = false;
    this.setLevel(this.idx);
    this.renderTitle();
  }
  renderTitle() {
    const open = Math.min(this.save.open, LEVELS.length - 1);
    this.card.innerHTML = `<h2>Maze</h2><h3>Pick up the apples!</h3>
      <div class="pick"><button class="btn" data-c="-1" ${this.idx ? '' : 'disabled'}>◀</button><span>Nivel ${this.idx + 1}<small>${LEVELS[this.idx].name}</small></span><button class="btn" data-c="1" ${this.idx < open ? '' : 'disabled'}>▶</button></div>
      <button data-c="go" class="btn primary">Jugar</button><footer>Un juego original de Cait</footer>`;
    this.card.hidden = false;
  }
  pick(d) {
    const i = this.idx + d;
    if (this.mode !== 'title' || i < 0 || i > Math.min(this.save.open, LEVELS.length - 1)) return;
    this.idx = i; Sound.sfx('step');
    this.setLevel(i); this.renderTitle();
  }
  accept() {
    if (this.mode === 'title') { Sound.sfx('ok'); this.card.hidden = true; this.mode = 'play'; Input.clear(); }
    else if (this.mode === 'end') this.exit();
  }

  setLevel(i) {
    this.idx = i; this.lv = LEVELS[i];
    this.flight = null; this.st = begin(this.lv); this.hist = []; this.anim = null; this.queue = []; this.nextMove = 0; this.face = 1; this.sprung = {};
    this.say(this.lv.hint);
    this.count();
  }
  say(text) { this.msgEl.textContent = text; }
  count() {
    const all = this.st.cells.filter((c) => /a/i.test(c)).length, best = this.save.best[this.idx];
    this.num.level.textContent = `Nivel ${this.idx + 1}`;
    this.num.name.textContent = this.lv.name;
    this.num.best.textContent = best ? `Récord: ${best} pasos` : '';
    this.num.apples.textContent = `${all - this.st.left.length}/${all}`; // como en el original, cuenta las recogidas
    this.num.steps.textContent = this.lv.max ? `${this.st.steps}/${this.lv.max}` : this.st.steps;
  }

  // ---------------------------------------------------------------- Juego
  move(dir) {
    if (dir === 'left') this.face = -1; else if (dir === 'right') this.face = 1;
    const prev = this.st, r = step(prev, dir);
    if (!r) return Sound.sfx('bump');
    this.hist.push(prev);
    this.st = r.s;
    const now = performance.now(), ms = r.path.length > 1 ? SLIDE : WALK;
    this.anim = { t0: now, ms, prev, r, pts: [[prev.x, prev.y], ...r.path], end: now + ms * r.path.length };
    if (r.grew) this.sprung[prev.y * N + prev.x] = now;
    if (r.gold) Sound.sfx('mazeGold');
    else if (r.got.length) Sound.sfx('mazeApple');
    else Sound.sfx(r.warp ? 'mazeHole' : r.path.length > 1 ? 'mazeIce' : 'step');
    if (r.gold) this.say('¡Se han abierto las vallas!');
    this.count();
    if (r.end) { this.lock = true; this.time.delayedCall(ms * r.path.length + 30, () => this.finish(r.end)); }
    else if (r.s.cells[r.s.y * N + r.s.x] === '*') this.say(r.s.left.length === 1 ? '¡Todavía falta 1 manzana!' : `¡Todavía faltan ${r.s.left.length} manzanas!`);
  }

  async finish(end) {
    const wait = (ms) => new Promise((ok) => this.time.delayedCall(ms, ok));
    if (end === 'hog') { // pinchazo: se vuelve al paso anterior
      Sound.sfx('bad'); this.say('¡Ay! Pincha. Un paso atrás.');
      this.hurt = performance.now() + 500;
      await wait(500);
      this.back(); this.lock = false; Input.clear();
      return;
    }
    if (end === 'steps') {
      Sound.sfx('bad'); this.say('¡Ni un paso más! Otra vez…');
      await wait(1400);
      this.setLevel(this.idx); this.lock = false; Input.clear();
      return;
    }
    const i = this.idx, last = i === LEVELS.length - 1, n = this.st.steps;
    this.save.best[i] = Math.min(this.save.best[i] || Infinity, n);
    this.save.open = Math.max(this.save.open, i + 1);
    State.save();
    this.flight = { t0: performance.now(), land: false };
    Sound.jingle('mazeStar', 1);
    this.say('Level completed!');
    await wait(MOUNT + FLY + 50);
    if (!last) {
      this.setLevel(i + 1); // y llega al siguiente montado en la estrella
      this.flight = { t0: performance.now(), land: true };
      this.face = this.st.x < N / 2 ? -1 : 1; // se queda mirando hacia donde volaba
      Sound.sfx('mazeLand');
      await wait((MOUNT + FLY) / HURRY);
      this.flight = null; this.lock = false; Input.clear();
      return;
    }
    Sound.jingle('mazeEnd', 1);
    const total = this.save.best.reduce((a, b) => a + (b || 0), 0);
    this.mode = 'end'; this.lock = false; Input.clear();
    this.card.innerHTML = `<h2>Level completed!</h2><p>Has acabado todos los niveles.<br>Tu mejor recorrido suma ${total} pasos.</p>
      <p>Este fue el primer juego de Colgadín.<br>Lo programó Cait.</p><button data-c="go" class="btn primary">Salir</button><footer>Gracias por jugar</footer>`;
    this.card.hidden = false;
    if (!State.flag('mazeDone')) { State.set('mazeDone'); State.after = 'recreativaFin'; }
  }

  back() {
    const p = this.hist.pop();
    if (!p) return false;
    this.st = p; this.anim = null; this.queue = [];
    this.count();
    return true;
  }
  undo() { if (this.mode === 'play' && !this.lock && this.back()) Sound.sfx('undo'); }
  reset() { if (this.mode === 'play' && !this.lock) { Sound.sfx('undo'); this.setLevel(this.idx); } }
  exit() {
    if (this.lock) return;
    if (this.mode === 'play') return this.title(); // de la partida a la portada; de la portada, al juego
    this.lock = true;
    this.scene.start('world');
  }
  debugWin() { if (this.mode === 'play' && !this.lock) { this.lock = true; this.finish('win'); } }

  update() {
    const now = performance.now();
    if (UI.busy || this.lock) Input.clear();
    else if (this.mode !== 'play') {
      if (Input.take('a')) this.accept();
      else if (Input.take('b')) this.exit();
      else if (Input.take('left')) this.pick(-1);
      else if (Input.take('right')) this.pick(1);
      if (this.lock) return;
    } else if (Input.take('undo')) this.undo();
    else if (Input.take('reset')) this.reset();
    else if (Input.take('b')) this.exit();
    else {
      // Cada pulsación es un paso, por corta que sea, y se atienden en orden (hasta dos en espera mientras acaba el
      // paso en curso); si se mantiene, sigue andando
      const taps = DIRS.filter((d) => Input.take(d)).sort((p, q) => Input.t[p] - Input.t[q]);
      if (taps.length) { this.queue = [...this.queue, ...taps].slice(0, 2); this.nextMove = now + 230; }
      const held = DIRS.find((d) => Input.held[d]);
      if (!this.queue.length && held && now >= this.nextMove) this.queue.push(held);
      if (this.queue.length && (!this.anim || now >= this.anim.end)) { this.nextMove = Math.max(this.nextMove, now + 130); this.move(this.queue.shift()); }
    }
    this.draw(now);
  }

  // ---------------------------------------------------------------- Dibujo
  put(img, x, y, k = 1, flip = false, dy = 0) { // centrado en la casilla, a k aumentos
    const g = this.g, w = img.width * k, h = img.height * k, cx = Math.round(x * T + T / 2), top = Math.round(y * T + (T - h) / 2 + dy);
    if (flip) { g.save(); g.translate(cx, 0); g.scale(-1, 1); g.drawImage(img, Math.round(-w / 2), top, w, h); g.restore(); }
    else g.drawImage(img, Math.round(cx - w / 2), top, w, h);
  }

  draw(now) {
    if (this.anim) now = Math.max(now, this.anim.t0); // el paso puede haber empezado en este mismo fotograma
    const g = this.g, I = this.img, s = this.st, C = s.cells, an = this.anim && now < this.anim.end ? this.anim : null;
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) g.drawImage(I.grass, x * T * 5, y * T * 5, T * 5, T * 5);
    // Durante un paso, las manzanas desaparecen al llegar a su casilla y no antes
    const seg = an ? Math.min(an.pts.length - 2, Math.floor((now - an.t0) / an.ms)) : 0;
    const passed = an ? an.pts.slice(0, seg + 1).map(([x, y]) => y * N + x) : [];
    const left = an ? [...s.left, ...an.r.got.filter((i) => !passed.includes(i))] : s.left;

    for (let i = 0; i < 100; i++) if (C[i] === '~') this.ice(i % N, Math.floor(i / N));
    g.fillStyle = '#5cae3f'; // la cuadrícula del original
    for (let i = 1; i < N; i++) { g.fillRect(i * T, 0, 1, T * N); g.fillRect(0, i * T, T * N, 1); }
    for (let i = 0; i < 100; i++) {
      const c = C[i], x = i % N, y = Math.floor(i / N);
      if (c === '#') this.put(I.tree, x, y);
      else if (c === ',') {
        if (s.grown.includes(i)) this.put(I.tree, x, y, Math.min(1, 0.3 + (now - (this.sprung[i] || 0)) / 260));
        else this.put(I.sprout, x, y, 1, false, 3);
      } else if (c === '=') this.put(s.open ? I.posts : I.fence, x, y);
      else if (c === '1' || c === '2') this.put(I['hole' + c], x, y);
      else if (c === '*' && !(this.flight && !this.flight.land)) {
        if (s.left.length) g.globalAlpha = 0.55; // se enciende al recoger la última manzana
        this.put(I.star, x, y, 1, false, s.left.length ? 0 : Math.round(Math.sin(now / 180) * 2));
        g.globalAlpha = 1;
      }
      if (left.includes(i)) this.put(c === 'A' ? I.gold : I.apple, x, y);
    }

    // Erizos y Colgadín
    const k = an ? Math.min(1, (now - an.t0) / (an.end - an.t0)) : 1;
    s.hogs.forEach((h, i) => {
      const p = an ? an.prev.hogs[i] : h;
      this.put(I.hog, p.x + (h.x - p.x) * k, p.y + (h.y - p.y) * k, 1, h.dx < 0, 3);
    });
    let x = s.x, y = s.y, hop = 0;
    if (an) {
      const a = an.pts[seg], b = an.pts[seg + 1], f = Math.min(1, (now - an.t0) / an.ms - seg);
      x = a[0] + (b[0] - a[0]) * f; y = a[1] + (b[1] - a[1]) * f;
      if (an.ms === WALK) hop = -Math.sin(f * Math.PI) * 4;
    }
    const shake = now < this.hurt ? Math.sin(now / 18) * 0.05 : 0;
    if (!this.flight) this.put(I.dog, x + shake, y, 1, this.face < 0, Math.round(hop) - 1);
    if (this.lv.night) this.night(x, y, now);
    this.drawFlight(now);
  }

  // Colgadín se sube a la estrella, da una vuelta de campana y se va volando, dejando un rastro de estrellitas. Al llegar
  // (land) es el mismo vuelo con el tiempo al revés: baja, da la vuelta y se apea en la salida mientras la estrella se apaga
  drawFlight(now) {
    const sky = this.sky, on = !!this.flight;
    if (sky.hidden === on) sky.hidden = !on;
    if (!on) return;
    const main = sky.parentElement, board = this.g.canvas, k = board.width / board.clientWidth; // píxeles del dibujo por píxel de pantalla
    const w = Math.round(main.clientWidth * k), h = Math.round(main.clientHeight * k);
    if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; }
    const g = sky.getContext('2d'), { t0, land } = this.flight, total = MOUNT + FLY, past = Math.max(0, now - t0);
    const t = land ? Math.max(0, total - past * HURRY) : past, i = this.st.cells.indexOf(land ? '@' : '*'), sx = i % N, dir = sx < N / 2 ? 1 : -1;
    const ox = board.offsetLeft * k + (sx + 0.5) * T, oy = board.offsetTop * k + (Math.floor(i / N) + 0.5) * T;
    g.clearRect(0, 0, w, h);
    g.imageSmoothingEnabled = false;
    const at = (ms) => {
      const f = Math.max(0, (ms - MOUNT) / FLY), a = Math.min(1, f / 0.45) * Math.PI * 2, u = Math.max(0, (f - 0.45) / 0.55);
      return { x: ox + dir * (Math.sin(a) * 46 + u * 90 + u * u * 420), y: oy - (1 - Math.cos(a)) * 36 - u * u * 620, r: u ? -dir * Math.min(0.6, u * 2) : -dir * a };
    };
    for (let n = 14; n > 0; n--) { // rastro: por dónde pasó hace un momento
      const ms = land ? t + n * 38 : t - n * 38;
      if (ms < MOUNT || ms > total) continue;
      const p = at(ms), s = n < 5 ? 3 : n < 10 ? 2 : 1, x = Math.round(p.x + Math.sin(n * 2.4) * 9), y = Math.round(p.y + Math.cos(n * 3.1) * 9);
      g.fillStyle = ['#fff6b0', '#ffe23c', '#ff9a70', '#ffffff'][(Math.floor(t / 38) + n) % 4];
      g.fillRect(x - s * 2, y, s * 5, s); g.fillRect(x, y - s * 2, s, s * 5);
    }
    const p = at(t), up = Math.min(1, t / 160), charge = !land && t < MOUNT ? Math.round(Math.sin(t / 14)) : 0; // tiembla antes de salir
    g.save();
    g.translate(Math.round(p.x) + charge, Math.round(p.y)); g.rotate(p.r); g.scale(land ? -dir : dir, 1);
    if (land) g.globalAlpha = up;
    g.drawImage(this.img.star, -this.img.star.width / 2, -this.img.star.height / 2 + up * 10);
    g.globalAlpha = 1;
    g.drawImage(this.img.dog, -this.img.dog.width / 2, -this.img.dog.height / 2 - 1 - up * 10 - Math.sin(up * Math.PI) * 8);
    g.restore();
  }

  ice(x, y) {
    const g = this.g, px = x * T, py = y * T, is = (a, b) => a >= 0 && b >= 0 && a < N && b < N && this.st.cells[b * N + a] === '~';
    g.fillStyle = '#a9dcf2'; g.fillRect(px, py, T, T);
    g.fillStyle = '#c9ecfa';
    for (let k = 0; k < 6; k++) { g.fillRect(px + 7 + k * 2, py + 17 - k * 2, 4, 2); g.fillRect(px + 20 + k, py + 29 - k, 3, 1); }
    g.fillStyle = '#ffffff';
    if (!is(x, y - 1)) g.fillRect(px, py, T, 3);
    if (!is(x - 1, y)) g.fillRect(px, py, 3, T);
    g.fillStyle = '#6fb0d4';
    if (!is(x, y + 1)) g.fillRect(px, py + T - 3, T, 3);
    if (!is(x + 1, y)) g.fillRect(px + T - 3, py, 3, T);
  }

  night(x, y, now) {
    const d = this.dark.getContext('2d'), cx = x * T + T / 2, cy = y * T + T / 2, star = this.st.cells.indexOf('*');
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, T * N, T * N);
    d.fillStyle = 'rgba(8, 20, 36, .95)'; d.fillRect(0, 0, T * N, T * N);
    d.globalCompositeOperation = 'destination-out';
    const light = (a, b, r, v) => { d.fillStyle = `rgba(0, 0, 0, ${v})`; d.beginPath(); d.arc(a, b, r, 0, Math.PI * 2); d.fill(); };
    const f = Math.sin(now / 300) * 2;
    light(cx, cy, T * 2.5 + f, 0.45); light(cx, cy, T * 2 + f, 0.6); light(cx, cy, T * 1.55 + f, 1);
    light((star % N) * T + T / 2, Math.floor(star / N) * T + T / 2, T * 0.55 + f, 0.7);
    this.g.drawImage(this.dark, 0, 0);
  }
}
