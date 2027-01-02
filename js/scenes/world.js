// Exploración: mapa de baldosas, Colgadín, acompañantes, entidades e interacción.
import { State } from '../state.js';
import { Input } from '../input.js';
import { UI } from '../ui.js';
import { Sound } from '../audio.js';
import { buildMap, TILE } from '../maps.js';
import { makeTiles } from '../art.js';
import { SCRIPTS } from '../story.js';
import { traceBeam, beamColor } from '../beam.js';

const SPEED = 74; // ×2 con el truco #iwannagofast (State.d.flags.fast)
const MOUNT = 350, FLY = 1000, HURRY = 1.3; // vuelo en la estrella: los mismos tiempos que en la recreativa (js/scenes/maze.js)
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
let TILES = null;

export class WorldScene extends Phaser.Scene {
  constructor() { super('world'); }

  create() {
    const pos = State.d.pos;
    this.beamG = null; this.darkR = null; this.nudgeTo = null; this.pressFrom = null; this.gone = false; this.taps = []; // la escena se reutiliza: nada de referencias de la visita anterior
    const m = this.map = buildMap(pos.map);
    this.cameras.main.setBackgroundColor(m.id === 'isla' ? '#3f8fd8' : '#1a1412');
    this.drawGround();

    m.objects.forEach((o, i) => this.add.image(o.x, o.y, o.tex).setOrigin(0.5, 1).setDepth(o.flat ? (o.top ? 1.5 : 1) : o.y + i * 1e-4));

    // Entidades
    this.ents = m.ents.map((e) => {
      const cx = e.tx * TILE + 8, by = e.ty * TILE + 15;
      const tex = e.npc ? `${e.npc}_down_0` : e.texFn ? e.texFn() : e.tex;
      const spr = tex ? this.add.image(cx + (e.ox || 0), by + (e.oy || 0), tex).setOrigin(0.5, 1).setDepth(by + (e.oy ? 2 : 0)) : null;
      if (spr && e.spirit) spr.setAlpha(0.88);
      return { e, spr, cx, cy: e.ty * TILE + 8, by: by + (e.oy || 0), on: true };
    });

    // Jugador y acompañantes
    this.p = { x: pos.x, y: pos.y, dir: pos.dir || 'down', moving: false, anim: 0 };
    this.shadow = this.add.image(0, 0, 'shadow').setAlpha(0.25);
    this.pSpr = this.add.image(0, 0, 'colgadin_down_0').setOrigin(0.5, 1);
    this.pet = this.add.image(pos.x, pos.y - 20, 'estrellita').setVisible(false); // la estrella de la recreativa, si ya la tiene
    this.noPet = false;
    this.trail = Array.from({ length: 80 }, () => ({ x: pos.x, y: pos.y, dir: this.p.dir }));
    this.followers = [];
    // Origen en un píxel entero (4 de 9) y posición redondeada: con 0,5 la columna del «!» caía entre dos píxeles y a veces no se pintaba
    this.bubble = this.add.image(0, 0, 'bubble').setOrigin(4 / 9, 1).setDepth(1e6).setVisible(false);
    this.lastTile = this.tileOf();

    // Cámara
    const cam = this.cameras.main, mw = m.w * TILE, mh = m.h * TILE;
    cam.roundPixels = true;
    this.follows = mw > cam.width && mh > cam.height;
    if (this.follows) { cam.setBounds(0, 0, mw, mh); cam.startFollow(this.pSpr, true, 1, 1, 0, 8); }
    else cam.setScroll(-(cam.width - mw) / 2, -(cam.height - mh) / 2);
    cam.fadeIn(250);

    this.flight = null;
    this.sync();
    this.place();
    if (this.landing) { this.landing = false; this.startFlight(true); }
    this.region = undefined;
    this.running = false;
    this.saveT = 0;
    UI.minibar(null);
    UI.hud(true);
    // Música de la zona donde aparece Colgadín (no la general del mapa): si nada más llegar salta un diálogo, la zona
    // no se comprueba hasta que acaba, y sonaba la del mapa (p. ej., la de la Isla Helada al volver al gimnasio)
    const t0 = this.tileOf(), reg0 = m.regions.find((r) => t0.x >= r.x0 && t0.x <= r.x1 && t0.y >= r.y0 && t0.y <= r.y1);
    Sound.music((reg0 && reg0.music) || m.music);
    if (m.id !== 'isla') UI.zone(m.name);
    Input.clear();

    if (m.id === 'cait' && !State.flag('intro')) this.run('intro');
    else if (m.id === 'cait' && !State.flag('fin')) this.run('fiestaCheck');
    else if (m.id === 'helada' && !State.flag('heladaFrio')) this.run('heladaFrio'); // la primera vez que llega
    if (State.after) { const s = State.after; State.after = null; this.run(s); } // guion pendiente al volver de una escena
  }

  drawGround() {
    const m = this.map;
    TILES = TILES || makeTiles();
    const water = (x, y) => '~r'.includes(m.get(x, y));
    this.grounds = [0, 1].map((f) => {
      const key = 'ground' + f;
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, m.w * TILE, m.h * TILE);
      const g = tex.getContext();
      for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
        const c = m.tiles[y][x], px = x * TILE, py = y * TILE;
        if (water(x, y)) {
          g.drawImage(TILES['w' + ((x + y + f) % 2)], px, py);
          g.fillStyle = '#bfe3f7';
          if (y > 0 && !water(x, y - 1)) g.fillRect(px, py, 16, 2);
          if (y < m.h - 1 && !water(x, y + 1)) g.fillRect(px, py + 15, 16, 1);
          if (x > 0 && !water(x - 1, y)) g.fillRect(px, py, 1, 16);
          if (x < m.w - 1 && !water(x + 1, y)) g.fillRect(px + 15, py, 1, 16);
        } else g.drawImage(TILES[c] || TILES.g, px, py);
      }
      tex.refresh();
      return this.add.image(0, 0, key).setOrigin(0).setDepth(0).setVisible(f === 0);
    });
  }

  // Recalcula qué entidades existen según el estado de la partida
  sync() {
    this.solidEnts = new Set();
    for (const o of this.ents) {
      o.on = !o.e.when || o.e.when();
      if (o.spr) o.spr.setVisible(o.on);
      if (o.spr && o.e.texFn) o.spr.setTexture(o.e.texFn());
      if (o.on && o.e.solid) this.solidEnts.add(o.e.tx + ',' + o.e.ty);
    }
    // Casa de Cait con la lámpara apagada: la escena se oscurece
    const dark = this.map.id === 'cait' && State.flag('lampOff');
    if (dark && !this.darkR) this.darkR = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x0a0c24, 0.45).setOrigin(0).setScrollFactor(0).setDepth(9e5);
    if (this.darkR) this.darkR.setVisible(dark);
    const party = State.d.party;
    if (this.followers.some((f, i) => f.name !== party[i])) { this.followers.forEach((f) => f.spr.destroy()); this.followers = []; }
    while (this.followers.length < party.length) {
      const name = party[this.followers.length];
      this.followers.push({ name, spr: this.add.image(this.p.x, this.p.y, `${name}_down_0`).setOrigin(0.5, 1) });
    }
    UI.updateHud();
    this.drawBeam();
    this.unstick();
  }

  // Si aparece algo sólido justo encima de Colgadín (p. ej., Cuy al quedarse en el templo, en la baldosa desde la
  // que se le hablaba a Cuca), se le aparta a la baldosa libre más cercana para que no se quede atrapado
  unstick() {
    const p = this.p;
    if (!p || !this.blocked(p.x, p.y)) return;
    const t = this.tileOf();
    const near = [];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (dx || dy) near.push([dx, dy]);
    near.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)); // primero las de al lado (arriba/abajo/lados), luego las diagonales
    for (const [dx, dy] of near) {
      const x = (t.x + dx) * TILE + 8, y = (t.y + dy) * TILE + 12;
      if (!this.blocked(x, y)) { p.x = x; p.y = y; this.lastTile = this.tileOf(); this.trail.push({ x, y, dir: p.dir }); this.place(); return; }
    }
  }

  // Rayo de luz que rebota en los espejos (Apartamento de las Ratitas)
  drawBeam() {
    if (!this.map.beam) return;
    const g = this.beamG = this.beamG || this.add.graphics().setDepth(2);
    if (this.map.id === 'ratitas' && !State.flag('grateOpen')) { g.clear(); return; } // rejilla cerrada: no hay rayo
    const { cells } = traceBeam(this.map, State.d.flags);
    const col = (mask) => beamColor(mask)[1]; // el rayo se tiñe con la mezcla de cristales atravesados
    g.clear();
    let prev = [this.map.beam.src[0] * TILE + 8, this.map.beam.src[1] * TILE - 4], n = 0;
    for (const [x, y, k] of cells) {
      const p = [x * TILE + 8, y * TILE + 8];
      g.lineStyle(5, col(n), 0.25).lineBetween(prev[0], prev[1], p[0], p[1]);
      g.lineStyle(2, col(n), 0.95).lineBetween(prev[0], prev[1], p[0], p[1]);
      prev = p; n = k;
    }
    g.fillStyle(col(n), 0.5).fillCircle(prev[0], prev[1], 5).fillStyle(0xffffff, 1).fillCircle(prev[0], prev[1], 2);
  }

    tileOf() { return { x: Math.floor(this.p.x / TILE), y: Math.floor((this.p.y - 2) / TILE) }; }
  blocked(x, y) {
    for (const [ox, oy] of [[-4, -5], [4, -5], [-4, 0], [4, 0]]) {
      const tx = Math.floor((x + ox) / TILE), ty = Math.floor((y + oy) / TILE);
      if (this.map.solidAt(tx, ty) || this.solidEnts.has(tx + ',' + ty)) return true;
    }
    return false;
  }

  async run(name, ent) {
    if (this.running || !SCRIPTS[name]) return;
    this.running = true;
    this.bubble.setVisible(false);
    let r;
    try { r = await SCRIPTS[name](this, ent ? ent.e : null); } catch (err) { console.error(err); }
    this.running = false;
    if (!this.gone) { this.sync(); this.savePos(); }
    Input.clear();
    return r;
  }

  savePos() {
    Object.assign(State.d.pos, { map: this.map.id, x: Math.round(this.p.x), y: Math.round(this.p.y), dir: this.p.dir });
    State.save();
  }

  warp(map, tx, ty, dir = 'down') {
    this.gone = true;
    State.d.pos = { map, x: tx * TILE + 8, y: ty * TILE + 12, dir };
    State.save();
    Sound.sfx('door');
    this.cameras.main.fadeOut(200);
    this.cameras.main.once('camerafadeoutcomplete', () => { this.gone = false; this.scene.restart(); });
  }

  // Vuelo en la estrella de la recreativa: se sube, da una vuelta de campana y se va; en el destino, lo mismo al revés
  fly(map, tx, ty) {
    this.gone = true;
    this.bubble.setVisible(false);
    this.startFlight(false, { map, x: tx * TILE + 8, y: ty * TILE + 12, dir: 'left' });
    Sound.jingle('mazeStar', 1);
  }
  startFlight(land, to = null) {
    const cam = this.cameras.main, p = this.p, dir = !land && p.dir === 'left' ? -1 : 1;
    if (this.follows) { cam.stopFollow(); cam.centerOn(this.pSpr.x, this.pSpr.y - 8); } // la cámara se queda en tierra
    const star = this.add.image(0, 0, 'estrella'), dog = this.add.image(0, 0, 'colgadin_side_0');
    const g = this.add.graphics().setDepth(8e5), box = this.add.container(0, 0, [star, dog]).setDepth(8e5 + 1).setScale(land ? -dir : dir, 1);
    this.flight = { land, to, dir, star, dog, g, box, t: 0, ox: Math.round(p.x), oy: Math.round(p.y) - 6 };
    this.pSpr.setVisible(false); this.shadow.setVisible(false);
    if (land) Sound.sfx('mazeLand');
    this.drawFlight(0);
  }
  drawFlight(ms) {
    const F = this.flight, { land, dir, g } = F, total = MOUNT + FLY;
    if (F.done) return;
    F.t += land ? ms * HURRY : ms;
    const t = land ? Math.max(0, total - F.t) : Math.min(total, F.t);
    const at = (v) => {
      const f = Math.max(0, (v - MOUNT) / FLY), a = Math.min(1, f / 0.45) * Math.PI * 2, u = Math.max(0, (f - 0.45) / 0.55);
      return { x: F.ox + dir * (Math.sin(a) * 24 + u * 45 + u * u * 200), y: F.oy - (1 - Math.cos(a)) * 19 - u * u * 250, r: u ? -dir * Math.min(0.6, u * 2) : -dir * a };
    };
    g.clear();
    for (let n = 14; n > 0; n--) { // rastro de estrellitas
      const v = land ? t + n * 38 : t - n * 38;
      if (v < MOUNT || v > total) continue;
      const q = at(v), s = n < 6 ? 2 : 1, x = Math.round(q.x + Math.sin(n * 2.4) * 5), y = Math.round(q.y + Math.cos(n * 3.1) * 5);
      g.fillStyle([0xfff6b0, 0xffe23c, 0xff9a70, 0xffffff][(Math.floor(t / 38) + n) % 4]);
      g.fillRect(x - s, y, s * 3, s).fillRect(x, y - s, s, s * 3);
    }
    const q = at(t), up = Math.min(1, t / 160), charge = !land && t < MOUNT ? Math.round(Math.sin(t / 14)) : 0; // tiembla antes de salir
    F.box.setPosition(Math.round(q.x) + charge, Math.round(q.y)).setRotation(q.r);
    F.star.setY(up * 5).setAlpha(up);
    F.dog.setY(-up * 5 - Math.sin(up * Math.PI) * 5);
    if (land && t <= 0) { // en tierra: vuelve el Colgadín de siempre
      F.box.destroy(); g.destroy();
      this.flight = null;
      this.pSpr.setVisible(true); this.shadow.setVisible(true);
      if (this.follows) this.cameras.main.startFollow(this.pSpr, true, 1, 1, 0, 8);
    } else if (!land) {
      if (F.t > total - 200 && !F.fading) { F.fading = true; this.cameras.main.fadeOut(200); }
      if (F.t >= total + 40) {
        F.done = true; this.landing = true;
        State.d.pos = F.to; State.save();
        this.scene.restart();
      }
    }
  }

  // Lanza un minijuego; al volver, Colgadín aparece en la baldosa (tx, ty)
  startScene(key, tx, ty) {
    this.gone = true;
    State.d.pos = { map: this.map.id, x: tx * TILE + 8, y: ty * TILE + 12, dir: 'down' };
    State.save();
    this.cameras.main.fadeOut(200);
    this.cameras.main.once('camerafadeoutcomplete', () => { this.gone = false; this.scene.start(key); });
  }

  findTarget() {
    const [fx, fy] = DIRS[this.p.dir];
    const qx = this.p.x + fx * 12, qy = this.p.y - 3 + fy * 12;
    let best = null, bd = 13;
    for (const o of this.ents) {
      if (!o.on || !o.e.script || o.e.kind === 'step') continue;
      const d = Math.hypot(o.cx - qx, o.cy - qy);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  update(time, delta) {
    const dt = Math.min(delta, 50) / 1000, p = this.p, fast = !!State.d.flags.fast, SPD = fast ? SPEED * 2 : SPEED;
    const wf = Math.floor(time / 600) % 2;
    this.grounds[0].setVisible(wf === 0); this.grounds[1].setVisible(wf === 1);

    // Animación de entidades
    const nf = Math.floor(time / 480) % 2;
    for (const o of this.ents) {
      if (!o.spr || !o.on) continue;
      if (o.e.npc) o.spr.setTexture(`${o.e.npc}_down_${nf}`);
      if (o.e.spirit) o.spr.y = o.by - 2 + Math.sin(time / 500 + o.cx) * 1.5;
      if (o.e.bob) o.spr.y = o.by - 2 + Math.sin(time / 250) * 1.5;
    }

    if (this.flight) this.drawFlight(Math.min(delta, 50));
    const free = !UI.busy && !this.running && !this.gone && !this.flight;
    p.moving = false;
    if (!free) { Input.nudge = null; this.nudgeTo = null; } // un toque durante un diálogo no se convierte en paso luego
    if (free) {
      State.d.time += dt;
      let d = Input.dir();
      // Dónde estaba Colgadín al empezar a pulsar: el toque corto se mide desde ahí
      if ((d.x || d.y) && !this.pressFrom) this.pressFrom = { x: p.x, y: p.y };
      // Toque corto en la cruceta táctil: un paso de una baldosa justa, hasta el centro de la siguiente
      if (Input.nudge) {
        // Solo en el eje del toque (nada de diagonales): hasta el centro de la siguiente baldosa en esa dirección,
        // contada desde donde empezó el toque. Antes se contaba desde donde había llegado mientras se pulsaba, y un
        // toque podía acabar en dos baldosas: más de lo que se había pulsado (y costaba salir de los sitios estrechos).
        const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[Input.nudge], from = this.pressFrom || p;
        const ahead = (pos, off, dir) => { const c = Math.floor((pos - off) / TILE) * TILE + off; let t = dir > 0 ? (c > pos ? c : c + TILE) : (c < pos ? c : c - TILE); if (Math.abs(t - pos) < 4) t += dir * TILE; return t; };
        this.nudgeTo = v[0] ? { axis: 'x', to: ahead(from.x, 8, v[0]), v } : { axis: 'y', to: ahead(from.y, 12, v[1]), v };
        Input.nudge = null;
      }
      if (!d.x && !d.y) this.pressFrom = null;
      if (d.x || d.y) this.nudgeTo = null;
      else if (this.nudgeTo) {
        const g = this.nudgeTo, r = g.to - p[g.axis];
        // ya ha llegado (o se ha pasado mientras se pulsaba): se queda donde está
        if (Math.abs(r) < 1 || r * (g.v[0] || g.v[1]) < 0 || this.blocked(p.x + g.v[0] * 2, p.y + g.v[1] * 2)) this.nudgeTo = null;
        else if (Math.abs(r) <= SPD * dt) { p[g.axis] = g.to; this.nudgeTo = null; p.moving = true; }
        else d = { x: g.v[0], y: g.v[1] };
      }
      if (d.x || d.y) {
        const n = Math.hypot(d.x, d.y), vx = (d.x / n) * SPD * dt, vy = (d.y / n) * SPD * dt;
        if (d.y) p.dir = d.y < 0 ? 'up' : 'down';
        if (d.x && (!d.y || this.blocked(p.x, p.y + vy))) p.dir = d.x < 0 ? 'left' : 'right';
        const ox = p.x, oy = p.y;
        if (vx && !this.blocked(p.x + vx, p.y)) p.x += vx;
        if (vy && !this.blocked(p.x, p.y + vy)) p.y += vy;
        // Esquinas: si choca andando en línea recta pero está casi alineado con un hueco (pasillo, puerta), se le
        // recoloca de lado hacia el centro de ese carril en vez de dejarlo atascado contra el canto
        if (ox === p.x && oy === p.y) {
          const slide = (axis, off, step) => {
            const c = Math.round((p[axis] - off) / TILE) * TILE + off, r = c - p[axis];
            if (!r || Math.abs(r) > 7) return;
            const ax = axis === 'y' ? p.x + step : c, ay = axis === 'y' ? c : p.y + step; // ¿está libre el carril, un paso más allá?
            const s = Math.sign(r) * Math.min(Math.abs(r), SPD * dt);
            if (!this.blocked(ax, ay) && !this.blocked(axis === 'x' ? p.x + s : p.x, axis === 'y' ? p.y + s : p.y)) p[axis] += s;
          };
          if (vx && !vy) slide('y', 12, Math.sign(vx) * 2);
          else if (vy && !vx) slide('x', 8, Math.sign(vy) * 2);
        }
        p.moving = ox !== p.x || oy !== p.y;
        if (p.moving) {
          // Corriendo, un punto intermedio más por fotograma: los acompañantes siguen a la misma distancia
          if (fast) this.trail.push({ x: (ox + p.x) / 2, y: (oy + p.y) / 2, dir: p.dir });
          this.trail.push({ x: p.x, y: p.y, dir: p.dir });
          while (this.trail.length > 240) this.trail.shift();
        }
      }
      if (p.moving) p.anim += fast ? dt * 2 : dt;

      // Baldosas con disparador (puertas, objetos que se recogen al pisarlos)
      const t = this.tileOf();
      if (t.x !== this.lastTile.x || t.y !== this.lastTile.y) {
        const prev = this.lastTile;
        this.lastTile = t;
        const st = this.ents.find((o) => o.on && o.e.kind === 'step' && o.e.tx === t.x && o.e.ty === t.y);
        if (st) {
          this.run(st.e.script, st).then((moved) => {
            if (moved === true || st.e.tex) return;
            p.x = prev.x * TILE + 8; p.y = prev.y * TILE + 12; this.lastTile = prev; // rebote en puertas cerradas
            this.trail.push({ x: p.x, y: p.y, dir: p.dir });
          });
        }
      }

      // Tras la primera charla con Scooby, al alejarse unas baldosas, Scooby le llama por el omamori de la cola
      if (State.flag('omamoriPend') && !this.running) {
        const sc = this.ents.find((o) => o.on && o.e.id === 'scooby');
        const d = sc && Math.hypot(sc.cx - p.x, sc.cy - p.y);
        if (d > 2.5 * TILE && d < 8 * TILE) this.run('scoobyOmamori');
      }

      const target = this.findTarget();
      this.bubble.setVisible(!!target);
      if (target) {
        // Normalmente encima de lo que se puede usar; si ahí quedaría tapada por el borde de arriba o por el marcador
        // (cosas colgadas en la pared de arriba, como cuadros), sale a un lado, a media altura (derecha, o izquierda si no cabe)
        const bob = Math.sin(time / 200), top = (target.spr ? target.spr.y - target.spr.height : target.cy - 6) - 1;
        const view = this.cameras.main.worldView;
        if (top - 12 >= view.y + 16) this.bubble.setPosition(Math.round(target.cx), Math.round(top + bob));
        else {
          const half = target.spr ? target.spr.width / 2 : 8, midY = target.spr ? target.spr.y - target.spr.height / 2 : target.cy;
          const right = target.cx + half + 14 < view.right;
          this.bubble.setPosition(Math.round(target.cx + (right ? half + 6 : -half - 6)), Math.round(midY + 6 + bob));
        }
      }
      if (Input.take('a')) {
        if (target && !this.running) { Sound.sfx('ok'); this.run(target.e.script, target); this.taps = []; }
        else if (!target && State.flag('homeTaps')) { // truco #yellowbrickroad: tres toques seguidos (en menos de un segundo) llevan a casa
          this.taps = this.taps.filter((t) => time - t < 1000).concat(time);
          if (this.taps.length >= 3) { this.taps = []; this.run('goHome'); }
        }
      }
      if (Input.take('b')) UI.toggleMenu(true);

      // Zonas con nombre
      const reg = this.map.regions.find((r) => t.x >= r.x0 && t.x <= r.x1 && t.y >= r.y0 && t.y <= r.y1) || null;
      if (reg !== this.region) {
        if (reg) UI.zone(reg.name); else if (this.region === undefined) UI.zone(this.map.name);
        this.region = reg;
        Sound.music((reg && reg.music) || this.map.music);
        if (!this.running) this.run('remindInvite'); // ¿se ha quedado alguien sin invitación?
        if (reg && reg.jingle) Sound.jingle(reg.jingle); // sintonía que suena una sola vez al entrar en la zona
      }

      this.saveT += dt;
      if (this.saveT > 3) { this.saveT = 0; this.savePos(); }
    } else Input.take('a');

    this.place();
    this.drawPet(time, dt);
  }

  // La estrella de la recreativa flota junto a Colgadín, a su espalda, y le sigue con un poco de retraso
  drawPet(time, dt) {
    const s = this.pet, p = this.p, on = State.flag('mazeDone') && !this.noPet && !this.flight;
    if (on) {
      const x = p.x + (p.dir === 'right' ? -13 : 13), y = p.y - 17, k = s.visible ? 1 - Math.exp(-7 * dt) : 1; // al aparecer, ya en su sitio
      this.petX = k === 1 ? x : this.petX + (x - this.petX) * k;
      this.petY = k === 1 ? y : this.petY + (y - this.petY) * k;
      s.setPosition(Math.round(this.petX), Math.round(this.petY + Math.sin(time / 320) * 2)).setDepth(p.y + 0.2);
    }
    s.setVisible(on);
  }

  place() {
    const p = this.p, f = p.moving ? Math.floor(p.anim / 0.16) % 2 : 0;
    const side = p.dir === 'left' || p.dir === 'right';
    this.pSpr.setTexture(`colgadin_${side ? 'side' : p.dir}_${f}`).setFlipX(p.dir === 'left').setPosition(Math.round(p.x), Math.round(p.y) + 3).setDepth(p.y);
    this.shadow.setPosition(Math.round(p.x), Math.round(p.y) + 2).setDepth(p.y - 0.5);
    this.followers.forEach((fo, i) => {
      const t = this.trail[this.trail.length - 1 - 13 * (i + 1)] || this.trail[0];
      const s = t.dir === 'left' || t.dir === 'right';
      fo.spr.setTexture(`${fo.name}_${s ? 'side' : t.dir}_${f}`).setFlipX(t.dir === 'left').setPosition(Math.round(t.x), Math.round(t.y) + 3).setDepth(t.y - 0.1);
    });
  }
}
