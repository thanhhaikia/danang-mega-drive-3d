import { QA_SPOTS } from './qaOverlay.js';
import { REGIONS } from '../world/mergedMapBuilder.js';

const DT = 1 / 60;
const IDLE = { throttle: 0, steer: 0, handbrake: false, nitro: false };
const GAS = { ...IDLE, throttle: 1 };

/**
 * Headless physics smoke test: drives the real game loop (no rendering) through kerb and median
 * climbs, a sign hit, a house hit, an AI bump, AI stuck recovery and a soak over the five QA
 * spots, checking invariants on every step. Returns { pass, steps, results, log }.
 */
export async function runPhysicsSmoke(game, { onLog = () => {}, only = null } = {}) {
  // `only`: section names to run, e.g. ['sign']; the verdict then covers just those
  const want = (k) => !only || only.includes(k);
  const { playerCar, trafficSystem: ts, mapBuilder: map, streetscape, simulate, teleportPlayer } = game;
  const body = playerCar.chassisBody;
  // The stepping below never yields, so pedestrian models must finish loading first
  for (let waited = 0; waited < 120 && !streetscape.pedestrians.some((p) => p.ready); waited++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const col = map.streetColliders;
  const net = map.roadNetwork;
  const signs = streetscape.signField;
  const log = [];
  const results = [];
  const say = (line) => {
    log.push(line);
    onLog(line);
  };

  let steps = 0;
  const totals = { nan: 0, fellThrough: 0, aiInWall: 0, spawnOverlap: 0, spawnInObstacle: 0, pedSpawnOverlap: 0, pedSpawnInObstacle: 0, aiSpawns: 0, pedSpawns: 0 };
  const finite = (b) =>
    Number.isFinite(b.position.x + b.position.y + b.position.z + b.velocity.x + b.velocity.y + b.velocity.z) &&
    Number.isFinite(b.quaternion.x + b.quaternion.y + b.quaternion.z + b.quaternion.w);
  const ground = (b) => map.getElevationAt(b.position.x, b.position.z);
  const upY = (b) => 1 - 2 * (b.quaternion.x * b.quaternion.x + b.quaternion.z * b.quaternion.z);
  const speed = (b) => Math.hypot(b.velocity.x, b.velocity.z);

  // Every spawn/recycle is checked the moment it happens
  const respawn = ts._respawn.bind(ts);
  ts._respawn = (u, playerPos, maxDist) => {
    const ok = respawn(u, playerPos, maxDist);
    if (ok) {
      totals.aiSpawns++;
      const p = u.body.position;
      if (col.wallHit(p.x, p.z, u.kind === 'moto' ? 0.6 : 1.2)) totals.spawnInObstacle++;
      const clash = [...ts.trafficPool, ...ts.policePool].some(
        (o) => o !== u && o.active && Math.hypot(o.body.position.x - p.x, o.body.position.z - p.z) < 6
      );
      if (clash) totals.spawnOverlap++;
    }
    return ok;
  };
  const relocate = streetscape._relocatePedestrian.bind(streetscape);
  streetscape._relocatePedestrian = (ped, nearby) => {
    relocate(ped, nearby);
    if (ped.parked) return;
    totals.pedSpawns++;
    const p = ped.root.position;
    if (col.wallHit(p.x, p.z, 0.25)) {
      totals.pedSpawnInObstacle++;
      say(`pedestrian spawned inside an obstacle at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    }
    const clash = streetscape.pedestrians.some(
      (o) => o !== ped && !o.parked && Math.hypot(o.root.position.x - p.x, o.root.position.z - p.z) < 1.0
    );
    if (clash) totals.pedSpawnOverlap++;
  };

  /** Runs `n` game ticks; `each` may return true to stop early. Tracks the player's extremes. */
  const run = (n, input, each) => {
    const m = { maxVy: 0, maxLift: 0, minUp: 1, steps: 0 };
    for (let i = 0; i < n; i++) {
      simulate(DT, typeof input === 'function' ? input(i) : input);
      steps++;
      m.steps++;
      if (!finite(body)) totals.nan++;
      else {
        m.maxVy = Math.max(m.maxVy, body.velocity.y);
        m.maxLift = Math.max(m.maxLift, body.position.y - ground(body));
        m.minUp = Math.min(m.minUp, upY(body));
        if (body.position.y < ground(body) - 1.0) totals.fellThrough++;
      }
      for (const u of ts.trafficPool) {
        if (!u.active) continue;
        if (!finite(u.body)) {
          totals.nan++;
          continue;
        }
        const d = Math.hypot(u.body.position.x - body.position.x, u.body.position.z - body.position.z);
        if (d < 70 && u.knockedTimer <= 0 && col.wallHit(u.body.position.x, u.body.position.z, 0)) totals.aiInWall++;
      }
      if (each && each(i, m)) break;
    }
    return m;
  };
  const record = (name, pass, detail) => {
    results.push({ name, pass, detail });
    say(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
  };
  const place = (x, z, yaw, v = 0) => {
    ts.heatPoints = 0;
    ts.clearWanted(false); // earlier crashes must not bring a police chase into the next scenario
    teleportPlayer(x, z, yaw);
    run(20, { ...IDLE, handbrake: true }); // settle on the suspension
    body.velocity.set(Math.cos(yaw) * v, 0, -Math.sin(yaw) * v);
  };
  const spot = (i) => QA_SPOTS[i - 1];
  const nearest = (items, x, z, ok = () => true) => {
    let best = null;
    let bestD = Infinity;
    for (const it of items) {
      const d = Math.hypot((it.x ?? it[0]) - x, (it.z ?? it[1]) - z);
      if (d < bestD && ok(it)) {
        bestD = d;
        best = it;
      }
    }
    return best;
  };

  say(`Physics smoke test, dt=1/60, ${ts.trafficPool.filter((u) => u.active).length} AI vehicles, ${signs.signs.length} signs, ${col.walls.length / 6} solid footprints`);

  // 1+2. Diagonal climb over a kerb (16 cm) and over a median (22 cm)
  const climb = (name, around, halfHeight) => {
    const slab = nearest(
      net.slabs,
      around.x,
      around.z,
      (s) => !s[6] && Math.abs(s[4] - halfHeight) < 0.005 && s[3] > 4 && s[5] > 0.3
    );
    if (!slab) return record(name, false, 'no slab found');
    const [sx, sz, yaw, , , hz] = slab;
    const ax = Math.cos(yaw);
    const az = -Math.sin(yaw);
    // Start on the carriageway side, 35° off the kerb line
    let side = 1;
    if (!net.roadAt(sx - az * (hz + 4), sz + ax * (hz + 4))) side = -1;
    const nx = -az * side;
    const nz = ax * side;
    const startX = sx + nx * (hz + 4.5) - ax * 6;
    const startZ = sz + nz * (hz + 4.5) - az * 6;
    const heading = Math.atan2(-(sz - startZ), sx - startX);
    place(startX, startZ, heading, 8);
    let mounted = false;
    const m = run(150, GAS, () => {
      const off = (body.position.x - sx) * nx + (body.position.z - sz) * nz;
      if (off < hz - 0.2) mounted = true;
      return false;
    });
    const pass = mounted && m.maxVy < 4.5 && m.maxLift < 1.3 && m.minUp > 0.8;
    record(name, pass, `mounted=${mounted} maxVy=${m.maxVy.toFixed(2)} m/s maxLift=${m.maxLift.toFixed(2)} m minUp=${m.minUp.toFixed(2)} at ${sx.toFixed(0)},${sz.toFixed(0)}`);
  };
  if (want('kerb')) climb('kerb climb (diagonal)', spot(1), 0.08);
  if (want('median')) climb('median climb (diagonal)', spot(4), 0.11);

  // 3. Sign hit at 45 km/h: sign falls, car keeps 80–92 % of its speed
  if (want('sign')) {
    let done = false;
    for (const base of [spot(3), spot(1), spot(5)]) {
      const candidates = signs.signs
        .filter((s) => !s.down && Math.hypot(s.x - base.x, s.z - base.z) < 400)
        .sort((a, b) => Math.hypot(a.x - base.x, a.z - base.z) - Math.hypot(b.x - base.x, b.z - base.z));
      for (const sign of candidates.slice(0, 12)) {
        let start = null;
        for (let k = 0; k < 16 && !start; k++) {
          const a = (k / 16) * Math.PI * 2;
          let clear = true;
          for (let d = 2.4; clear && d <= 16; d += 1) clear = !col.wallHit(sign.x + Math.cos(a) * d, sign.z + Math.sin(a) * d, 1.4);
          // Signs behind a guardrail cannot be reached
          clear = clear && !col.wallHit(sign.x + Math.cos(a) * 1.1, sign.z + Math.sin(a) * 1.1, 0.9);
          // Run-up on the carriageway, not on a verge behind a guardrail
          if (clear && net.roadAt(sign.x + Math.cos(a) * 13, sign.z + Math.sin(a) * 13) && net.roadAt(sign.x + Math.cos(a) * 6, sign.z + Math.sin(a) * 6)) {
            start = [sign.x + Math.cos(a) * 13, sign.z + Math.sin(a) * 13];
          }
        }
        if (!start) continue;
        // A parked cruiser or passing scooter in the run-up would be hit instead of the sign
        const busy = [...ts.trafficPool, ...ts.policePool].some(
          (u) => u.active && Math.hypot(u.body.position.x - sign.x, u.body.position.z - sign.z) < 45
        );
        if (busy) continue;
        const yaw = Math.atan2(-(sign.z - start[1]), sign.x - start[0]);
        const hits = new Set();
        const onHit = (e) => hits.add(`${e.body.shapes[0]?.constructor.name}:g${e.body.collisionFilterGroup}:m${e.body.mass}@${e.body.position.x.toFixed(1)},${e.body.position.y.toFixed(1)},${e.body.position.z.toFixed(1)} py${body.position.y.toFixed(2)}`);
        body.addEventListener('collide', onHit);
        place(start[0], start[1], yaw, 12.5);
        let before = 0;
        let after = 0;
        let closest = Infinity;
        say(`  sign ${sign.x.toFixed(1)},${sign.z.toFixed(1)} start ${start[0].toFixed(1)},${start[1].toFixed(1)}`);
        const path = [];
        run(120, GAS, (i) => {
          if (i % 8 === 0) path.push(`${i}:${body.position.x.toFixed(1)},${body.position.y.toFixed(2)},${body.position.z.toFixed(1)} v${(speed(body) * 3.6).toFixed(0)} n${signs.nearCount}`);
          closest = Math.min(closest, Math.hypot(body.position.x - sign.x, body.position.z - sign.z));
          if (!sign.down) before = speed(body);
          else if (!after) after = speed(body);
          return sign.down && after > 0;
        });
        const post = run(12, IDLE);
        body.removeEventListener('collide', onHit);
        if (!sign.down) say(`  hit: ${[...hits].join(' | ')}\n  path: ${path.join('  ')}`);
        const kept = before ? after / before : 0;
        const pass = sign.down && kept > 0.8 && kept < 0.93 && post.minUp > 0.8;
        record('sign hit at speed', pass, `down=${sign.down} speed ${(before * 3.6).toFixed(1)} -> ${(after * 3.6).toFixed(1)} km/h (kept ${(kept * 100).toFixed(0)} %) closest=${closest.toFixed(2)} m y=${body.position.y.toFixed(2)} signsNear=${signs.nearCount} signsDown=${signs.downCount}`);

        // Same sign type at 9 km/h: the post leans out of the way and the car is not stopped
        const other = candidates.find((s) => !s.down && s !== sign);
        if (other) {
          let from = null;
          for (let k = 0; k < 16 && !from; k++) {
            const a = (k / 16) * Math.PI * 2;
            let clear = true;
            for (let d = 2.4; clear && d <= 9; d += 1) clear = !col.wallHit(other.x + Math.cos(a) * d, other.z + Math.sin(a) * d, 1.4);
            if (clear) from = [other.x + Math.cos(a) * 6, other.z + Math.sin(a) * 6, a];
          }
          if (from) {
            const yaw2 = Math.atan2(-(other.z - from[1]), other.x - from[0]);
            place(from[0], from[1], yaw2, 2.5);
            let maxLean = 0;
            let slowest = 99;
            run(200, (i) => {
              maxLean = Math.max(maxLean, other.angle);
              if (i > 20 && i < 150) slowest = Math.min(slowest, speed(body));
              return speed(body) < 2.5 && i < 150 ? { ...IDLE, throttle: 0.4 } : IDLE;
            });
            run(90, () => IDLE);
            const passed = (body.position.x - other.x) * Math.cos(from[2]) + (body.position.z - other.z) * Math.sin(from[2]) < -1;
            record(
              'sign under 12 km/h leans, springs back, car not stopped',
              !other.down && passed && maxLean > 0.15 && other.angle < 0.02 && slowest > 1,
              `down=${other.down} drovePast=${passed} maxLean=${maxLean.toFixed(2)} rad endLean=${other.angle.toFixed(2)} slowest=${(slowest * 3.6).toFixed(1)} km/h`
            );
          }
        }
        done = true;
        break;
      }
      if (done) break;
    }
    if (!done) record('sign hit at speed', false, 'no reachable sign found');
  }

  // Teleport and car change wipe speed, spin, damage and the police chase
  if (want('reset')) {
    const bad = [];
    const dirty = () => {
      body.velocity.set(14, 3, -9);
      body.angularVelocity.set(2, 3, -2);
      body.quaternion.setFromEuler(0.7, 0.3, 1.1);
      playerCar.health = 31;
      ts.wantedStars = 3;
      ts.heatPoints = 240;
    };
    const verify = (label, yaw) => {
      const fwd = body.quaternion.vmult(new body.position.constructor(1, 0, 0));
      const up = body.quaternion.vmult(new body.position.constructor(0, 1, 0));
      const chasing = ts.policePool.filter((p) => p.active).length;
      if (speed(body) > 1e-6 || body.velocity.length() > 1e-6) bad.push(`${label}: v=${body.velocity.length().toFixed(2)}`);
      if (body.angularVelocity.length() > 1e-6) bad.push(`${label}: w=${body.angularVelocity.length().toFixed(2)}`);
      if (up.y < 0.999) bad.push(`${label}: up=${up.y.toFixed(3)}`);
      if (yaw !== null && Math.hypot(fwd.x - Math.cos(yaw), fwd.z + Math.sin(yaw)) > 1e-3) bad.push(`${label}: heading off`);
      if (playerCar.health !== 100) bad.push(`${label}: health=${playerCar.health}`);
      if (ts.wantedStars !== 0 || ts.heatPoints !== 0) bad.push(`${label}: wanted=${ts.wantedStars}`);
      if (chasing) bad.push(`${label}: ${chasing} cruisers still out`);
    };
    dirty();
    teleportPlayer(-415, 14, 1.2);
    verify('teleport', 1.2);
    dirty();
    game.hud.cb.onSelectCarBrand(playerCar.currentBrand.id);
    verify('car change', null);
    let stored = 0;
    try {
      stored = window.localStorage.length;
    } catch {
      stored = 0;
    }
    record('teleport and car change reset the car', bad.length === 0 && stored === 0, bad.join('; ') || `v=0 w=0 upright health=100 wanted=0 localStorage keys=${stored}`);
  }

  // 4. Row house hit at 50 km/h: stopped at the facade, never inside the footprint
  if (want('house')) {
    const base = spot(1);
    const lot = nearest(
      map.rowHouses.lots.map((l) => ({ ...l, x: l.ax + l.tx * l.w * 0.5, z: l.az + l.tz * l.w * 0.5 })),
      base.x,
      base.z,
      (l) => {
        for (let d = 3; d <= 11; d += 1) if (col.wallHit(l.x - l.ox * d, l.z - l.oz * d, 1.3)) return false;
        return true;
      }
    );
    const yaw = Math.atan2(-lot.oz, lot.ox);
    place(lot.x - lot.ox * 10, lot.z - lot.oz * 10, yaw, 14);
    let inside = 0;
    let deepest = -Infinity;
    const m = run(200, (i) => (i < 60 ? GAS : IDLE), () => {
      const depth = (body.position.x - lot.x) * lot.ox + (body.position.z - lot.z) * lot.oz;
      deepest = Math.max(deepest, depth);
      if (col.wallHit(body.position.x, body.position.z, 0)) inside++;
      return false;
    });
    const pass = inside === 0 && deepest < 0 && speed(body) < 2 && m.maxLift < 2.2;
    record('row house hit', pass, `centreInsideSteps=${inside} closestToFacade=${(-deepest).toFixed(2)} m endSpeed=${(speed(body) * 3.6).toFixed(1)} km/h maxLift=${m.maxLift.toFixed(2)} m`);
  }

  // 5. Light bump into the back of an AI car: nobody is launched
  if (want('bump')) {
    const s = spot(5);
    const yaw = (s.yawDeg * Math.PI) / 180;
    place(s.x, s.z, yaw, 0);
    const unit = nearest(ts.trafficPool.map((u) => ({ u, x: u.body.position.x, z: u.body.position.z })), s.x, s.z, (it) => it.u.active && it.u.kind === 'car').u;
    const ux = s.x + Math.cos(yaw) * 9;
    const uz = s.z - Math.sin(yaw) * 9;
    unit.body.position.set(ux, map.getElevationAt(ux, uz) + 0.06, uz);
    unit.body.velocity.set(0, 0, 0);
    // Nose to nose on a route that leads past the player: the AI car brakes and waits, the
    // player rolls into it at ~25 km/h
    const saved = { loopIdx: unit.loopIdx, dir: unit.dir };
    ts.routes[98] = { 1: [[ux, uz], [s.x - Math.cos(yaw) * 80, s.z + Math.sin(yaw) * 80], [s.x - Math.cos(yaw) * 160, s.z + Math.sin(yaw) * 160]] };
    ts.routes[98][-1] = ts.routes[98][1];
    Object.assign(unit, { loopIdx: 98, dir: 1, prevWpIdx: 0, wpIdx: 1, yaw: yaw + Math.PI, currentSpeed: 0, knockedTimer: 0 });
    body.velocity.set(Math.cos(yaw) * 7, 0, -Math.sin(yaw) * 7);
    let unitLift = 0;
    let touched = false;
    // The bump itself is a traffic offence; keep the cruisers it would call out of this check
    const addHeat = ts.addHeat;
    ts.addHeat = () => {};
    const m = run(240, (i) => (i < 50 ? { ...IDLE, throttle: 0.6 } : IDLE), () => {
      unitLift = Math.max(unitLift, unit.body.position.y - map.getElevationAt(unit.body.position.x, unit.body.position.z));
      if (unit.knockedTimer > 0) touched = true;
      return false;
    });
    ts.addHeat = addHeat;
    if (unit.loopIdx === 98) {
      Object.assign(unit, saved);
      if (!ts._respawn(unit, body.position)) ts._respawn(unit, body.position, Infinity);
    }
    delete ts.routes[98];
    const pass = touched && m.maxVy < 1.0 && m.maxLift < 1.0 && m.minUp > 0.95 && unitLift < 0.5;
    record('light AI bump', pass, `contact=${touched} playerMaxVy=${m.maxVy.toFixed(2)} m/s playerMaxLift=${m.maxLift.toFixed(2)} m minUp=${m.minUp.toFixed(2)} aiMaxLift=${unitLift.toFixed(2)} m`);
  }

  // 5b. Cruisers: spawn 75 m out on free ground, stay flat when shunted, hold still after R,
  // and the wanted level fades while the player stays clean
  if (want('police')) {
    const s = spot(5);
    place(s.x, s.z, 0, 0);
    ts.resetPursuit();
    const before = { n: ts.stats.policeSpawns, blocked: ts.stats.policeSpawnBlocked };
    ts.stats.policeSpawnMin = Infinity;
    ts.addHeat(260, 'QA');
    run(4, IDLE);
    const out = ts.policePool.filter((p) => p.active);
    const spawned = ts.stats.policeSpawns - before.n;
    const blocked = ts.stats.policeSpawnBlocked - before.blocked;
    const overlap = out.filter((p) =>
      [...ts.trafficPool, ...ts.policePool].some(
        (o) => o !== p && o.active && Math.hypot(o.body.position.x - p.body.position.x, o.body.position.z - p.body.position.z) < 4.6
      )
    ).length;
    record(
      'cruiser spawn: 75 m out, free footprint',
      spawned >= 3 && ts.stats.policeSpawnMin >= 75 && blocked === 0 && overlap === 0,
      `spawned=${spawned} nearest=${ts.stats.policeSpawnMin.toFixed(0)} m inObstacle=${blocked} overlapping=${overlap}`
    );

    // Shunt one hard from the side: it may slide and spin, never roll or pitch
    const unit = out[0];
    const px = s.x + 6;
    unit.body.position.set(px, map.getElevationAt(px, s.z) + 0.08, s.z);
    unit.yaw = Math.PI / 2;
    unit.currentSpeed = 0;
    unit.knockedTimer = 1.8;
    unit.body.velocity.set(9, 2.5, 3);
    unit.body.angularVelocity.set(3, 2, -4);
    unit.body.quaternion.setFromEuler(0.5, 1.2, 0.4);
    let minUp = 1;
    let lift = 0;
    run(90, { ...IDLE, handbrake: true }, (i) => {
      if (i < 1) return false;
      minUp = Math.min(minUp, upY(unit.body));
      lift = Math.max(lift, unit.body.position.y - ground(unit.body));
      return false;
    });
    record('shunted cruiser stays flat', minUp > 0.999 && lift < 0.6, `minUp=${minUp.toFixed(4)} maxLift=${lift.toFixed(2)} m`);

    // R with cruisers on the bumper: for 3 s every cruiser within 25 m is at a standstill
    const near = out.slice(0, 2);
    const hold = () => {
      near.forEach((p, k) => {
        const x = body.position.x - 9 - k * 7;
        p.body.position.set(x, map.getElevationAt(x, body.position.z) + 0.08, body.position.z + (k ? 3 : -3));
        p.yaw = 0;
        p.currentSpeed = 22;
        p.knockedTimer = 0;
      });
    };
    game.hud.cb.onResetCar();
    hold();
    const stars = ts.wantedStars;
    let fastest = 0;
    let closest = Infinity;
    let hit = false;
    const onHit = (e) => (hit = hit || ts.policePool.some((p) => p.body === e.body));
    body.addEventListener('collide', onHit);
    for (const p of ts.policePool) p.qaHeld = 0;
    run(170, { ...IDLE, handbrake: true }, (i) => {
      for (const p of ts.policePool) {
        if (!p.active) continue;
        const d = Math.hypot(p.body.position.x - body.position.x, p.body.position.z - body.position.z);
        closest = Math.min(closest, d);
        // A cruiser arriving at chase speed gets a third of a second to stop
        p.qaHeld = d < 25 ? (p.qaHeld ?? 0) + 1 : 0;
        if (p.qaHeld > 20) fastest = Math.max(fastest, speed(p.body));
      }
      return false;
    });
    body.removeEventListener('collide', onHit);
    record(
      'R: wanted cleared, 3 s guard, cruisers within 25 m hold',
      !hit && fastest < 2.8 && stars === 0 && ts.wantedStars === 0 && playerCar.health >= 99,
      `hit=${hit} fastestCruiser<=25m=${(fastest * 3.6).toFixed(1)} km/h closest=${closest.toFixed(1)} m stars=${stars}->${ts.wantedStars} health=${playerCar.health.toFixed(0)}`
    );

    // Clean driving: one star off after the quiet period, then one more every 10 s
    ts.resetGuard = 0;
    ts.addHeat(260, 'QA');
    const refilled = ts.wantedStars;
    const why = [];
    const addHeat = ts.addHeat.bind(ts);
    ts.addHeat = (amount, reason) => {
      why.push(reason);
      addHeat(amount, reason);
    };
    const trail = [ts.wantedStars];
    for (let i = 0; i < 4200 && ts.wantedStars > 0; i++) {
      ts.quietTimer += DT * 20; // the fade is a plain timer: run it 20x instead of 4,000 more physics steps
      run(1, { ...IDLE, handbrake: true });
      if (ts.wantedStars !== trail[trail.length - 1]) trail.push(ts.wantedStars);
    }
    const stepwise = trail.every((v, i) => i === 0 || v === trail[i - 1] - 1);
    record('wanted level fades while clean', refilled >= 3 && ts.wantedStars === 0 && stepwise && trail.length >= 3, `stars ${trail.join(' -> ')}${why.length ? ` heat: ${why.join(', ')}` : ''}`);
    ts.addHeat = addHeat;
    ts.resetPursuit();
  }

  // 5c. Follow camera with a house right behind the car: never behind or inside the wall
  if (want('camera')) {
    const base = spot(1);
    const lot = nearest(
      map.rowHouses.lots.map((l) => ({ ...l, x: l.ax + l.tx * l.w * 0.5, z: l.az + l.tz * l.w * 0.5 })),
      base.x,
      base.z,
      (l) => !col.wallHit(l.x - l.ox * 3.2, l.z - l.oz * 3.2, 1.3)
    );
    // Tail to the facade, 3.2 m off it; the camera normally trails 5.2 m behind
    const yaw = Math.atan2(lot.oz, -lot.ox);
    place(lot.x - lot.ox * 3.2, lot.z - lot.oz * 3.2, yaw, 0);
    let inWall = 0;
    let behind = 0;
    let frames = 0;
    for (const mode of [0, 1]) {
      playerCar.cameraMode = mode;
      for (let i = 0; i < 40; i++) {
        run(1, { ...IDLE, handbrake: true });
        playerCar.updateCamera(game.camera, DT);
        frames++;
        const c = game.camera.position;
        if (col.wallHit(c.x, c.z, 0.25)) inWall++;
        if ((c.x - lot.x) * lot.ox + (c.z - lot.z) * lot.oz > 0) behind++;
      }
    }
    playerCar.cameraMode = 0;
    record('camera stays in front of the wall behind the car', inWall === 0 && behind === 0, `frames=${frames} inWall=${inWall} behindFacade=${behind}`);
  }

  // 5c2. Kia Carnival (tall single-shell body): tyres on the road at every region spawn, first-person camera above the roof
  if (want('carnival')) {
    const was = playerCar.currentBrand.id;
    const load = async (id) => {
      playerCar.selectCarBrand(id);
      for (let n = 0; n < 300 && !playerCar.modelReady; n++) await new Promise((resolve) => setTimeout(resolve, 100));
    };
    await load('kia_carnival');
    const bad = [];
    let worst = 0;
    for (const r of REGIONS) {
      teleportPlayer(r.spawn.x, r.spawn.z, r.spawn.yaw);
      run(150, { ...IDLE, handbrake: true });
      playerCar.chassisGroup.position.copy(body.position);
      playerCar.chassisGroup.quaternion.copy(body.quaternion);
      playerCar.chassisGroup.updateMatrixWorld(true);
      // Measured against what each wheel ray actually stands on (ramps and decks included)
      let tyre = 0;
      let ride = 0;
      let contacts = 0;
      for (const w of playerCar.vehicle.wheelInfos) {
        if (!w.isInContact) continue;
        contacts++;
        const y = w.raycastResult.hitPointWorld.y;
        tyre = Math.max(tyre, Math.abs(w.worldTransform.position.y - w.radius - y));
        ride = Math.max(ride, Math.abs(body.position.y + playerCar.currentBrand.groundOffsetY - y));
      }
      worst = Math.max(worst, tyre, ride);
      if (contacts < 4 || tyre > 0.08 || ride > 0.12) bad.push(`${r.id}: wheels down ${contacts}/4 tyre ${tyre.toFixed(2)} body ${ride.toFixed(2)}`);
    }
    playerCar.cameraMode = 2;
    for (let i = 0; i < 30; i++) {
      run(1, { ...IDLE, handbrake: true });
      playerCar.updateCamera(game.camera, DT);
    }
    playerCar.cameraMode = 0;
    const roofGap = game.camera.position.y - body.position.y - ((playerCar.bonnetCam?.y ?? 0) - 0.22);
    record('Kia Carnival: on the road at every spawn, camera clear of the roof', bad.length === 0 && playerCar.bonnetCam !== null && roofGap > 0.15, bad.join('; ') || `${REGIONS.length} spawns, worst offset ${worst.toFixed(3)} m, camera ${roofGap.toFixed(2)} m above the roof`);
    await load(was);
  }

  // 5c3. Junction rules: wait on the stop line 3-4 m before the zebra, keep the box clear, no wrong-way driving
  if (want('junction')) {
    const others = ts.trafficPool.filter((u) => u.active);
    const u = others.find((o) => o.kind === 'car') ?? others[0];
    const saved = { signalFor: ts.signalFor, recycle: ts._recycleFarTrafficNearPlayer };
    ts._recycleFarTrafficNearPlayer = () => {};
    // A stop line that one of the routes drives through, away from the player's other test sites
    let pick = null;
    for (let li = 0; li < ts.routes.length && !pick; li++) {
      const loop = ts.routes[li]?.[1];
      if (!loop) continue;
      for (let i = 0; i < loop.length && !pick; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const dx = (b[0] - a[0]) / len;
        const dz = (b[1] - a[1]) / len;
        if (len < 40) continue;
        for (const cell of ts.gateGrid.values()) {
          for (const g of cell) {
            const t = (g.x - a[0]) * dx + (g.z - a[1]) * dz;
            if (g.dx * dx + g.dz * dz < 0.98 || t < 24 || t > len - 4) continue;
            if (Math.abs((g.x - a[0]) * dz - (g.z - a[1]) * dx) > 1.5) continue;
            // Straight, obstacle-free run-up and no other stop line on the way
            let clear = true;
            for (let d = 0; d <= 22 && clear; d += 2) clear = !col.wallHit(g.x - g.dx * d, g.z - g.dz * d, 2.6);
            if (clear) pick = { g, li, i, n: loop.length };
          }
        }
      }
    }
    if (!pick) record('junction rules', false, 'no stop line on any route');
    else {
      const { g } = pick;
      const yaw = Math.atan2(-g.dz, g.dx);
      const nose = u.kind === 'moto' ? 1.0 : u.kind === 'car' ? 2.2 : 3.8;
      for (const o of others) if (o !== u) ts._parkUnit(o, false);
      for (const p of ts.policePool) if (p.active) ts._parkUnit(p, true);
      const lane = ts._laneOffset(u, ts.routes[pick.li][1][(pick.i + 1) % pick.n]);
      const put = (back, heading = yaw) => {
        u.loopIdx = pick.li;
        u.dir = 1;
        u.prevWpIdx = pick.i;
        u.wpIdx = (pick.i + 1) % pick.n;
        u.yaw = heading;
        u.currentSpeed = u.baseSpeed;
        u.knockedTimer = 0;
        u.reverseTimer = 0;
        u.stuckTimer = 0;
        u.displaced = false;
        u.body.position.set(g.x - g.dx * back - g.dz * lane, map.getElevationAt(g.x, g.z) + 0.06, g.z - g.dz * back + g.dx * lane);
        u.body.velocity.set(0, 0, 0);
      };
      const toLine = () => (g.x - u.body.position.x) * g.dx + (g.z - u.body.position.z) * g.dz - nose;
      // Player parked well to the side: near enough to keep the unit live, out of its way
      place(g.x - g.dx * 30 + g.dz * 40, g.z - g.dz * 30 - g.dx * 40, yaw, 0);

      // a) red light
      ts.signalFor = () => 'R';
      put(20);
      run(420, { ...IDLE, handbrake: true });
      const redGap = toLine();
      const redSpeed = Math.abs(u.currentSpeed);
      // b) green, but a car is stopped right past the far side: wait before the box
      ts.signalFor = () => 'G';
      const blocker = others.find((o) => o !== u);
      blocker.active = true;
      blocker.body.collisionResponse = true;
      blocker.currentSpeed = 0;
      blocker.knockedTimer = 1e9; // stays where it is put
      blocker.yaw = yaw; // queued in the exit, facing the way the tested car travels
      blocker.body.position.set(g.x + g.dx * (g.box + 4) - g.dz * lane, map.getElevationAt(g.x, g.z) + 0.3, g.z + g.dz * (g.box + 4) + g.dx * lane);
      blocker.body.velocity.set(0, 0, 0);
      blocker.body.type = 2; // static while it blocks
      let deepest = redGap;
      run(300, { ...IDLE, handbrake: true }, () => {
        deepest = Math.min(deepest, toLine());
      });
      const boxGap = deepest;
      // c) exit free again: it drives through
      blocker.body.type = 1;
      blocker.knockedTimer = 0;
      ts._parkUnit(blocker, false);
      run(420, { ...IDLE, handbrake: true });
      const crossed = -toLine();
      // d) turned against the lane: facing the lane direction again (or re-seated) within 3 s
      put(20, yaw + Math.PI);
      run(180, { ...IDLE, handbrake: true });
      const seg = ts._loop(u);
      const w0 = seg[u.prevWpIdx];
      const w1 = seg[u.wpIdx];
      const dot = (Math.cos(u.yaw) * (w1[0] - w0[0]) - Math.sin(u.yaw) * (w1[1] - w0[1])) / (Math.hypot(w1[0] - w0[0], w1[1] - w0[1]) || 1);

      ts.signalFor = saved.signalFor;
      ts._recycleFarTrafficNearPlayer = saved.recycle;
      for (const o of others) if (!o.active) (o.active = true), (o.body.collisionResponse = true), respawn(o, body.position);
      const zebraGap = redGap + 3.5;
      record(
        'junction: stop line 3-4 m before the zebra, box kept clear, no wrong-way',
        redSpeed < 0.3 && redGap > -0.5 && redGap < 1 && boxGap > -0.8 && crossed > g.box - 4 && dot > 0,
        `red: nose ${zebraGap.toFixed(2)} m before the zebra at ${(redSpeed * 3.6).toFixed(1)} km/h; blocked exit: nose stays ${boxGap.toFixed(2)} m from the line; freed: ${crossed.toFixed(1)} m past (box ${g.box.toFixed(1)} m); reversed car lane dot=${dot.toFixed(2)}; gates=${[...ts.gateGrid.values()].reduce((n, c) => n + c.length, 0)}`
      );
    }
  }

  // 5c4. Cầu Sông Hàn: B turns the span 90° in 6-8 s, it stays open, AI waits off the span
  if (want('bridge')) {
    const lm = game.landmarks;
    lm.triggerSongHanBridge(false);
    run(480, { ...IDLE, handbrake: true });
    teleportPlayer(-355, -1184, 0.132);
    const u = ts.trafficPool.find((o) => o.active);
    const savedRecycle = ts._recycleFarTrafficNearPlayer;
    ts._recycleFarTrafficNearPlayer = () => {};
    const far = () => Math.hypot(u.body.position.x + 31, u.body.position.z + 1228);
    const aim = Math.atan2(62, 458); // along the bridge, heading east
    u.yaw = aim;
    u.knockedTimer = 0;
    u.reverseTimer = 0;
    u.body.position.set(-31 - Math.cos(aim) * 70, map.getElevationAt(-100, -1218) + 0.06, -1228 + Math.sin(aim) * 70);
    game.hud.cb.onToggleBridge();
    let t0 = -1;
    let t1 = -1;
    let closest = 99;
    let t = 0;
    run(60 * 40, { ...IDLE, handbrake: true }, () => {
      t += DT;
      if (t0 < 0 && lm.songHanAngle > 0) t0 = t;
      if (t1 < 0 && lm.songHanAngle >= Math.PI / 2 - 1e-6) t1 = t;
      if (lm.songHanAngle > 0) closest = Math.min(closest, far());
    });
    const swing = t1 - t0;
    const deg = (lm.songHanAngle * 180) / Math.PI;
    const stillOpen = lm.songHanOpen && lm.isSongHanOpen();
    lm.triggerSongHanBridge(false);
    run(480, { ...IDLE, handbrake: true });
    ts._recycleFarTrafficNearPlayer = savedRecycle;
    record('Cầu Sông Hàn: 90° in 6-8 s, stays open, AI waits', swing >= 6 && swing <= 8 && Math.abs(deg - 90) < 0.01 && stillOpen && closest > 41 && lm.songHanAngle === 0, `swing=${swing.toFixed(2)} s angle=${deg.toFixed(1)}° after 40 s open=${stillOpen} AI closest to pivot=${closest.toFixed(1)} m (span 39.5 m) closed again=${lm.songHanAngle === 0}`);
  }

  // 5d. Mỹ Khê: the GPS spawn looks out to sea and every beach umbrella stands in sand
  if (want('beach')) {
    const r = REGIONS.find((g) => g.id === 'mykhe').spawn;
    let seaAhead = 0;
    for (let d = 20; d <= 400 && !seaAhead; d += 5) {
      if (map.getSurfaceType(r.x + Math.cos(r.yaw) * d, r.z - Math.sin(r.yaw) * d) === 'Water') seaAhead = d;
    }
    const spots = map.beachUmbrellaSpots;
    const offSand = spots.filter((u) => map.getSurfaceType(u.x, u.z) !== 'CoastalSand').length;
    record('Mỹ Khê: spawn faces the sea, umbrellas in sand', seaAhead > 0 && spots.length > 100 && offSand === 0, `seaAhead=${seaAhead} m umbrellas=${spots.length} offSand=${offSand}`);
  }

  // 6+7. An AI vehicle whose route runs into a house: brakes instead of driving through,
  // then reverses out (near the player) or is respawned out of sight (far from the player)
  const stuck = (name, playerDist, want) => {
    const base = spot(1);
    const lot = nearest(
      map.rowHouses.lots.map((l) => ({ ...l, x: l.ax + l.tx * l.w * 0.5, z: l.az + l.tz * l.w * 0.5 })),
      base.x,
      base.z,
      (l) => {
        for (let d = 2; d <= 8; d += 1) if (col.wallHit(l.x - l.ox * d, l.z - l.oz * d, 1.3)) return false;
        // Middle of an unbroken terrace, so there is no alley to steer into
        for (let side = -20; side <= 20; side += 4) {
          if (!col.wallHit(l.x + l.tx * side + l.ox * 3, l.z + l.tz * side + l.oz * 3, 0)) return false;
        }
        return net.roadAt(l.x - l.ox * 6, l.z - l.oz * 6) !== null;
      }
    );
    // Player parks down the street, out of the way
    const px = lot.x - lot.ox * 6 + lot.tx * playerDist;
    const pz = lot.z - lot.oz * 6 + lot.tz * playerDist;
    place(px, pz, Math.atan2(-lot.tz, lot.tx), 0);
    const unit = ts.trafficPool.find((u) => u.active && u.kind === 'car' && u.knockedTimer <= 0);
    const saved = { loopIdx: unit.loopIdx, dir: unit.dir };
    // Temporary route straight through the house
    ts.routes[99] = {
      1: [[lot.x - lot.ox * 30, lot.z - lot.oz * 30], [lot.x + lot.ox * 40, lot.z + lot.oz * 40], [lot.x + lot.ox * 80, lot.z + lot.oz * 80]],
    };
    ts.routes[99][-1] = ts.routes[99][1];
    Object.assign(unit, { loopIdx: 99, dir: 1, prevWpIdx: 0, wpIdx: 1, displaced: true, stuckTimer: 0, stuckCount: 0, reverseTimer: 0 });
    unit.yaw = Math.atan2(-lot.oz, lot.ox);
    const ux = lot.x - lot.ox * 7;
    const uz = lot.z - lot.oz * 7;
    unit.body.position.set(ux, map.getElevationAt(ux, uz) + 0.06, uz);
    unit.body.velocity.set(0, 0, 0);
    unit.currentSpeed = 6;
    // Dead end: virtual walls 3 m either side of the unit, so it cannot steer round the house
    const realHit = col.wallHit.bind(col);
    col.wallHit = (x, z, r = 0) => {
      const depth = (x - lot.x) * lot.ox + (z - lot.z) * lot.oz;
      const across = Math.abs((x - lot.x) * lot.tx + (z - lot.z) * lot.tz);
      return (depth > -16 && depth < 0 && across + r > 3 && across - r < 4) || realHit(x, z, r);
    };
    const before = { ...ts.stats };
    let inWall = 0;
    let deepest = -Infinity;
    const trace = [];
    run(420, { ...IDLE, handbrake: true }, (i) => {
      if (unit.loopIdx !== 99) return true; // respawned onto a real route
      unit.displaced = true;
      const p = unit.body.position;
      if (i % 40 === 0) trace.push(`${i}:${((p.x - lot.x) * lot.ox + (p.z - lot.z) * lot.oz).toFixed(1)}/${((p.x - lot.x) * lot.tx + (p.z - lot.z) * lot.tz).toFixed(1)} v${unit.currentSpeed.toFixed(1)} st${(unit.stuckTimer || 0).toFixed(1)} dP${Math.hypot(p.x - body.position.x, p.z - body.position.z).toFixed(0)} n${unit.stuckCount} ${ts._lookAhead(unit, body.position)}`);
      deepest = Math.max(deepest, (p.x - lot.x) * lot.ox + (p.z - lot.z) * lot.oz);
      if (realHit(p.x, p.z, 0)) inWall++;
      return ts.stats[want] > before[want];
    });
    col.wallHit = realHit;
    const recovered = ts.stats[want] - before[want];
    if (unit.loopIdx === 99) {
      Object.assign(unit, saved, { displaced: false });
      if (!ts._respawn(unit, body.position)) ts._respawn(unit, body.position, Infinity);
    }
    delete ts.routes[99];
    const pass = recovered > 0 && inWall === 0 && deepest < 0;
    if (!pass) say(`  trace (step:depth/side speed stuckTimer lookAhead) ${trace.join('  ')}`);
    record(name, pass, `${want}=+${recovered} stepsInsideHouse=${inWall} closestToFacade=${(-deepest).toFixed(2)} m playerDist=${playerDist} m`);
  };
  if (want('reverse')) stuck('AI blocked by house: brake + reverse', 30, 'stuckReversals');
  if (want('respawn')) stuck('AI blocked by house: respawn out of sight', 66, 'stuckRespawns');

  // 8. Soak: stand, then drive, at each of the five QA spots while traffic and walkers recycle
  for (let i = 1; want('soak') && i <= 5; i++) {
    const s = spot(i);
    place(s.x, s.z, (s.yawDeg * Math.PI) / 180, 0);
    const m = run(220, (k) => (k > 60 && k < 150 ? GAS : IDLE));
    record(`soak spot ${i} (${s.name})`, m.maxVy < 5 && m.maxLift < 1.6 && m.minUp > 0.7, `maxVy=${m.maxVy.toFixed(2)} maxLift=${m.maxLift.toFixed(2)} minUp=${m.minUp.toFixed(2)} AI≤70m=${ts.trafficPool.filter((u) => u.active && Math.hypot(u.body.position.x - body.position.x, u.body.position.z - body.position.z) < 70).length}`);
  }

  record('no NaN in any body', totals.nan === 0, `count=${totals.nan}`);
  record('nothing fell through the ground', totals.fellThrough === 0, `count=${totals.fellThrough}`);
  record('AI never inside a house/tree/pole near the player', totals.aiInWall === 0, `unit-steps=${totals.aiInWall}`);
  record('AI spawn overlap', totals.spawnOverlap === 0, `${totals.spawnOverlap} of ${totals.aiSpawns} spawns`);
  record('AI spawn inside obstacle', totals.spawnInObstacle === 0, `${totals.spawnInObstacle} of ${totals.aiSpawns} spawns`);
  record('pedestrian spawn overlap', totals.pedSpawnOverlap === 0, `${totals.pedSpawnOverlap} of ${totals.pedSpawns} spawns`);
  record('pedestrian spawn inside obstacle', totals.pedSpawnInObstacle === 0, `${totals.pedSpawnInObstacle} of ${totals.pedSpawns} spawns`);

  const hats = streetscape.countPedestrianConicalHats();
  // Every loaded walker is inspected, including the ones parked out of range at this instant
  const walkers = streetscape.pedestrians.filter((p) => p.ready).length;
  record('no conical hat (nón lá) on any pedestrian', hats === 0 && walkers > 0, `hats=${hats} on ${walkers} loaded pedestrians`);

  ts._respawn = respawn;
  streetscape._relocatePedestrian = relocate;
  const s5 = spot(5);
  teleportPlayer(s5.x, s5.z, (s5.yawDeg * Math.PI) / 180);

  const pass = results.every((r) => r.pass);
  say(`${pass ? 'PASS' : 'FAIL'}: ${results.filter((r) => r.pass).length}/${results.length} checks, ${steps} physics steps`);
  say(`AI stats: ${JSON.stringify(ts.stats)}`);
  return { pass, steps, results, totals, log };
}
