import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadCarGltf } from './carCatalog.js';
import { fitPlateText } from './carOccupants.js';

const RIDER_MODELS = ['man_1', 'woman_1', 'man_2', 'woman_2', 'man_3', 'woman_3', 'man_4', 'woman_4'];
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();

/** Turns `bone` so it points from its own joint at `target` (world space). */
function aimBone(bone, child, target) {
  bone.updateWorldMatrix(true, true);
  const from = bone.getWorldPosition(_v0);
  const cur = child.getWorldPosition(_v1).sub(from).normalize();
  const want = target.clone().sub(from).normalize();
  const delta = _q0.setFromUnitVectors(cur, want);
  const world = bone.getWorldQuaternion(_q1).premultiply(delta);
  const parentInv = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(parentInv.multiply(world));
  bone.updateWorldMatrix(false, true);
}

/**
 * Seats a realistic rigged adult (Microsoft Rocketbox, MIT) on a scooter whose nose points +X.
 * `hip` is the seat point, `hands` the two grip points and `feet` the ankle points on the
 * footboard (z mirrored), all in the scooter's frame. Without `feet` the legs keep the chair pose.
 */
function seatRealRider(group, placeholder, seed, hip, hands, helmetColor, feet = null) {
  const name = RIDER_MODELS[seed % RIDER_MODELS.length];
  Promise.all([loadCarGltf(`/models/people/${name}.glb`), loadCarGltf('/models/people/sit.glb')])
    .then(([person, sit]) => {
      const src = person.scene;
      src.updateMatrixWorld(true);
      const toe = src.getObjectByName('Bip01_L_Toe0');
      const foot = src.getObjectByName('Bip01_L_Foot');
      const fwd = toe.getWorldPosition(new THREE.Vector3()).sub(foot.getWorldPosition(new THREE.Vector3()));
      const height = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3()).y || 1.75;

      const body = SkeletonUtils.clone(src);
      body.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = true;
          c.frustumCulled = false;
        }
      });
      const wrap = new THREE.Group();
      wrap.rotation.y = -Math.atan2(-fwd.z, fwd.x);
      wrap.scale.setScalar((name.startsWith('woman') ? 1.56 : 1.66) / height);
      wrap.add(body);

      // Chair pose for hips and legs, then reach for the grips
      const names = new Set();
      body.traverse((o) => names.add(o.name));
      const clip = sit.animations[0].clone();
      clip.tracks = clip.tracks.filter(
        (t) => t.name.endsWith('.quaternion') && names.has(t.name.slice(0, t.name.lastIndexOf('.')))
      );
      const mixer = new THREE.AnimationMixer(body);
      mixer.clipAction(clip).play();
      mixer.setTime(0);
      wrap.updateMatrixWorld(true);

      const bone = (n) => body.getObjectByName(n);
      const pelvis = bone('Bip01_Pelvis') || bone('Bip01');
      wrap.position.add(_v0.set(hip[0], hip[1], hip[2]).sub(pelvis.getWorldPosition(_v1)));
      wrap.updateMatrixWorld(true);
      for (const [side, sign] of [['L', -1], ['R', 1]]) {
        const upper = bone(`Bip01_${side}_UpperArm`);
        const fore = bone(`Bip01_${side}_Forearm`);
        const hand = bone(`Bip01_${side}_Hand`);
        if (!upper || !fore || !hand) continue;
        const grip = new THREE.Vector3(hands[0], hands[1], hands[2] * sign);
        // Elbow drops below the straight shoulder–grip line, like a relaxed rider
        const elbow = upper.getWorldPosition(new THREE.Vector3()).lerp(grip, 0.5);
        elbow.y -= 0.09;
        elbow.z += sign * 0.04;
        aimBone(upper, fore, elbow);
        aimBone(fore, hand, grip);
      }

      // Legs: two-bone IK so each sole rests on this scooter's footboard, knees forward and up
      if (feet) {
        for (const [side, sign] of [['L', -1], ['R', 1]]) {
          const thigh = bone(`Bip01_${side}_Thigh`);
          const calf = bone(`Bip01_${side}_Calf`);
          const foot = bone(`Bip01_${side}_Foot`);
          const toe = bone(`Bip01_${side}_Toe0`);
          if (!thigh || !calf || !foot) continue;
          const hipJoint = thigh.getWorldPosition(new THREE.Vector3());
          const upper = calf.getWorldPosition(new THREE.Vector3()).distanceTo(hipJoint);
          const lower = foot.getWorldPosition(new THREE.Vector3()).distanceTo(calf.getWorldPosition(new THREE.Vector3()));
          const ankle = new THREE.Vector3(feet[0], feet[1], feet[2] * sign);
          const reach = ankle.clone().sub(hipJoint);
          const d = Math.min(reach.length(), upper + lower - 0.005);
          reach.normalize();
          const along = (upper * upper - lower * lower + d * d) / (2 * d);
          const out = new THREE.Vector3(0.75, 0.66, sign * 0.12);
          out.addScaledVector(reach, -out.dot(reach)).normalize();
          const knee = hipJoint.clone().addScaledVector(reach, along).addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - along * along)));
          aimBone(thigh, calf, knee);
          aimBone(calf, foot, hipJoint.clone().addScaledVector(reach, d));
          if (toe) aimBone(foot, toe, foot.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0.14, -0.075, sign * 0.03)));
        }
      }

      const head = bone('Bip01_Head');
      if (head && helmetColor !== null) {
        const helmet = new THREE.Mesh(
          new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
          new THREE.MeshPhysicalMaterial({ color: helmetColor, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 })
        );
        helmet.scale.set(1.12, 1, 0.98);
        helmet.position.copy(head.getWorldPosition(_v0)).add(_v1.set(0.02, 0.085, 0));
        group.add(helmet);
      }
      group.add(wrap);
      placeholder.visible = false;
    })
    .catch((err) => console.warn('Rider model failed to load', err));
}

/** Proportions of the shared base body per model, and where its rider sits (scooter frame, metres). */
const SCOOTER_SHAPES = {
  honda_sh: { sx: 1.07, sy: 1.06, sz: 1.02, hip: [-0.14, 0.9, 0], hands: [0.38, 1.07, 0.255], feet: [0.2, 0.45, 0.1] },
  honda_lead: { sx: 1.12, sy: 0.92, sz: 1.16, hip: [-0.2, 0.8, 0], hands: [0.38, 0.95, 0.27], feet: [0.2, 0.4, 0.115] },
  vespa: { sx: 0.95, sy: 1.0, sz: 1.12, hip: [-0.12, 0.86, 0], hands: [0.34, 1.02, 0.265], feet: [0.19, 0.43, 0.11] },
  vinfast: { sx: 1.0, sy: 1.05, sz: 0.9, hip: [-0.13, 0.9, 0], hands: [0.36, 1.06, 0.235], feet: [0.2, 0.445, 0.09] },
  // Liberty: tall and narrow; Medley: the longest and widest; Vision: the smallest
  piaggio_liberty: { sx: 1.02, sy: 1.1, sz: 0.92, hip: [-0.13, 0.93, 0], hands: [0.36, 1.1, 0.23], feet: [0.2, 0.465, 0.09] },
  piaggio_medley: { sx: 1.13, sy: 1.04, sz: 1.12, hip: [-0.16, 0.89, 0], hands: [0.4, 1.05, 0.27], feet: [0.21, 0.44, 0.11] },
  honda_vision: { sx: 0.97, sy: 0.94, sz: 0.98, hip: [-0.15, 0.81, 0], hands: [0.33, 0.96, 0.24], feet: [0.18, 0.405, 0.095] },
};
/** Detailing (lamps, trim, wheel size) a model without its own set borrows. */
const SCOOTER_DETAIL = { piaggio_liberty: 'honda_sh', piaggio_medley: 'honda_sh', honda_vision: 'honda_lead' };
const SCOOTER_PLATES = { piaggio_liberty: ['43-K1', '241.24'], piaggio_medley: ['43-K1', '251.25'], honda_vision: ['43-K1', '271.27'] };

function createBikePlateTexture(line1 = '43-C1', line2 = '888.88', bg = '#f8fafc', fg = '#0f172a') {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 120;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 160, 120);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 152, 112);
  ctx.fillStyle = fg;
  fitPlateText(ctx, line1, 34, 128);
  ctx.fillText(line1, 80, 36);
  fitPlateText(ctx, line2, 36, 128);
  ctx.fillText(line2, 80, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Anatomically proportioned 3D Vietnamese Scooter Rider:
 *  - Oval ribcage windbreaker/hoodie jacket with collar, shoulder deltoids, waistband & sling bag
 *  - Visible neck, ears, dark hair nape, and contoured Vietnamese 3/4 / half-helmet with black rim gasket & straps
 *  - Articulated upper arms, elbows, forearms & hands gripping handlebars
 *  - Seated denim thighs, knee joints, tapered calves & white-soled sneakers on floorboards
 */
function buildRealisticVietnameseRider(
  jacketColor = 0x1e293b,
  helmetColor = 0xf8fafc,
  pantsColor = 0x1e3a5f,
  hasBackpack = true
) {
  const rider = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.62 });
  const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2b193, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x121318, roughness: 0.85 });
  const sneakerSoleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const helmMat = new THREE.MeshPhysicalMaterial({
    color: helmetColor,
    roughness: 0.16,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x090f1c,
    roughness: 0.08,
    metalness: 0.85,
    transparent: true,
    opacity: 0.82,
  });

  // 1. Seated Pelvis / Hips on Saddle
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.132, 0.14, 14), pantsMat);
  pelvis.scale.set(0.76, 1, 1.08);
  pelvis.position.set(-0.14, 0.84, 0);
  rider.add(pelvis);

  // 2. Tapered Oval Human Ribcage / Windbreaker Jacket (tilted slightly forward toward handlebars)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(-0.13, 0.90, 0);
  torsoPivot.rotation.z = -0.17; // forward lean (+X is forward, -Z rotation tilts +Y toward +X!)
  rider.add(torsoPivot);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.126, 0.37, 16), jacketMat);
  chest.scale.set(0.68, 1.0, 1.06); // human oval chest: wide across shoulders, slim front-to-back!
  chest.position.set(0, 0.20, 0);
  chest.castShadow = true;
  torsoPivot.add(chest);

  // Ribbed jacket waistband hem
  const waistHem = new THREE.Mesh(new THREE.CylinderGeometry(0.129, 0.129, 0.045, 16), trimDarkMat);
  waistHem.scale.set(0.71, 1.0, 1.07);
  waistHem.position.set(0, 0.025, 0);
  torsoPivot.add(waistHem);

  // Rounded Shoulder Deltoids + Folded Hoodie/Jacket Collar
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), jacketMat);
    shoulder.scale.set(0.88, 0.95, 1.05);
    shoulder.position.set(0, 0.355, side * 0.158);
    torsoPivot.add(shoulder);
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.022, 8, 16), jacketMat);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(0.95, 1.05, 1.0);
  collar.position.set(-0.008, 0.39, 0);
  torsoPivot.add(collar);

  // Compact Commuter Crossbody Bag / Urban Daypack on back (breaks up flat back from 3rd-person view!)
  if (hasBackpack) {
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65 });
    const pocketMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7 });
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.23, 0.19), bagMat);
    bag.position.set(-0.13, 0.21, 0);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.15), pocketMat);
    pocket.position.set(-0.175, 0.17, 0);
    const reflectStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, 0.016, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
    );
    reflectStrip.position.set(-0.191, 0.21, 0);
    torsoPivot.add(bag, pocket, reflectStrip);
  }

  // 3. Neck, Human Head, Ears, Dark Hair Nape & Authentic Vietnamese Half / 3-4 Helmet!
  const headGroup = new THREE.Group();
  headGroup.position.set(0.01, 0.43, 0);
  headGroup.rotation.z = 0.17; // keep head level looking straight down the road!
  torsoPivot.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.050, 0.09, 12), skinMat);
  neck.position.set(-0.01, 0.01, 0);
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.096, 14, 12), skinMat);
  head.scale.set(1.04, 1.08, 0.96);
  head.position.set(0.01, 0.105, 0);
  headGroup.add(head);

  // Ears & Dark Vietnamese Hair visible at the nape below the open-face helmet!
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.020, 8, 8), skinMat);
    ear.scale.set(0.6, 1.1, 0.5);
    ear.position.set(0.005, 0.10, side * 0.094);
    headGroup.add(ear);
  }
  const napeHair = new THREE.Mesh(
    new THREE.SphereGeometry(0.099, 12, 10, Math.PI * 0.55, Math.PI * 0.9, Math.PI * 0.35, Math.PI * 0.48),
    hairMat
  );
  napeHair.rotation.y = -Math.PI / 2;
  napeHair.position.set(0.005, 0.105, 0);
  headGroup.add(napeHair);

  // Contoured Vietnamese Half / 3-4 Open-Face Helmet Shell (NOT a full cue-ball sphere!)
  const helmetShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.112, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.60),
    helmMat
  );
  helmetShell.scale.set(1.08, 1.04, 0.98);
  helmetShell.position.set(0.008, 0.122, 0);
  helmetShell.rotation.z = 0.12;
  helmetShell.castShadow = true;
  headGroup.add(helmetShell);

  // Black rubber trim gasket around helmet opening + Rear aerodynamic vent decal + Chin straps
  const rimTrim = new THREE.Mesh(new THREE.TorusGeometry(0.107, 0.009, 8, 22), trimDarkMat);
  rimTrim.rotation.x = Math.PI / 2;
  rimTrim.scale.set(1.08, 0.98, 1.0);
  rimTrim.position.set(0.006, 0.090, 0);
  rimTrim.rotation.y = 0;
  headGroup.add(rimTrim);

  const rearBadge = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.022, 0.058),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
  );
  rearBadge.position.set(-0.112, 0.115, 0);
  headGroup.add(rearBadge);

  const frontVisor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.114, 0.116, 0.055, 14, 1, true, -Math.PI * 0.34, Math.PI * 0.68),
    visorMat
  );
  frontVisor.rotation.y = Math.PI / 2;
  frontVisor.position.set(0.018, 0.112, 0);
  headGroup.add(frontVisor);

  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.095, 0.006), trimDarkMat);
    strap.position.set(0.015, 0.058, side * 0.088);
    strap.rotation.x = side * 0.22;
    headGroup.add(strap);
  }

  // 4. Articulated Arms (Shoulder -> Bent Elbow -> Forearm -> Hand on Handlebar Grips)
  for (const side of [-1, 1]) {
    // Upper arm angling down and slightly outward to elbow
    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.20, 4, 8), jacketMat);
    upperArm.position.set(0.09, 1.14, side * 0.195);
    upperArm.rotation.z = 0.72;
    upperArm.rotation.x = -side * 0.14;

    // Forearm angling forward & slightly inward from elbow to handlebar grip (x=0.35, y=1.02, z=±0.25)
    const foreArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.20, 4, 8), jacketMat);
    foreArm.position.set(0.26, 1.04, side * 0.235);
    foreArm.rotation.z = 1.38;
    foreArm.rotation.y = side * 0.12;

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), skinMat);
    hand.scale.set(1.2, 0.85, 0.95);
    hand.position.set(0.36, 1.02, side * 0.255);
    rider.add(upperArm, foreArm, hand);

    // 5. Seated Thighs -> Knees -> Calves -> White-Soled Sneakers on Scooter Floorboard
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.24, 5, 8), pantsMat);
    thigh.position.set(0.04, 0.78, side * 0.125);
    thigh.rotation.z = 1.28;
    thigh.rotation.y = -side * 0.16;

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.26, 5, 8), pantsMat);
    calf.position.set(0.20, 0.54, side * 0.145);
    calf.rotation.z = 0.14;

    const sneaker = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.055, 0.076), trimDarkMat);
    sneaker.position.set(0.24, 0.36, side * 0.145);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.020, 0.080), sneakerSoleMat);
    sole.position.set(0.24, 0.325, side * 0.145);

    rider.add(thigh, calf, sneaker, sole);
  }

  return rider;
}

function buildRealisticPillionPassenger(shirtColor = 0xe11d48, helmetColor = 0xfacc15) {
  const pax = buildRealisticVietnameseRider(shirtColor, helmetColor, 0x1f2937, false);
  pax.position.set(-0.36, 0.04, 0);
  pax.scale.set(0.94, 0.95, 0.94);
  return pax;
}

export function createCarDriverFigure(shirtColor = 0x1e293b) {
  const g = new THREE.Group();
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2b193, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.30, 12), shirtMat);
  torso.scale.set(0.72, 1, 1.05);
  torso.position.set(0, 0.20, 0);
  torso.rotation.z = 0.18;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 10), skinMat);
  head.position.set(-0.03, 0.44, 0);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.096, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hair.position.set(-0.035, 0.455, 0);
  hair.rotation.z = 0.18;
  g.add(torso, head, hair);
  return g;
}

/**
 * Builds an authentic 3D Vietnamese Scooter facing +X with tire bottoms at y = 0,
 * powered by the real multi-material 3D `/models/oc_scooter.glb` mesh + brand-specific
 * sculptural detailing for: 'honda_sh' | 'honda_lead' | 'vespa' | 'vinfast'
 */
export function createVietnameseScooterMesh(
  variant = 'honda_sh',
  customColor = null,
  withRider = true,
  withPassenger = false,
  riderSeed = 0
) {
  const group = new THREE.Group();

  const defaults = {
    honda_sh: 0xf8fafc, // Pearl White SH 160i
    honda_lead: 0x991b1b, // Deep Burgundy Lead 125
    vespa: 0x5eead4, // Mint Teal Vespa Primavera
    vinfast: 0x0d9488, // Emerald Teal VinFast Evo200
  };
  const bodyHex = customColor !== null ? customColor : defaults[variant] || 0xf8fafc;

  // Shared live-recolorable physical paint material (used by both instant fallback & streamed GLB body!)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyHex,
    metalness: variant === 'vespa' ? 0.35 : 0.48,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const blackTrimMat = new THREE.MeshStandardMaterial({ color: 0x151922, roughness: 0.62 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.94, roughness: 0.12 });
  const alloyMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.24 });
  const seatColor = variant === 'vespa' ? 0x783f1d : variant === 'honda_lead' ? 0x362013 : 0x1b1e26;
  const seatMat = new THREE.MeshStandardMaterial({ color: seatColor, roughness: 0.52 });
  const headLedMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
  const tailLedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: new THREE.Color(0xff1a1a),
    emissiveIntensity: 1.8,
  });

  const detail = SCOOTER_DETAIL[variant] ?? variant;
  const isSH = detail === 'honda_sh';
  const isLead = detail === 'honda_lead';
  const isVespa = detail === 'vespa';
  const isVinFast = detail === 'vinfast';

  // One sculpted base body, four silhouettes: SH tall with big wheels, Lead long, low and wide,
  // Vespa short and round, Evo200 slim and upright
  const shape = SCOOTER_SHAPES[variant] ?? SCOOTER_SHAPES.honda_sh;

  // Wheel spinners wrapper (forwards .rotation.z from physics loop cleanly onto GLB Wheel_F & Wheel_R!)
  const wheelSpinRefs = { glbFront: null, glbRear: null, fbFront: null, fbRear: null };
  const makeWheelProxy = (keyGlb, keyFb) => ({
    rotation: {
      _z: 0,
      get z() {
        return this._z;
      },
      set z(val) {
        const delta = val - this._z;
        this._z = val;
        if (wheelSpinRefs[keyFb]) wheelSpinRefs[keyFb].rotation.z = val;
        // Inside oc_scooter.glb (+Z forward local space), wheel axle is local X!
        if (wheelSpinRefs[keyGlb]) wheelSpinRefs[keyGlb].rotation.x -= delta;
      },
    },
  });
  const frontWheelProxy = makeWheelProxy('glbFront', 'fbFront');
  const rearWheelProxy = makeWheelProxy('glbRear', 'fbRear');

  // 1. Sleek Instant Fallback Chassis (shown only for ~50ms before cached oc_scooter.glb clones in)
  const fallbackHolder = new THREE.Group();
  const rWheel = isSH ? 0.26 : 0.22;
  const tireGeo = new THREE.TorusGeometry(rWheel - 0.055, 0.055, 10, 20);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x14171f, roughness: 0.82 });
  const fbFW = new THREE.Mesh(tireGeo, tireMat);
  fbFW.position.set(0.62, rWheel, 0);
  const fbRW = new THREE.Mesh(tireGeo, tireMat);
  fbRW.position.set(-0.58, rWheel, 0);
  wheelSpinRefs.fbFront = fbFW;
  wheelSpinRefs.fbRear = fbRW;
  const fbShell = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.85, 6, 12), paintMat);
  fbShell.rotation.z = Math.PI / 2 - 0.15;
  fbShell.position.set(-0.08, 0.54, 0);
  fallbackHolder.add(fbFW, fbRW, fbShell);
  group.add(fallbackHolder);

  // 2. Load Real 3D Sculpted `/models/oc_scooter.glb` & Apply Brand-Specific Proportions & Details!
  const glbHolder = new THREE.Group();
  group.add(glbHolder);

  loadCarGltf('/models/oc_scooter.glb')
    .then((gltf) => {
      const clone = gltf.scene.clone(true);

      // Hide damage smoke mesh & fold kickstand up while driving
      clone.traverse((obj) => {
        const nm = (obj.name || '').toLowerCase();
        if (nm.includes('damage') || nm === 'stand' || nm.includes('stand_oc')) {
          obj.visible = false;
        }
        if (obj.name === 'Wheel_F') wheelSpinRefs.glbFront = obj;
        if (obj.name === 'Wheel_R') wheelSpinRefs.glbRear = obj;

        if (obj.isMesh && obj.visible) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mName = (obj.material?.name || '').toLowerCase();
          if (mName.includes('paint_body')) {
            obj.material = paintMat;
          } else if (mName.includes('seat_vinyl')) {
            obj.material = seatMat;
          }
        }
      });

      // Orient native +Z forward -> +X forward!
      const orient = new THREE.Group();
      orient.rotation.y = Math.PI / 2;
      orient.add(clone);

      orient.scale.set(shape.sx, shape.sy, shape.sz);
      orient.updateMatrixWorld(true);

      const box = new THREE.Box3();
      const tmp = new THREE.Box3();
      orient.traverse((c) => {
        if (c.isMesh && c.visible) {
          tmp.setFromObject(c);
          box.union(tmp);
        }
      });
      if (!box.isEmpty()) {
        const ctr = box.getCenter(new THREE.Vector3());
        orient.position.x -= ctr.x - 0.02;
        orient.position.z -= ctr.z;
        orient.position.y -= box.min.y;
      }

      glbHolder.add(orient);
      fallbackHolder.visible = false;

      // The tail of the body ends at a different place on each variant: bring the plate out past it
      group.updateWorldMatrix(true, true);
      const solid = [];
      orient.traverse((c) => {
        if (!c.isMesh) return;
        for (let o = c; o && o !== group; o = o.parent) if (!o.visible) return;
        solid.push(c);
      });
      const ray = new THREE.Raycaster();
      const { width, height } = plate.geometry.parameters;
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(plate.matrixWorld);
      let proud = 0;
      for (const u of [-0.5, 0, 0.5])
        for (const v of [-0.5, 0, 0.5]) {
          const from = plate.localToWorld(new THREE.Vector3(u * width, v * height, 0.6));
          ray.set(from, normal.clone().negate());
          const hit = ray.intersectObjects(solid, false)[0];
          if (hit) proud = Math.max(proud, plate.worldToLocal(hit.point.clone()).z);
        }
      if (proud > 0) plate.translateZ(proud + 0.012);
    })
    .catch(() => {});

  // 3. Authentic Brand-Specific Sculptural Details (Mirrors, Tail-lamps, Vespa Wasp-Cowls, SH Exhaust & Plate!)
  const detailGroup = new THREE.Group();
  group.add(detailGroup);

  if (isVespa || isLead) {
    // Smooth Italian wasp-body / wide U-box curved side cowls (no sharp box edges!)
    for (const side of [-1, 1]) {
      const hipCowl = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), paintMat);
      hipCowl.scale.set(1.75, 0.78, 0.56);
      hipCowl.position.set(-0.36, 0.54, side * 0.11);
      hipCowl.rotation.z = -0.14;
      hipCowl.castShadow = true;
      detailGroup.add(hipCowl);

      if (isVespa) {
        const chromeBead = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.44, 4, 8), chromeMat);
        chromeBead.rotation.z = Math.PI / 2 - 0.14;
        chromeBead.position.set(-0.36, 0.52, side * 0.235);
        detailGroup.add(chromeBead);
      }
    }
  }

  // Front Signature Lighting & Crest
  if (isSH) {
    const vLeft = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.21, 0.028), chromeMat);
    vLeft.position.set(0.58, 0.79, -0.065);
    vLeft.rotation.x = 0.36;
    const vRight = vLeft.clone();
    vRight.position.z = 0.065;
    vRight.rotation.x = -0.36;
    const chestLed = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.24), headLedMat);
    chestLed.position.set(0.59, 0.74, 0);
    detailGroup.add(vLeft, vRight, chestLed);
  } else if (isVespa) {
    const roundLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.06, 18), headLedMat);
    roundLamp.rotation.z = Math.PI / 2;
    roundLamp.position.set(0.46, 1.03, 0);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.080, 0.013, 10, 20), chromeMat);
    bezel.rotation.y = Math.PI / 2;
    bezel.position.set(0.49, 1.03, 0);
    const tie = new THREE.Mesh(new THREE.CapsuleGeometry(0.020, 0.34, 4, 8), chromeMat);
    tie.position.set(0.57, 0.71, 0);
    tie.rotation.z = 0.16;
    detailGroup.add(roundLamp, bezel, tie);
  } else if (isVinFast) {
    const vfCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.20, 0.024), vfCyanMat);
      wing.position.set(0.58, 0.77, side * 0.07);
      wing.rotation.x = -side * 0.44;
      detailGroup.add(wing);
    }
  }

  if (isLead) {
    // Lead: headlamp low on a broad front apron with a chrome V, deep under-seat box bulging at the tail
    const apron = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), paintMat);
    apron.scale.set(0.42, 1.25, 1.05);
    apron.position.set(0.56, 0.66, 0);
    const lamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.2, 4, 10), headLedMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0.645, 0.7, 0);
    detailGroup.add(apron, lamp);
    for (const side of [-1, 1]) {
      const garnish = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.022), chromeMat);
      garnish.position.set(0.64, 0.56, side * 0.05);
      garnish.rotation.x = side * 0.4;
      detailGroup.add(garnish);
    }
    const trunk = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), paintMat);
    trunk.scale.set(1.5, 0.7, 1.1);
    trunk.position.set(-0.6, 0.6, 0);
    detailGroup.add(trunk);
  } else if (isVespa) {
    // Vespa: domed front mudguard with a chrome crest, round steel tail
    const fender = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), paintMat);
    fender.scale.set(1.25, 0.8, 0.5);
    fender.position.set(0.63, 0.3, 0);
    const crest = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.1, 4, 8), chromeMat);
    crest.rotation.z = Math.PI / 2 - 0.35;
    crest.position.set(0.72, 0.46, 0);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), paintMat);
    rump.scale.set(1.2, 0.85, 1.0);
    rump.position.set(-0.62, 0.56, 0);
    detailGroup.add(fender, crest, rump);
  } else if (isVinFast) {
    // Evo200: flat bench tail with a full-width LED bar, hub motor in the rear wheel, LED ring up front
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.24), blackTrimMat);
    bench.position.set(-0.5, 0.76, 0);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.25), tailLedMat);
    bar.position.set(-0.76, 0.74, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.13, 20), blackTrimMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(-0.6, 0.235, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 8, 20), headLedMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(0.6, 0.72, 0);
    detailGroup.add(bench, bar, hub, ring);
  }

  // Sleek Stalk Rear-View Mirrors on Handlebars
  const mirrorY = isSH ? 1.06 : 1.00;
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.19, 6), chromeMat);
    stalk.position.set(0.35, mirrorY + 0.11, side * 0.23);
    stalk.rotation.x = -side * 0.28;

    let mirrorHead;
    if (isVespa) {
      mirrorHead = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), chromeMat);
      mirrorHead.scale.set(0.32, 1, 1);
    } else {
      mirrorHead = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), blackTrimMat);
      mirrorHead.scale.set(0.32, 0.72, 1.28);
    }
    mirrorHead.position.set(0.34, mirrorY + 0.20, side * 0.285);
    detailGroup.add(stalk, mirrorHead);
  }

  // Sculpted Rear Grab Spoiler, Dual Coil Shocks, Exhaust Muffler (except electric VinFast!), 3D LED Tail & License Plate!
  const tailY = isSH ? 0.76 : 0.71;
  const grabArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.155, 0.019, 8, 16, Math.PI),
    isSH ? alloyMat : chromeMat
  );
  grabArc.rotation.x = Math.PI / 2;
  grabArc.rotation.z = -Math.PI / 2;
  grabArc.position.set(-0.66, tailY + 0.05, 0);
  detailGroup.add(grabArc);

  // Dual Rear Shock Absorber Coils (Phuộc sau lò xo đỏ/crôm thực tế nhìn từ sau xe!)
  const springMat = new THREE.MeshStandardMaterial({
    color: isSH ? 0xdc2626 : 0xcbd5e1,
    metalness: 0.7,
    roughness: 0.28,
  });
  for (const side of [-1, 1]) {
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 8), springMat);
    shock.position.set(-0.56, 0.39, side * 0.135);
    shock.rotation.z = -0.22;
    detailGroup.add(shock);
  }

  if (!isVinFast) {
    // Realistic right-side tapered scooter exhaust canister + brushed stainless heat-shield
    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.058, 0.46, 12), blackTrimMat);
    muffler.rotation.z = Math.PI / 2 - 0.16;
    muffler.position.set(-0.48, 0.30, 0.185);
    const heatShield = new THREE.Mesh(new THREE.CapsuleGeometry(0.030, 0.26, 4, 8), alloyMat);
    heatShield.rotation.z = Math.PI / 2 - 0.16;
    heatShield.scale.set(1, 1, 0.35);
    heatShield.position.set(-0.47, 0.31, 0.235);
    detailGroup.add(muffler, heatShield);
  }

  // Sculpted Curved 3D LED Taillight + Angled Rear Mudguard + Đà Nẵng 2-Line Scooter Plate
  const tailLamp = isVespa
    ? new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), tailLedMat)
    : new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.13, 4, 8), tailLedMat);
  if (!isVespa) tailLamp.rotation.x = Math.PI / 2;
  tailLamp.position.set(-0.77, tailY - 0.02, 0);

  const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.21, 0.15), blackTrimMat);
  rearFender.position.set(-0.76, 0.47, 0);
  rearFender.rotation.z = 0.30;

  const plateTex = SCOOTER_PLATES[variant]
    ? createBikePlateTexture(...SCOOTER_PLATES[variant])
    : isVinFast
    ? createBikePlateTexture('43-MĐ1', '686.86')
    : createBikePlateTexture('43-C1', isSH ? '999.99' : isVespa ? '797.97' : '568.79');
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.155, 0.115),
    new THREE.MeshBasicMaterial({ map: plateTex })
  );
  plate.position.set(-0.021, 0.02, 0);
  plate.rotation.y = -Math.PI / 2;
  // Lies on the rear face of the mudguard and leans back with it
  const plateHolder = new THREE.Group();
  plateHolder.position.copy(rearFender.position);
  plateHolder.rotation.z = rearFender.rotation.z;
  plateHolder.add(plate);
  detailGroup.add(tailLamp, rearFender, plateHolder);

  // 4. Anatomically Proportioned 3D Vietnamese Rider & Optional Pillion Passenger
  if (withRider) {
    const outfits = {
      honda_sh: [0x1e293b, 0xf8fafc, 0x1e3a5f], // Navy windbreaker, pearl white 3/4 helmet, dark denim jeans
      honda_lead: [0xbe123c, 0xfef08a, 0x1f2937], // Rose sun-hoodie, cream helmet, black trousers
      vespa: [0xd97706, 0xf8fafc, 0x1e3a5f], // Tan-amber jacket, white retro helmet, blue jeans
      vinfast: [0x0284c7, 0x5eead4, 0x0f172a], // Sky-blue jacket, teal helmet, charcoal pants
    };
    const [jCol, hCol, pCol] = outfits[variant] || outfits.honda_sh;
    const rider = buildRealisticVietnameseRider(jCol, hCol, pCol, !withPassenger);
    group.add(rider);
    seatRealRider(group, rider, riderSeed, shape.hip, shape.hands, hCol, shape.feet);

    if (withPassenger) {
      const passenger = buildRealisticPillionPassenger(
        isSH ? 0xe11d48 : 0x38bdf8,
        isVinFast ? 0xf8fafc : 0xfacc15
      );
      group.add(passenger);
      seatRealRider(group, passenger, riderSeed + 3, [-0.47, 0.9, 0], [-0.2, 0.93, 0.19], isVinFast ? 0xf8fafc : 0xfacc15);
    }
  }

  return {
    group,
    paintMat,
    tailLedMat,
    frontWheel: frontWheelProxy,
    rearWheel: rearWheelProxy,
  };
}
