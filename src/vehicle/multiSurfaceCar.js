import { attachVietnamPlates, createDriverBust, fitPlateText, driverClassFor, DRIVER_OFFSETS, seatDriver, steerDriver } from './carOccupants.js';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { COLLISION_GROUPS, REGIONS } from '../world/mergedMapBuilder.js';
import {
  buildNormalizedCarInstance,
  CAR_BRANDS,
  CAR_PAINTS,
  loadCarGltf,
  optimizeCarHolder,
  loadCarModelForSpec,
  hasLineupModel,
} from './carCatalog.js';
import {
  createVietnameseScooterMesh,
} from './vietnamScooters.js';
import { attachRaycastClampedCsgtKit, createVehicleMesh } from '../ai/trafficAndPolice.js';

export const loadFerrariModel = () => loadCarGltf('/models/ferrari.glb');

export const DAMAGE_CAP = 12;
export const DAMAGE_COOLDOWN_MS = 600;
export const DAMAGE_MIN_KMH = 12;
export const SPAWN_IMMUNITY_S = 2.5;
export const CSGT_CONTACT_GAP_MS = 1500;

export const SURFACE_PROFILES = {
  UrbanHighwayAsphalt: { gripF: 3.55, gripR: 3.15, drag: 5, bump: 0, smokeColor: 0xe2e8f0, label: 'NHỰA ĐÔ THỊ ĐÀ NẴNG' },
  MountainPassAsphalt: { gripF: 3.1, gripR: 2.55, drag: 6, bump: 0, smokeColor: 0xcbd5e1, label: 'ĐÈO SƠN TRÀ' },
  AncientMossStone: { gripF: 2.75, gripR: 2.25, drag: 8, bump: 0.75, smokeColor: 0xd6d3d1, label: 'ĐÁ LÁT PHỐ' },
  CoastalSand: { gripF: 2.2, gripR: 1.85, drag: 16, bump: 0.4, smokeColor: 0xfde68a, label: 'CÁT BIỂN MỸ KHÊ' },
  HighlandMudDirt: { gripF: 2.05, gripR: 1.7, drag: 18, bump: 0.8, smokeColor: 0x92400e, label: 'ĐƯỜNG ĐẤT' },
  SpillwayWet: { gripF: 1.9, gripR: 1.5, drag: 8, bump: 0.25, smokeColor: 0xe0f2fe, label: 'MẶT CẦU ƯỚT' },
  Water: { gripF: 1.2, gripR: 1.0, drag: 30, bump: 0, smokeColor: 0xe0f2fe, label: 'SÔNG HÀN / BIỂN' },
};

function createLicensePlateTexture(plateText = '43A - 886.88') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = '#0f172a';
  fitPlateText(ctx, plateText, 34, 222);
  ctx.fillText(plateText, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const HEADLIGHT_TARGET_M = 24;
const HEADLIGHT_INTENSITY = 110;

/** Two low beams fanning out from the bumper (left edge of the texture) and fading with distance. */
function createBeamPoolTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 256; x++) {
      const u = x / 255;
      const v = (y - 63.5) / 63.5;
      const half = 0.16 + u * 0.62; // beam half-width at this distance
      let a = 0;
      for (const lamp of [-0.2, 0.2]) {
        const d = Math.abs(v - lamp * (1 - u)) / half;
        a += Math.max(0, 1 - d * d);
      }
      a *= 0.5 * Math.min(1, u * 9) * Math.pow(1 - u, 1.25);
      const i = (y * 256 + x) * 4;
      img.data[i] = 255 * a;
      img.data[i + 1] = 248 * a;
      img.data[i + 2] = 225 * a;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const camRay = new THREE.Raycaster();

/**
 * Height the first-person camera needs at `eye.x` to clear the roof of a freshly loaded body
 * (`holder` not yet moved, so its space is chassis space). Tall bodies such as the Carnival would
 * otherwise put the camera inside the shell and show a black frame.
 */
function roofClearCam(holder, eye) {
  holder.updateMatrixWorld(true);
  const solid = [];
  holder.traverse((o) => {
    if (o.isMesh && o.visible && o.name !== 'vn-plate') solid.push(o);
  });
  let top = -Infinity;
  for (const dx of [-0.5, 0, 0.5]) {
    for (const z of [-0.35, 0, 0.35]) {
      camRay.set(new THREE.Vector3(eye.x + dx, 4, z).applyMatrix4(holder.matrixWorld), new THREE.Vector3(0, -1, 0));
      camRay.far = 6;
      const hit = camRay.intersectObjects(solid, false)[0];
      if (hit) top = Math.max(top, holder.worldToLocal(hit.point).y);
    }
  }
  return top + 0.22 > eye.y ? { x: eye.x, y: top + 0.22 } : null;
}

export class MultiSurfaceCar {
  constructor(scene, physicsWorld, vehicleMaterial, onImpact) {
    this.scene = scene;
    this.world = physicsWorld;
    this.vehicleMaterial = vehicleMaterial;
    this.onImpact = onImpact;

    this.chassisBody = null;
    this.vehicle = null;
    this.chassisGroup = new THREE.Group();
    this.activeModelHolder = null;
    this.fallbackGroup = new THREE.Group();
    this.paintMaterials = [];
    this.plateMesh = null;
    this.shadowPlane = null;
    this.scooterWheels = null;
    this.playerPoliceStrobe = null;

    // Default brand: Mazda 6 Signature Sport (or switchable immediately to Kia / BMW / Mercedes!)
    this.currentBrand = CAR_BRANDS[0]; // BMW M4 Competition default
    this.paintIndex = 0;
    this.loadToken = 0;

    this.fallbackMat = new THREE.MeshPhysicalMaterial({
      color: this.currentBrand.defaultColor,
      metalness: 0.78,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });

    this.nitroFlames = [];
    this.nitroLight = null;
    this.rearGlowLight = null;

    this.isPrototype = false;
    this.nitro = 100;
    this.nitroActive = false;
    this.drifting = false;
    this.driftIntensity = 0;
    this.speedKmh = 0;
    this.steerAngle = 0;
    this.health = 100;
    this.gameTime = 0;
    this.lastDamageAt = -Infinity;
    this.lastDamage = 0;

    this.cameraMode = 0;
    this.camPos = new THREE.Vector3(-400, 4.2, 8);
    this.camLook = new THREE.Vector3(-370, 1.1, 6);
    this.currentFov = 58;

    this.airborneTime = 0;
    this.jumpStartPos = new THREE.Vector3();
    this.jumpType = null;
    this.slowMoScale = 1.0;
    this.tougeScore = 0;
    this.tougeCombo = 1;
    this.tougeIdleTimer = 0;

    this.onStuntJump = null;
    this.onWaterRescue = null;
    this.onTougeScore = null;

    this.skidPool = [];
    this.skidIndex = 0;
    this.lastSkidPos = [null, null];
    this.smokePool = [];
    this.smokeIndex = 0;
    this.smokeTimer = 0;

    this._buildPhysics();
    this._buildBaseAttachments();
    this._buildParticlesAndSkids();
    this.selectCarBrand('bmw');
  }

  _buildPhysics() {
    this.chassisBody = new CANNON.Body({
      mass: this.currentBrand.mass,
      material: this.vehicleMaterial,
      collisionFilterGroup: COLLISION_GROUPS.VEHICLE,
      collisionFilterMask: -1,
      linearDamping: 0.02,
      angularDamping: 0.22,
    });
    this.chassisBody.addShape(
      new CANNON.Box(new CANNON.Vec3(2.26, 0.36, 0.96)),
      new CANNON.Vec3(0, 0.24, 0)
    );
    const start = REGIONS[0].spawn;
    this.chassisBody.position.set(start.x, start.y, start.z);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, start.yaw || 0, 0));
    this.chassisBody.quaternion.set(q.x, q.y, q.z, q.w);

    this.chassisBody.addEventListener('collide', (e) => {
      const relVel = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (relVel > 3.5) {
        const norm = Math.min(1, (relVel - 3.5) / 24);
        // One hit costs at most 12 points and the next one counts 0.6 s later, so grinding along
        // a shopfront is one impact, not sixty. Against walls, trees and poles a brush under
        // 12 km/h costs nothing.
        const now = this.gameTime * 1000;
        const brush = e.body.mass === 0 && this.chassisBody.velocity.length() * 3.6 < DAMAGE_MIN_KMH;
        // A cruiser leaning on the car is one hit: nothing more until it has let go for CSGT_CONTACT_GAP_MS
        const leaning = e.body.isCsgt && now - (e.body.playerTouchAt ?? -Infinity) < CSGT_CONTACT_GAP_MS;
        if (!brush && !leaning && !this.immune && now - this.lastDamageAt >= DAMAGE_COOLDOWN_MS) {
          this.lastDamageAt = now;
          this.lastDamage = Math.min(DAMAGE_CAP, norm * 13);
          this.health = Math.max(15, this.health - this.lastDamage);
        }
        if (relVel > 9 && this.tougeScore > 0) {
          this.tougeScore = 0;
          this.tougeCombo = 1;
        }
        if (this.onImpact) this.onImpact(relVel, e.body);
      }
      if (e.body.isCsgt) e.body.playerTouchAt = this.gameTime * 1000;
    });

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexForwardAxis: 0,
      indexUpAxis: 1,
      indexRightAxis: 2,
    });

    const wheelOptions = {
      radius: 0.36,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 46,
      suspensionRestLength: 0.42,
      frictionSlip: 3.2,
      dampingRelaxation: 4.8,
      dampingCompression: 4.4,
      maxSuspensionForce: 140000,
      rollInfluence: 0.06,
      axleLocal: new CANNON.Vec3(0, 0, 1),
      chassisConnectionPointLocal: new CANNON.Vec3(),
      maxSuspensionTravel: 0.34,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    };

    const coords = [
      [1.42, -0.02, -0.84, true],
      [1.42, -0.02, 0.84, true],
      [-1.42, -0.02, -0.84, false],
      [-1.42, -0.02, 0.84, false],
    ];
    for (const [wx, wy, wz, isFront] of coords) {
      this.vehicle.addWheel({
        ...wheelOptions,
        isFrontWheel: isFront,
        chassisConnectionPointLocal: new CANNON.Vec3(wx, wy, wz),
      });
    }
    this.vehicle.addToWorld(this.world);
  }

  _buildBaseAttachments() {
    // Sleek sculpted fallback silhouette while a newly selected GLB streams in
    const shape = new THREE.Shape();
    shape.moveTo(-2.2, -0.45);
    shape.quadraticCurveTo(-2.2, 0.15, -1.75, 0.22);
    shape.lineTo(-0.85, 0.66);
    shape.quadraticCurveTo(-0.1, 0.72, 0.52, 0.64);
    shape.lineTo(1.22, 0.18);
    shape.quadraticCurveTo(1.92, 0.1, 2.25, -0.22);
    shape.lineTo(2.2, -0.45);
    shape.closePath();
    const fbGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.66,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.1,
      bevelSegments: 3,
    });
    fbGeo.translate(0, 0, -0.83);
    this.fallbackGroup.add(new THREE.Mesh(fbGeo, this.fallbackMat));
    this.chassisGroup.add(this.fallbackGroup);

    // Soft AO shadow underneath car
    const aoTex = new THREE.TextureLoader().load('/models/ferrari_ao.png');
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 2.55),
      new THREE.MeshBasicMaterial({
        map: aoTex,
        blending: THREE.MultiplyBlending,
        toneMapped: false,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -0.66, 0);
    this.shadowPlane = shadowPlane;
    this.chassisGroup.add(shadowPlane);

    // Headlight beam & soft fill light
    const beam = new THREE.SpotLight(0xf0f9ff, HEADLIGHT_INTENSITY, 85, Math.PI / 5.5, 0.5, 1.3);
    beam.position.set(2.25, 0.15, 0);
    beam.target.position.set(HEADLIGHT_TARGET_M, -0.6, 0);
    this.chassisGroup.add(beam, beam.target);
    this.headBeam = beam;
    // The pool of light on the road: reads at any graphics level, where the spot alone is faint
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(HEADLIGHT_TARGET_M + 4, 7.5),
      new THREE.MeshBasicMaterial({
        map: createBeamPoolTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(2.3 + (HEADLIGHT_TARGET_M + 4) / 2, -0.6, 0);
    pool.visible = false;
    pool.name = 'headlight-pool';
    this.chassisGroup.add(pool);
    this.headPool = pool;

    const carKeyLight = new THREE.PointLight(0xffffff, 2.8, 10, 1.4);
    carKeyLight.position.set(-1.4, 2.5, 0);
    this.chassisGroup.add(carKeyLight);

    this.rearGlowLight = new THREE.PointLight(0xff1e1e, 1.4, 5.5, 1.6);
    this.rearGlowLight.position.set(-2.45, 0.15, 0);
    this.chassisGroup.add(this.rearGlowLight);

    // Đà Nẵng license plate on rear
    this.plateMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.115),
      new THREE.MeshBasicMaterial({ map: createLicensePlateTexture(this.currentBrand.plate) })
    );
    this.plateMesh.position.set(-2.42, -0.1, 0);
    this.plateMesh.rotation.y = -Math.PI / 2;
    this.chassisGroup.add(this.plateMesh);

    // Twin exhaust Nitro flames
    const flameGeo = new THREE.ConeGeometry(0.11, 1.05, 8);
    flameGeo.rotateZ(Math.PI / 2);
    for (const ez of [-0.46, 0.46]) {
      const flame = new THREE.Mesh(
        flameGeo,
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 })
      );
      flame.position.set(-2.68, -0.34, ez);
      flame.visible = false;
      this.chassisGroup.add(flame);
      this.nitroFlames.push(flame);
    }
    this.nitroLight = new THREE.PointLight(0x38bdf8, 0, 18, 1.6);
    this.nitroLight.position.set(-2.7, -0.1, 0);
    this.chassisGroup.add(this.nitroLight);

    this.scene.add(this.chassisGroup);
  }

  selectCarBrand(brandId) {
    const spec = CAR_BRANDS.find((b) => b.id === brandId) || CAR_BRANDS[0];
    this.currentBrand = spec;
    this.paintIndex = 0;
    this.bonnetCam = null;
    if (this.chassisBody) {
      // A new car starts at rest, upright on its current heading and undamaged
      const b = this.chassisBody;
      const yaw = Math.atan2(-2 * (b.quaternion.x * b.quaternion.z - b.quaternion.w * b.quaternion.y), 1 - 2 * (b.quaternion.y * b.quaternion.y + b.quaternion.z * b.quaternion.z));
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
      b.quaternion.setFromEuler(0, yaw, 0);
      this.health = 100;
    }
    const myToken = ++this.loadToken;

    if (spec.isScooter) {
      this.playerPoliceStrobe = null;
      if (this.activeModelHolder) {
        this.chassisGroup.remove(this.activeModelHolder);
        this.activeModelHolder = null;
      }
      const builtScooter = createVietnameseScooterMesh(
        spec.scooterVariant,
        spec.defaultColor,
        true,
        false
      );
      const holder = new THREE.Group();
      builtScooter.group.position.y = spec.groundOffsetY;
      holder.add(builtScooter.group);
      this.activeModelHolder = holder;
      this.scooterWheels = [builtScooter.frontWheel, builtScooter.rearWheel];
      this.paintMaterials = [builtScooter.paintMat];
      this.chassisGroup.add(this.activeModelHolder);

      this.modelReady = true;
      this.fallbackGroup.visible = false;
      if (this.plateMesh) this.plateMesh.visible = false;
      if (this.shadowPlane) this.shadowPlane.scale.set(0.42, 0.34, 1);
      if (this.nitroFlames.length >= 2) {
        this.nitroFlames[0].position.set(-0.98, -0.28, 0);
        this.nitroFlames[1].position.set(-0.98, -0.28, 0);
      }
      return spec;
    }

    this.scooterWheels = null;
    this.playerPoliceStrobe = null;
    if (this.shadowPlane) this.shadowPlane.scale.set(1, 1, 1);
    if (this.nitroFlames.length >= 2) {
      this.nitroFlames[0].position.set(-2.52, -0.34, -0.46);
      this.nitroFlames[1].position.set(-2.52, -0.34, 0.46);
    }

    // Update fallback silhouette & license plate immediately (keep physics mass constant to avoid cannon-es shapeOffset drift!)
    this.fallbackMat.color.setHex(spec.defaultColor);
    // The previous body goes at once: a Mazda must not linger under a Peugeot's name while the
    // new model streams in. The box stand-in is shown only if the model fails.
    if (this.activeModelHolder) {
      this.chassisGroup.remove(this.activeModelHolder);
      this.activeModelHolder = null;
      this.driver = null;
    }
    this.bonnetCam = null;
    this.paintMaterials = [];
    this.fallbackGroup.visible = false;
    this.modelReady = false;
    if (this.plateMesh) {
      // Belongs to the box stand-in: with no body it would hang in mid-air while the model loads
      this.plateMesh.visible = false;
      this.plateMesh.material.map = createLicensePlateTexture(spec.plate);
      this.plateMesh.material.needsUpdate = true;
      this.plateMesh.position.x = -spec.lengthMeters * 0.5 + 0.06;
      this.plateMesh.position.y = spec.plateY ?? (spec.id === 'mercedes' ? -0.18 : -0.15);
      // Nitro flames leave the tail of this body, whatever its length
      const tail = -spec.lengthMeters * 0.5;
      this.nitroFlames.forEach((flame, k) => {
        flame.position.set(tail - 0.45, spec.isScooter ? -0.2 : -0.34, (k ? 1 : -1) * (spec.isScooter ? 0.07 : Math.min(0.46, spec.lengthMeters * 0.1)));
      });
      this.nitroLight.position.x = tail - 0.4;
      // Models with a plate baked into their texture get ours sized to cover it
      this.plateMesh.scale.setScalar(spec.plateScale ?? 1);
    }

    if (spec.procedural && !hasLineupModel(spec.id)) {
      if (this.activeModelHolder) this.chassisGroup.remove(this.activeModelHolder);
      const { group, paintMat } = createVehicleMesh(spec.procedural, spec.defaultColor);
      const box = new THREE.Box3().setFromObject(group);
      group.scale.setScalar(spec.lengthMeters / box.getSize(new THREE.Vector3()).x);
      group.position.set(-box.getCenter(new THREE.Vector3()).x * group.scale.x, spec.groundOffsetY, 0);
      group.traverse((o) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = true;
      });
      const holder = new THREE.Group();
      holder.add(group);
      this.activeModelHolder = holder;
      this.paintMaterials = paintMat ? [paintMat] : [];
      this.chassisGroup.add(holder);
      this.fallbackGroup.visible = false;
      this.modelReady = true;
      return spec;
    }

    loadCarModelForSpec(spec)
      .then(({ gltf, spec: modelSpec }) => {
        if (myToken !== this.loadToken) return;

        if (this.activeModelHolder) {
          this.chassisGroup.remove(this.activeModelHolder);
          this.activeModelHolder = null;
          this.driver = null;
        }

        // One mesh per material: a Sketchfab car is 200+ sub-meshes, each its own draw call
        const built = optimizeCarHolder(buildNormalizedCarInstance(gltf, modelSpec), `${modelSpec.url}|${modelSpec.id}|player`);
        this.activeModelHolder = built.holder;
        this.paintMaterials = built.paintMaterials;

        // Special Vietnamese CSGT Police Cruiser livery & roof LED strobe setup!
        if (spec.isPoliceCruiser) {
          const { lightRefs } = attachRaycastClampedCsgtKit(this.activeModelHolder, this.activeModelHolder, 0, false);
          const redLensMat = lightRefs?.redEmitterMat ?? null;
          const blueLensMat = lightRefs?.blueEmitterMat ?? null;
          if (this.plateMesh) this.plateMesh.visible = false;
          this.playerPoliceStrobe = { redLensMat, blueLensMat };
        }

        // Our own plates sit on the real bumper surface, front and rear
        if (this.plateMesh) this.plateMesh.visible = false;
        if (!spec.isPoliceCruiser) {
          const truck = driverClassFor(spec, built.dimensions) === 'truck';
          attachVietnamPlates(this.activeModelHolder, spec.plate, {
            height: (spec.plateY ?? (spec.id === 'mercedes' ? -0.18 : -0.15)) - modelSpec.groundOffsetY,
            groundY: modelSpec.groundOffsetY,
            frontHeight: truck ? 0.72 : (spec.plateFrontY ?? null),
            scale: spec.plateScale ?? 1,
            frontScale: spec.plateFrontScale,
            tailLamps: spec.tailLamps,
          });
        }

        // Driver on the left seat, hands on the wheel
        this.driver = seatDriver(
          this.activeModelHolder,
          createDriverBust(DRIVER_OFFSETS[driverClassFor(spec, built.dimensions)].recline),
          spec
        );

        this.bonnetCam = spec.procedural || spec.isScooter ? null : roofClearCam(this.activeModelHolder, this._cockpitEye(spec));
        this.chassisGroup.add(this.activeModelHolder);
        this.fallbackGroup.visible = false;
        this.modelReady = true;
      })
      .catch((err) => {
        if (myToken !== this.loadToken) return;
        console.warn('Car GLB load error:', spec.url, err);
        if (!this.activeModelHolder) {
          this.fallbackGroup.visible = true;
          if (this.plateMesh) this.plateMesh.visible = true;
        }
      });

    return spec;
  }

  /** First-person camera seat in chassis space (x forward, y up). */
  _cockpitEye(brand) {
    const isTruck = Boolean(brand.procedural);
    const isSuv = brand.id === 'mercedes' || brand.fallbackId === 'mercedes' || isTruck;
    const isScooter = Boolean(brand.isScooter);
    return {
      // Cab-over truck: the bonnet view sits on the nose, ahead of the cab, not inside the load bed
      x: isTruck ? brand.lengthMeters * 0.5 - 0.1 : isScooter ? 0.15 : 0.3,
      y: isTruck ? 1.45 : isSuv ? 1.35 : isScooter ? 1.02 : 0.92,
    };
  }

  _buildParticlesAndSkids() {
    const skidGeo = new THREE.PlaneGeometry(0.34, 1.15);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x050507,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    for (let i = 0; i < 180; i++) {
      const m = new THREE.Mesh(skidGeo, skidMat);
      m.visible = false;
      this.scene.add(m);
      this.skidPool.push(m);
    }

    const smokeGeo = new THREE.SphereGeometry(0.45, 7, 7);
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(
        smokeGeo,
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0 })
      );
      m.visible = false;
      this.scene.add(m);
      this.smokePool.push({ mesh: m, life: 0, maxLife: 0.65, vel: new THREE.Vector3() });
    }
  }

  cyclePaintColor() {
    this.paintIndex = (this.paintIndex + 1) % CAR_PAINTS.length;
    const chosen = CAR_PAINTS[this.paintIndex];
    const hex = chosen.hex !== null ? chosen.hex : this.currentBrand.defaultColor;
    this.fallbackMat.color.setHex(hex);
    // This car gets paint materials of its own before the first respray, so no other car that
    // happens to share one can change colour with it
    if (this.activeModelHolder && !this.activeModelHolder.userData.ownPaint) {
      const own = new Map(this.paintMaterials.map((m) => [m, m.clone()]));
      this.activeModelHolder.traverse((o) => {
        if (!o.isMesh) return;
        if (Array.isArray(o.material)) o.material = o.material.map((m) => own.get(m) ?? m);
        else if (own.has(o.material)) o.material = own.get(o.material);
      });
      this.paintMaterials = [...own.values()];
      this.activeModelHolder.userData.ownPaint = true;
    }
    for (const mat of this.paintMaterials) {
      mat.color.setHex(hex);
    }
    return chosen.name;
  }

  upgradeToPrototype() {
    this.isPrototype = true;
    this.health = 100;
    this.nitro = 100;
    this.selectCarBrand('ferrari');
  }

  cycleCamera() {
    this.cameraMode = (this.cameraMode + 1) % 3;
    return this.cameraMode;
  }

  repairAndClear() {
    this.health = 100;
    this.nitro = 100;
  }

  teleportTo(x, y, z, yaw = 0) {
    this.chassisBody.position.set(x, y, z);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    this.chassisBody.quaternion.set(q.x, q.y, q.z, q.w);
    this.chassisBody.force.set(0, 0, 0);
    this.chassisBody.torque.set(0, 0, 0);
    this.chassisBody.aabbNeedsUpdate = true;
    this.health = 100;
    // Wheel state belongs to the old place: contacts (the anti-roll bar would lever on them), spin,
    // suspension travel and any force or brake still applied
    for (const w of this.vehicle.wheelInfos) {
      w.isInContact = false;
      w.deltaRotation = 0;
      w.suspensionLength = w.suspensionRestLength;
      w.suspensionRelativeVelocity = 0;
      w.suspensionForce = 0;
      w.engineForce = 0;
      w.brake = 0;
      w.steering = 0;
      w.skidInfo = 1;
      w.sliding = false;
    }
    this.vehicle.currentVehicleSpeedKmHour = 0;
    this.speedKmh = 0;
    this.immuneUntil = this.gameTime + SPAWN_IMMUNITY_S;
    this.lastSkidPos = [null, null];
    this.airborneTime = 0;
    this.jumpType = null;
    this.slowMoScale = 1.0;

    const fwdX = Math.cos(yaw);
    const fwdZ = -Math.sin(yaw);
    this.camPos.set(x - fwdX * 7.2, y + 2.4, z - fwdZ * 7.2);
    this.camLook.set(x + fwdX * 4, y + 0.95, z + fwdZ * 4);
  }

  /** Headlights follow the time of day. The light stays in the scene at intensity 0, so shaders are not rebuilt. */
  setHeadlights(on) {
    this.headBeam.intensity = on ? HEADLIGHT_INTENSITY : 0;
    this.headPool.visible = on;
  }

  /**
   * Puts the car back on a road: the nearest free traffic waypoint, or, when that did not help
   * (a second rescue within 5 s), the nearest region spawn, which is a hand-checked safe place.
   * Returns 'waypoint' or 'anchor'.
   */
  respawnNearestRoad() {
    const p = this.chassisBody.position;
    const now = this.gameTime * 1000;
    this.rescueTimes = (this.rescueTimes ?? []).filter((t) => now - t < 5000);
    this.rescueTimes.push(now);
    const spot = this.rescueTimes.length < 2 && Number.isFinite(p.x + p.z) ? this.findRescuePoint?.(p) : null;
    if (spot) {
      this.teleportTo(spot.x, spot.y + 1.1 + 0.5, spot.z, spot.yaw);
      return 'waypoint';
    }
    let nearest = REGIONS[0].spawn;
    let best = Infinity;
    for (const r of REGIONS) {
      const d = Math.hypot(r.spawn.x - p.x, r.spawn.z - p.z);
      if (d < best) {
        best = d;
        nearest = r.spawn;
      }
    }
    this.teleportTo(nearest.x, nearest.y + 0.5, nearest.z, nearest.yaw);
    return 'anchor';
  }

  _applyAntiRollBar() {
    const antiRollStiffness = 2200;
    const wInfos = this.vehicle.wheelInfos;
    const upWorld = new CANNON.Vec3(0, 1, 0);
    this.chassisBody.quaternion.vmult(upWorld, upWorld);
    const relPos = new CANNON.Vec3();

    for (const [idxL, idxR] of [
      [0, 1],
      [2, 3],
    ]) {
      const wL = wInfos[idxL];
      const wR = wInfos[idxR];
      const travelL = wL.isInContact ? (wL.suspensionRestLength - wL.suspensionLength) / wL.suspensionRestLength : 0;
      const travelR = wR.isInContact ? (wR.suspensionRestLength - wR.suspensionLength) / wR.suspensionRestLength : 0;

      const force = (travelL - travelR) * antiRollStiffness;
      if (!Number.isFinite(force) || Math.abs(force) < 1) continue;

      if (wL.isInContact) {
        wL.raycastResult.hitPointWorld.vsub(this.chassisBody.position, relPos);
        this.chassisBody.applyForce(upWorld.scale(-force), relPos);
      }
      if (wR.isInContact) {
        wR.raycastResult.hitPointWorld.vsub(this.chassisBody.position, relPos);
        this.chassisBody.applyForce(upWorld.scale(force), relPos);
      }
    }
  }

  /** True for SPAWN_IMMUNITY_S after a teleport, reset or rescue: no damage, no offence. */
  get immune() {
    return this.gameTime < (this.immuneUntil ?? -Infinity);
  }

  /** What the speedometer shows: ground speed right now, 1 unit = 1 m. */
  get groundSpeedKmh() {
    const v = this.chassisBody.velocity;
    return Math.hypot(v.x, v.z) * 3.6;
  }

  update(dt, elapsed, input, surfaceType, isSongHanOpen, isDeoLe) {
    this.gameTime = elapsed;
    // 'collide' fires only when a contact begins: keep each cruiser's last-touch time fresh while it leans on the car
    for (const c of this.world.contacts) {
      const other = c.bi === this.chassisBody ? c.bj : c.bj === this.chassisBody ? c.bi : null;
      if (other?.isCsgt) other.playerTouchAt = elapsed * 1000;
    }
    const pos = this.chassisBody.position;
    const vel = this.chassisBody.velocity;

    if (
      !Number.isFinite(pos.x) ||
      !Number.isFinite(pos.y) ||
      !Number.isFinite(pos.z) ||
      pos.y < -1.25 ||
      (surfaceType === 'Water' && pos.y < 1.3)
    ) {
      const kind = this.respawnNearestRoad();
      if (this.onWaterRescue) this.onWaterRescue(kind);
      return;
    }

    const fwdWorld = new CANNON.Vec3(1, 0, 0);
    this.chassisBody.quaternion.vmult(fwdWorld, fwdWorld);
    const rightWorld = new CANNON.Vec3(0, 0, 1);
    this.chassisBody.quaternion.vmult(rightWorld, rightWorld);

    const forwardSpeedMs = vel.dot(fwdWorld);
    const lateralSpeedMs = vel.dot(rightWorld);
    this.speedKmh = Math.abs(forwardSpeedMs) * 3.6;

    const profile = SURFACE_PROFILES[surfaceType] || SURFACE_PROFILES.UrbanHighwayAsphalt;

    const speedFactor = Math.min(1, this.speedKmh / 165);
    const maxSteer = 0.56 - speedFactor * 0.3;
    this.steerAngle += (input.steer * maxSteer - this.steerAngle) * Math.min(1, dt * 11);
    this.vehicle.setSteeringValue(this.steerAngle, 0);
    steerDriver(this.driver, this.steerAngle);
    this.vehicle.setSteeringValue(this.steerAngle, 1);

    this.nitroActive = input.nitro && this.nitro > 2 && input.throttle >= 0;
    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - dt * 24);
    } else {
      const regen = this.drifting ? 20 : 8.5;
      this.nitro = Math.min(100, this.nitro + dt * regen);
    }

    const spec = this.currentBrand;
    const maxForwardKmh = this.nitroActive ? spec.nitroSpeed : spec.maxSpeed;

    let engineForce = 0;
    let brakeForce = profile.drag;

    if (input.throttle > 0) {
      if (forwardSpeedMs < -2.0) {
        brakeForce = 95;
      } else if (this.speedKmh < maxForwardKmh) {
        const torqueBoost = this.nitroActive ? spec.nitroTorque : spec.torque;
        engineForce = input.throttle * torqueBoost * (1 - 0.28 * (this.speedKmh / maxForwardKmh));
      }
    } else if (input.throttle < 0) {
      if (forwardSpeedMs > 2.0) {
        brakeForce = 120;
      } else if (this.speedKmh < 75) {
        engineForce = input.throttle * (spec.torque * 0.6);
      }
    }

    this.drifting = input.handbrake && this.speedKmh > 20;
    const rearGrip = this.drifting ? Math.min(1.12, profile.gripR * 0.42) : profile.gripR;
    this.vehicle.wheelInfos[0].frictionSlip = profile.gripF;
    this.vehicle.wheelInfos[1].frictionSlip = profile.gripF;
    this.vehicle.wheelInfos[2].frictionSlip = rearGrip;
    this.vehicle.wheelInfos[3].frictionSlip = rearGrip;

    if (this.drifting) {
      brakeForce = Math.max(brakeForce, 18);
      if (Math.abs(input.steer) > 0.1 && this.vehicle.numWheelsOnGround >= 2) {
        this.chassisBody.angularVelocity.y += input.steer * dt * 1.45;
      }
    }

    this.vehicle.applyEngineForce(engineForce * 0.32, 0);
    this.vehicle.applyEngineForce(engineForce * 0.32, 1);
    this.vehicle.applyEngineForce(engineForce * 0.68, 2);
    this.vehicle.applyEngineForce(engineForce * 0.68, 3);

    this.vehicle.setBrake(brakeForce * 0.6, 0);
    this.vehicle.setBrake(brakeForce * 0.6, 1);
    this.vehicle.setBrake(this.drifting ? 42 : brakeForce, 2);
    this.vehicle.setBrake(this.drifting ? 42 : brakeForce, 3);

    if (this.nitroActive && this.vehicle.numWheelsOnGround >= 2) {
      this.chassisBody.applyImpulse(fwdWorld.scale(11200 * dt), new CANNON.Vec3(0, 0, 0));
    }

    if (profile.bump > 0 && this.speedKmh > 14 && this.vehicle.numWheelsOnGround >= 2) {
      const rumble = Math.sin(elapsed * 38) * profile.bump * Math.min(1, this.speedKmh / 65) * 3800;
      this.chassisBody.applyForce(new CANNON.Vec3(0, rumble, 0), new CANNON.Vec3(1.1, 0, 0));
    }

    this._applyAntiRollBar();

    this.chassisGroup.position.copy(pos);
    this.chassisGroup.quaternion.copy(this.chassisBody.quaternion);

    if (this.currentBrand.isScooter && this.activeModelHolder) {
      const targetLean = -this.steerAngle * Math.min(1, this.speedKmh / 42) * 0.62;
      this.activeModelHolder.rotation.x +=
        (targetLean - this.activeModelHolder.rotation.x) * Math.min(1, dt * 11);
      if (this.scooterWheels) {
        const spin = (forwardSpeedMs * dt) / 0.24;
        this.scooterWheels[0].rotation.z -= spin;
        this.scooterWheels[1].rotation.z -= spin;
      }
    } else if (this.activeModelHolder) {
      this.activeModelHolder.rotation.x = 0;
    }

    if (this.playerPoliceStrobe) {
      const sub = (elapsed * 14) % 4;
      const redOn = sub < 0.65 || (sub > 0.95 && sub < 1.65);
      const blueOn = (sub > 2.0 && sub < 2.65) || (sub > 2.95 && sub < 3.65);
      if (this.playerPoliceStrobe.redLensMat) {
        this.playerPoliceStrobe.redLensMat.color.setHex(redOn ? 0xff1e1e : 0x520909);
      }
      if (this.playerPoliceStrobe.blueLensMat) {
        this.playerPoliceStrobe.blueLensMat.color.setHex(blueOn ? 0x38bdf8 : 0x0c2461);
      }
    }

    const isBraking = input.throttle < 0 || this.drifting;
    // Kept behind the bumper and dim unless braking, so it never burns a red spot onto the tailgate badge
    this.rearGlowLight.position.x = -this.currentBrand.lengthMeters * 0.5 - 0.7;
    this.rearGlowLight.intensity = isBraking ? 3.2 : 0.25;

    for (const flame of this.nitroFlames) {
      flame.visible = this.nitroActive;
      if (this.nitroActive) flame.scale.set(0.8 + Math.random() * 0.55, 1, 1);
    }
    this.nitroLight.intensity = this.nitroActive ? 14 : 0;

    const latAbs = Math.abs(lateralSpeedMs);
    this.driftIntensity =
      this.vehicle.numWheelsOnGround >= 2 && this.speedKmh > 22
        ? Math.min(1, Math.max(0, (latAbs - 3.0) / 10.5 + (this.drifting ? 0.35 : 0)))
        : 0;

    this._updateSkidAndSmoke(dt, fwdWorld, profile.smokeColor, surfaceType);
    this._updateStuntsAndTouge(dt, isSongHanOpen, isDeoLe);
  }

  _updateSkidAndSmoke(dt, fwdWorld, smokeColor, surfaceType) {
    const emitDust =
      (this.driftIntensity > 0.25 ||
        ((surfaceType === 'CoastalSand' || surfaceType === 'HighlandMudDirt') && this.speedKmh > 35)) &&
      this.vehicle.numWheelsOnGround >= 2;

    if (this.driftIntensity > 0.28 && this.vehicle.numWheelsOnGround >= 2) {
      for (let idx = 0; idx < 2; idx++) {
        const w = this.vehicle.wheelInfos[idx + 2];
        if (!w.isInContact) continue;
        const hit = w.raycastResult.hitPointWorld;
        const prev = this.lastSkidPos[idx];
        const curr = new THREE.Vector3(hit.x, hit.y + 0.04, hit.z);
        if (!prev || prev.distanceToSquared(curr) > 0.45) {
          const skid = this.skidPool[this.skidIndex];
          this.skidIndex = (this.skidIndex + 1) % this.skidPool.length;
          skid.position.copy(curr);
          skid.rotation.set(0, Math.atan2(-fwdWorld.z, fwdWorld.x) + Math.PI / 2, 0);
          skid.visible = true;
          this.lastSkidPos[idx] = curr;
        }
      }
    } else {
      this.lastSkidPos = [null, null];
    }

    if (emitDust) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.045;
        for (const wIdx of [2, 3]) {
          const w = this.vehicle.wheelInfos[wIdx];
          if (!w.isInContact) continue;
          const sp = this.smokePool[this.smokeIndex];
          this.smokeIndex = (this.smokeIndex + 1) % this.smokePool.length;
          sp.life = sp.maxLife;
          sp.mesh.visible = true;
          sp.mesh.material.color.setHex(smokeColor);
          sp.mesh.position.set(
            w.raycastResult.hitPointWorld.x,
            w.raycastResult.hitPointWorld.y + 0.25,
            w.raycastResult.hitPointWorld.z
          );
          sp.vel.set((Math.random() - 0.5) * 2.5, 1.5 + Math.random() * 1.4, (Math.random() - 0.5) * 2.5);
        }
      }
    }

    for (const sp of this.smokePool) {
      if (sp.life > 0) {
        sp.life -= dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        const norm = Math.max(0, sp.life / sp.maxLife);
        sp.mesh.scale.setScalar(0.6 + (1 - norm) * 1.9);
        sp.mesh.material.opacity = norm * 0.44;
        if (sp.life <= 0) sp.mesh.visible = false;
      }
    }
  }

  _updateStuntsAndTouge(dt, isSongHanOpen, isDeoLe) {
    const pos = this.chassisBody.position;
    const grounded = this.vehicle.numWheelsOnGround > 0;

    if (!grounded) {
      if (this.airborneTime === 0) {
        this.jumpStartPos.set(pos.x, pos.y, pos.z);
      }
      this.airborneTime += dt;
      if (isSongHanOpen && Math.hypot(pos.x + 35, pos.z + 1227) < 42) {
        this.jumpType = 'songhan';
        this.slowMoScale = 0.45;
      }
    } else {
      if (this.jumpType && this.airborneTime > 0.4) {
        const dist = Math.round(Math.hypot(pos.x - this.jumpStartPos.x, pos.z - this.jumpStartPos.z));
        if (dist > 20 && this.onStuntJump) {
          this.onStuntJump(this.jumpType, dist);
        }
      }
      this.airborneTime = 0;
      this.jumpType = null;
      this.slowMoScale = 1.0;
    }

    if (isDeoLe && this.driftIntensity > 0.38 && this.speedKmh > 35) {
      this.tougeScore += dt * this.speedKmh * 1.4;
      this.tougeCombo = Math.min(5, 1 + Math.floor(this.tougeScore / 180));
      this.tougeIdleTimer = 1.6;
    } else if (this.tougeScore > 0) {
      this.tougeIdleTimer -= dt;
      if (this.tougeIdleTimer <= 0) {
        const reward = Math.round((this.tougeScore * this.tougeCombo) / 10) * 10;
        if (reward >= 50 && this.onTougeScore) {
          this.onTougeScore(reward, this.tougeCombo);
        }
        this.tougeScore = 0;
        this.tougeCombo = 1;
      }
    }
  }

  updateCamera(camera, dt) {
    const pos = this.chassisBody.position;
    const fwd = new CANNON.Vec3(1, 0, 0);
    this.chassisBody.quaternion.vmult(fwd, fwd);
    const fwdV = new THREE.Vector3(fwd.x, fwd.y, fwd.z).normalize();

    const brand = this.currentBrand;
    const isTruck = Boolean(brand.procedural);
    const isSuv = brand.id === 'mercedes' || brand.fallbackId === 'mercedes' || isTruck;
    const isScooter = Boolean(this.currentBrand.isScooter);
    let desiredPos;
    let desiredLook;
    const targetFov = 55 + Math.min(11, (this.speedKmh / 240) * 9) + (this.nitroActive ? 5 : 0);

    if (this.cameraMode === 2) {
      const eye = this._cockpitEye(brand);
      // Raised when the loaded body is taller than its class default
      const seat = this.bonnetCam ?? eye;
      desiredPos = new THREE.Vector3(pos.x, pos.y, pos.z).addScaledVector(fwdV, seat.x).add(new THREE.Vector3(0, seat.y, 0));
      desiredLook = new THREE.Vector3(pos.x, pos.y, pos.z)
        .addScaledVector(fwdV, 24)
        .add(new THREE.Vector3(0, isSuv ? 1.15 : isScooter ? 0.9 : 0.78, 0));
      this.camPos.lerp(desiredPos, Math.min(1, dt * 24));
      this.camLook.lerp(desiredLook, Math.min(1, dt * 24));
    } else {
      let dist = this.cameraMode === 1 ? (isScooter ? 6.8 : 8.8) : isSuv ? 5.8 : isScooter ? 4.0 : 5.2;
      let height = this.cameraMode === 1 ? (isScooter ? 2.45 : 3.2) : isSuv ? 2.15 : isScooter ? 1.56 : 1.82;
      if (isTruck) {
        dist += 3.2;
        height += 1.6;
      }
      const vel = this.chassisBody.velocity;
      const speedHoriz = Math.hypot(vel.x, vel.z);
      const followDir = fwdV.clone();
      if (speedHoriz > 6) {
        const velDir = new THREE.Vector3(vel.x / speedHoriz, 0, vel.z / speedHoriz);
        followDir.lerp(velDir, 0.28).normalize();
      }
      // A house, trunk or pole between car and camera: pull the camera in front of it
      if (this.cameraBlocked) {
        // Three rays: the centre line plus one each side, so a corner, trunk or pole that the
        // centre ray slips past (narrow alleys, the low scooter camera) still stops the camera
        const side = isScooter ? 0.45 : 0.7;
        const sx = -followDir.z * side;
        const sz = followDir.x * side;
        const minDist = isScooter ? 1.4 : 1.8;
        for (let d = minDist; d <= dist; d += 0.45) {
          const cx = pos.x - followDir.x * d;
          const cz = pos.z - followDir.z * d;
          // side rays fan out from the car's centre line to the full offset at the camera
          const k = d / dist;
          if (
            this.cameraBlocked(cx, cz) ||
            this.cameraBlocked(cx + sx * k, cz + sz * k) ||
            this.cameraBlocked(cx - sx * k, cz - sz * k)
          ) {
            const pulled = Math.max(minDist, d - 0.6);
            height += (dist - pulled) * 0.22;
            dist = pulled;
            break;
          }
        }
      }
      desiredPos = new THREE.Vector3(pos.x, pos.y, pos.z)
        .addScaledVector(followDir, -dist)
        .add(new THREE.Vector3(0, height, 0));
      desiredPos.y = Math.max(pos.y + 1.15, desiredPos.y);
      desiredLook = new THREE.Vector3(pos.x, pos.y + (isSuv ? 0.92 : 0.68), pos.z).addScaledVector(fwdV, 3.5);

      this.camPos.lerp(desiredPos, Math.min(1, dt * 15.0));
      // The eased camera may still be behind the wall it was pulled in front of
      if (this.cameraBlocked?.(this.camPos.x, this.camPos.z)) this.camPos.copy(desiredPos);
      // Clamp max spring stretch so high-speed Nitro never shrinks the car on screen
      const carVec = new THREE.Vector3(pos.x, pos.y + height * 0.6, pos.z);
      const offsetFromCar = this.camPos.clone().sub(carVec);
      const maxCamDist = Math.hypot(dist, height * 0.4) + 1.1;
      if (offsetFromCar.length() > maxCamDist) {
        offsetFromCar.setLength(maxCamDist);
        this.camPos.copy(carVec).add(offsetFromCar);
      }
      this.camLook.lerp(desiredLook, Math.min(1, dt * 16.0));
    }

    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6.5);
    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
  }
}
