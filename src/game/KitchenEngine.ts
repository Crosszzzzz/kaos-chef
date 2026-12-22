import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BossHazardState,
  GamePhase,
  ItemState,
  RoomSnapshot,
  StationState,
} from '../shared/types';
import { TILE_SIZE } from '../shared/levels';
import {
  computeGhostFactor,
  findNearestInteractStation,
  getPlatformAt,
  GHOST_MIN_OPACITY,
  MOVE_SPEED,
  PLAYER_RADIUS,
  RESPAWN_DURATION,
  resolveStationCollisions,
} from '../shared/gameRules';
import { createProceduralTextures, TextureBundle } from './textures';
import {
  BossRig,
  ChefRig,
  createChefRig,
  createItemMesh,
  createSpaghettiBoss,
  createStationMesh,
  StationMeshBundle,
} from './models';
import { gameAudio } from './audio';

const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

function serializeItem(item: ItemState | null): string {
  if (!item) return 'empty';
  return `${item.kind}:${item.ingredient || ''}:${(item.contents || []).join(',')}:${item.burnt ? 1 : 0}:${(item.cookProgress || 0) >= 0.95 ? 1 : 0}`;
}

/**
 * Applies the ghost pass-through look to a chef rig: 0 = solid, 1 = fully translucent.
 * Ghosted chefs skip depth writes so overlapping bodies read cleanly as see-through.
 */
function applyChefGhost(rig: ChefRig, ghost: number) {
  const opacityFactor = 1 - ghost * (1 - GHOST_MIN_OPACITY);
  const depthWrite = ghost < 0.05;
  for (const gm of rig.ghostMats) {
    const mat = gm.mat as THREE.MeshStandardMaterial;
    const targetOpacity = gm.baseOpacity * opacityFactor;
    if (Math.abs(mat.opacity - targetOpacity) > 0.002) {
      mat.opacity = targetOpacity;
    }
    if (mat.depthWrite !== depthWrite) {
      mat.depthWrite = depthWrite;
    }
  }
  // Held items phase out mid-crossing so overlapping props don't clutter the view.
  const showItem = ghost < 0.7;
  if (rig.itemAnchor.visible !== showItem) {
    rig.itemAnchor.visible = showItem;
  }
}

export interface LocalInputState {
  mx: number;
  mz: number;
  seq: number;
}

export interface KitchenEngineOptions {
  container: HTMLElement;
  localPlayerIdRef: React.MutableRefObject<string | null>;
  isAdminRef: React.MutableRefObject<boolean>;
  followPlayerIdRef: React.MutableRefObject<string | null>;
  localInputRef: React.MutableRefObject<LocalInputState>;
  onCalloutsChange?: (callouts: Array<{ id: string; text: string; color: string; sx: number; sy: number }>) => void;
}

export class KitchenEngine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureBundle;
  private isSoftwareGl: boolean;
  private container: HTMLElement;
  private frameId = 0;
  private disposed = false;
  private lastTickMs = performance.now();
  private elapsed = 0;
  private resizeObserver: ResizeObserver;

  private worldGroup = new THREE.Group();
  private stationsGroup = new THREE.Group();
  private platformsGroup = new THREE.Group();
  private chefsGroup = new THREE.Group();
  private hazardsGroup = new THREE.Group();
  private bgGroup = new THREE.Group();

  private stationMeshes = new Map<string, StationMeshBundle>();
  private platformMeshes = new Map<string, THREE.Group>();
  private platformInterp = new Map<string, { x: number; z: number }>();
  private chefRigs = new Map<string, ChefRig>();
  private chefInterp = new Map<
    string,
    {
      x: number;
      z: number;
      angle: number;
      walkPhase: number;
      errX: number;
      errZ: number;
      wasRespawning: boolean;
      wasStunned: boolean;
      ghost: number;
      lastSeqRecorded: number;
      lastLevelKey: string;
      history: Array<{ seq: number; x: number; z: number }>;
    }
  >();
  private hazardMeshes = new Map<string, { ring: THREE.Mesh; core: THREE.Mesh }>();

  private boss: BossRig;
  private curseTether: THREE.Line;
  private curseTetherPositions = new Float32Array(12 * 3);
  private lavaMesh: THREE.Mesh | null = null;
  private interactHighlight: THREE.Mesh;

  // Instanced rising ember particles (zero GC)
  private embersMesh: THREE.InstancedMesh;
  private emberData: Array<{ x: number; y: number; z: number; speed: number; phase: number; s: number }> = [];

  // Particle burst pool
  private burstMesh: THREE.InstancedMesh;
  private burstPool: Array<{ active: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number }> = [];
  private burstCursor = 0;

  private latestSnapshot: RoomSnapshot | null = null;
  private currentLevelKey = '';
  private seenSoundIds = new Set<string>();
  private trauma = 0;
  private camPosTarget = new THREE.Vector3(0, 13.5, 13.5);
  private camLookTarget = new THREE.Vector3(0, 0.2, -0.5);
  private camLookCurrent = new THREE.Vector3(0, 0.2, -0.5);
  private lastCalloutEmit = 0;
  private lastPhase: GamePhase = 'title';

  private opts: KitchenEngineOptions;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private magmaLight: THREE.PointLight;

  constructor(opts: KitchenEngineOptions) {
    this.opts = opts;
    this.container = opts.container;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2a120a');
    this.scene.fog = new THREE.FogExp2('#2e1309', 0.022);

    this.camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.2, 120);
    this.camera.position.set(0, 13.5, 13.8);
    this.camera.lookAt(0, 0.2, -0.5);

    // Studio environment map for crisp metallic reflections (faucets, pots, brass handles)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm/cool Overcooked lighting rig with rich fiery contrast
    this.hemiLight = new THREE.HemisphereLight('#ffd199', '#30140c', 0.58);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#ffc987', 2.25);
    this.keyLight.position.set(10, 18, 12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 48;
    const d = 14;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight('#ff5e1f', 1.15);
    rimLight.position.set(-10, 8, -14);
    this.scene.add(rimLight);

    this.magmaLight = new THREE.PointLight('#ff5a1f', 34, 38, 1.5);
    this.magmaLight.position.set(0, -0.8, -5.5);
    this.scene.add(this.magmaLight);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    this.scene.add(this.bgGroup);
    this.scene.add(this.worldGroup);
    this.worldGroup.add(this.stationsGroup, this.platformsGroup, this.chefsGroup, this.hazardsGroup);

    // Build Giant Spaghetti/Meatball Boss looming behind the kitchen
    this.boss = createSpaghettiBoss(this.textures);
    this.boss.root.position.set(2.2, 2.75, -9.8);
    this.boss.root.rotation.y = -0.18;
    this.scene.add(this.boss.root);

    // Glowing electric tether line between No-Touch cursed players
    const tetherGeo = new THREE.BufferGeometry();
    tetherGeo.setAttribute('position', new THREE.BufferAttribute(this.curseTetherPositions, 3));
    const tetherMat = new THREE.LineBasicMaterial({ color: '#ff2e63', linewidth: 2, transparent: true, opacity: 0.95 });
    this.curseTether = new THREE.Line(tetherGeo, tetherMat);
    this.curseTether.visible = false;
    this.curseTether.frustumCulled = false;
    this.scene.add(this.curseTether);

    // Bright gold highlight frame showing which station E/Space will interact with
    const hiGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(TILE_SIZE * 1.04, 1.18, TILE_SIZE * 1.04));
    this.interactHighlight = new THREE.LineSegments(
      hiGeo,
      new THREE.LineBasicMaterial({ color: '#fde047', linewidth: 2 })
    ) as unknown as THREE.Mesh;
    this.interactHighlight.visible = false;
    this.scene.add(this.interactHighlight);

    // Rising rooftop embers InstancedMesh
    const emberCount = 55;
    this.embersMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: '#ffaa33' }),
      emberCount
    );
    this.embersMesh.frustumCulled = false;
    for (let i = 0; i < emberCount; i++) {
      this.emberData.push({
        x: (Math.random() - 0.5) * 34,
        y: -3 + Math.random() * 14,
        z: -15 + Math.random() * 24,
        speed: 0.8 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        s: 0.5 + Math.random() * 1.1,
      });
    }
    this.scene.add(this.embersMesh);

    // Burst particle pool (chop crumbs, serve confetti, stun sparks, fire puffs)
    const burstCount = 90;
    this.burstMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: '#ffe599' }),
      burstCount
    );
    this.burstMesh.frustumCulled = false;
    for (let i = 0; i < burstCount; i++) {
      this.burstPool.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1 });
      _mat4.makeTranslation(0, -50, 0);
      this.burstMesh.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.burstMesh);

    // Build initial rooftop backdrop
    this.buildBackdrop('rooftop');

    // WebGL context safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.tick();
  }

  private handleResize() {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private buildBackdrop(theme: 'rooftop' | 'magma' | 'inferno') {
    while (this.bgGroup.children.length > 0) {
      this.bgGroup.remove(this.bgGroup.children[0]);
    }

    // Atmosphere tint per level
    if (theme === 'rooftop') {
      this.scene.background = new THREE.Color('#2c130b');
      this.scene.fog = new THREE.FogExp2('#36170c', 0.02);
      this.keyLight.color.set('#ffd299');
      this.magmaLight.color.set('#ff6b2b');
      this.magmaLight.intensity = 24;
    } else if (theme === 'magma') {
      this.scene.background = new THREE.Color('#300f06');
      this.scene.fog = new THREE.FogExp2('#3b1207', 0.022);
      this.keyLight.color.set('#ffbc75');
      this.magmaLight.color.set('#ff4510');
      this.magmaLight.intensity = 38;
    } else {
      this.scene.background = new THREE.Color('#240905');
      this.scene.fog = new THREE.FogExp2('#2e0c06', 0.024);
      this.keyLight.color.set('#ff9e66');
      this.magmaLight.color.set('#ff2a00');
      this.magmaLight.intensity = 46;
    }

    // Lava / glowing abyss floor below the kitchen islands
    const abyssGeo = new THREE.PlaneGeometry(110, 90);
    const abyssMat =
      theme === 'rooftop'
        ? new THREE.MeshBasicMaterial({ color: '#42190c' })
        : new THREE.MeshBasicMaterial({ map: this.textures.lavaFlow, color: 0xffffff });
    this.lavaMesh = new THREE.Mesh(abyssGeo, abyssMat);
    this.lavaMesh.rotation.x = -Math.PI / 2;
    this.lavaMesh.position.y = -3.8;
    this.bgGroup.add(this.lavaMesh);

    // Neighboring terracotta rooftops matching screenshot depth
    const roofMat = new THREE.MeshStandardMaterial({
      map: this.textures.terracottaRoof,
      color: 0xffffff,
      roughness: 0.85,
    });
    const wallMat = new THREE.MeshStandardMaterial({ color: '#4a2315', roughness: 0.9 });
    const glowWinMat = new THREE.MeshBasicMaterial({ color: '#ff8a2b' });

    const buildings = [
      { x: -16, z: -13, w: 9, h: 12, d: 8 },
      { x: -6, z: -17, w: 8, h: 11, d: 7 },
      { x: 14, z: -12, w: 10, h: 13, d: 9 },
      { x: -18, z: 2, w: 8, h: 9, d: 10 },
      { x: 18, z: 3, w: 9, h: 10, d: 10 },
      { x: 6, z: -19, w: 7, h: 10, d: 6 },
    ];
    for (const b of buildings) {
      const grp = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
      box.position.y = -3.8 + b.h / 2 - 4.2;
      grp.add(box);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 0.5, b.d + 0.5), roofMat);
      roof.position.y = -3.8 + b.h - 4.0;
      grp.add(roof);
      // Warm lit furnace window
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), glowWinMat);
      win.position.set(0, -3.8 + b.h - 6.0, b.d / 2 + 0.05);
      grp.add(win);
      // Chimney pot
      const chim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.6, 10), roofMat);
      chim.position.set(b.w * 0.25, -3.8 + b.h - 3.1, 0);
      grp.add(chim);
      grp.position.set(b.x, 0, b.z);
      this.bgGroup.add(grp);
    }

    // Thick hanging bridge rope cable framing the far foreground left without blocking ingredient crates
    const ropeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-16.5, 11.5, 5.5),
      new THREE.Vector3(-12.6, 5.6, 3.8),
      new THREE.Vector3(-11.1, 0.2, 2.5),
    ]);
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(ropeCurve, 18, 0.19, 8, false),
      new THREE.MeshStandardMaterial({ color: '#c48f58', roughness: 0.9 })
    );
    this.bgGroup.add(rope);
  }

  private buildLevel(snap: RoomSnapshot) {
    while (this.stationsGroup.children.length > 0) this.stationsGroup.remove(this.stationsGroup.children[0]);
    while (this.platformsGroup.children.length > 0) this.platformsGroup.remove(this.platformsGroup.children[0]);
    this.stationMeshes.clear();
    this.platformMeshes.clear();
    this.platformInterp.clear();

    this.buildBackdrop(snap.levelTheme);

    const floorTileMat = new THREE.MeshStandardMaterial({
      map: this.textures.kitchenTile,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
    });
    const slabEdgeMat = new THREE.MeshStandardMaterial({ color: '#5c341a', roughness: 0.85 });

    const floorGeo = new THREE.BoxGeometry(TILE_SIZE, 0.3, TILE_SIZE);
    const slabGeo = new THREE.BoxGeometry(TILE_SIZE, 1.4, TILE_SIZE);

    for (const s of snap.stations) {
      const x = (s.gx - (snap.cols - 1) / 2) * TILE_SIZE;
      const z = (s.gz - (snap.rows - 1) / 2) * TILE_SIZE;

      if (s.type === 'gap') continue;

      // Sub-deck stone/wood foundation skirt so island feels thick & grounded
      const skirt = new THREE.Mesh(slabGeo, slabEdgeMat);
      skirt.position.set(x, -0.82, z);
      this.stationsGroup.add(skirt);

      // Walkable kitchen tile floor
      const floorTile = new THREE.Mesh(floorGeo, floorTileMat);
      floorTile.position.set(x, -0.15, z);
      floorTile.receiveShadow = true;
      this.stationsGroup.add(floorTile);

      if (s.type !== 'floor') {
        const bundle = createStationMesh(s.type, this.textures);
        bundle.root.position.set(x, 0, z);
        this.stationsGroup.add(bundle.root);
        this.stationMeshes.set(s.id, bundle);
      }
    }

    // Moving wooden bridges with raised amber edge rails & plank slats for instant visual clarity
    const bridgeDeckMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodCounter,
      color: '#eab070',
      roughness: 0.62,
    });
    const bridgeTrimMat = new THREE.MeshStandardMaterial({
      color: '#c97a28',
      roughness: 0.55,
    });
    const bridgeRailMat = new THREE.MeshStandardMaterial({
      color: '#f7b924',
      emissive: '#92400e',
      emissiveIntensity: 0.25,
      roughness: 0.45,
    });
    for (const p of snap.platforms) {
      const grp = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(p.width, 0.36, p.depth), bridgeDeckMat);
      deck.position.y = -0.18;
      deck.receiveShadow = true;
      deck.castShadow = true;
      grp.add(deck);

      // Side curb beams running along the bridge travel direction
      const railGeo = new THREE.BoxGeometry(p.width, 0.14, 0.16);
      const railN = new THREE.Mesh(railGeo, bridgeRailMat);
      railN.position.set(0, 0.06, -p.depth / 2 + 0.08);
      const railS = railN.clone();
      railS.position.z = p.depth / 2 - 0.08;
      grp.add(railN, railS);

      // Decorative wood cross-planks for motion feedback
      const plankCount = 4;
      const plankGeo = new THREE.BoxGeometry(0.14, 0.04, p.depth - 0.22);
      for (let i = 0; i < plankCount; i++) {
        const u = (i + 0.5) / plankCount - 0.5;
        const plank = new THREE.Mesh(plankGeo, bridgeTrimMat);
        plank.position.set(u * (p.width - 0.45), 0.01, 0);
        grp.add(plank);
      }

      grp.position.set(p.x, 0, p.z);
      this.platformsGroup.add(grp);
      this.platformMeshes.set(p.id, grp);
      this.platformInterp.set(p.id, { x: p.x, z: p.z });
    }

    this.currentLevelKey = `${snap.levelIndex}:${snap.cols}x${snap.rows}:${snap.levelTheme}`;
  }

  private spawnBurst(x: number, y: number, z: number, count: number, colorHex: string, speed = 3.8) {
    const col = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      const p = this.burstPool[this.burstCursor];
      this.burstCursor = (this.burstCursor + 1) % this.burstPool.length;
      const a = Math.random() * Math.PI * 2;
      const r = speed * (0.4 + Math.random() * 0.7);
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(a) * r;
      p.vy = 2.0 + Math.random() * 3.8;
      p.vz = Math.sin(a) * r;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.45;
      this.burstMesh.setColorAt(this.burstCursor, col);
    }
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
  }

  public updateSnapshot(snap: RoomSnapshot) {
    this.latestSnapshot = snap;
    // Background ambient music: louder while playing, softer on pause/menus,
    // with a gentle "pressure" layer that swells as the level timer runs down.
    gameAudio.setPhase(snap.phase);
    gameAudio.setPressure(
      snap.phase === 'playing' && snap.duration > 0
        ? Math.max(0, Math.min(1, 1 - snap.timeLeft / Math.max(1, snap.duration * 0.45)))
        : 0
    );
    const key = `${snap.levelIndex}:${snap.cols}x${snap.rows}:${snap.levelTheme}`;
    if (key !== this.currentLevelKey) {
      this.buildLevel(snap);
    }

    // Handle one-shot audio & visual burst events
    if (snap.phase === 'playing' || snap.phase === 'title' || snap.phase === 'peer_eval') {
      for (const ev of snap.events) {
        if (this.seenSoundIds.has(ev.id)) continue;
        this.seenSoundIds.add(ev.id);
        if (this.seenSoundIds.size > 160) {
          const first = this.seenSoundIds.values().next().value;
          if (first) this.seenSoundIds.delete(first);
        }
        // level_clear fires on the very snapshot that switches phase to peer_eval.
        if (snap.phase === 'playing' || ev.kind === 'level_clear') {
          gameAudio.play(ev.kind);
        }
        const ex = ev.x ?? 0;
        const ez = ev.z ?? 0;
        if (ev.kind === 'serve') {
          this.spawnBurst(ex, 1.5, ez, 16, '#ffd54f', 4.5);
          this.trauma = Math.min(1, this.trauma + 0.18);
        } else if (ev.kind === 'stun') {
          this.spawnBurst(ex, 1.6, ez, 18, '#ff2e63', 5.2);
          this.trauma = Math.min(1, this.trauma + 0.42);
        } else if (ev.kind === 'chop') {
          this.spawnBurst(ex, 1.2, ez, 5, '#8ce99a', 2.4);
        } else if (ev.kind === 'boss_slam') {
          this.spawnBurst(ex, 0.5, ez, 22, '#ff6d1f', 6.0);
          this.trauma = Math.min(1, this.trauma + 0.55);
        } else if (ev.kind === 'burn') {
          this.spawnBurst(ex, 1.7, ez, 12, '#3a3230', 3.0);
        } else if (ev.kind === 'wash') {
          this.spawnBurst(ex, 1.35, ez, 7, '#a5f3fc', 2.8);
        } else if (ev.kind === 'fall') {
          this.spawnBurst(ex, 0.25, ez, 24, '#ff6d1f', 5.0);
          this.trauma = Math.min(1, this.trauma + 0.35);
        }
      }
    }

    this.lastPhase = snap.phase;
    this.syncStations(snap.stations);
    this.syncChefs(snap);
    this.syncHazards(snap.bossHazards);
  }

  private syncStations(stations: StationState[]) {
    for (const s of stations) {
      const bundle = this.stationMeshes.get(s.id);
      if (!bundle) continue;

      // Update resting item mesh only when item state changes
      const key = serializeItem(s.item);
      if (key !== bundle.lastItemKey) {
        bundle.lastItemKey = key;
        while (bundle.itemAnchor.children.length > 0) {
          bundle.itemAnchor.remove(bundle.itemAnchor.children[0]);
        }
        if (s.item) {
          bundle.itemAnchor.add(createItemMesh(s.item));
        }
      }

      // Plate stacks on rack or sink
      const extraCount = s.type === 'sink' ? s.dirtyPlates : s.type === 'plate_rack' ? s.cleanPlates : 0;
      if (extraCount !== bundle.lastExtraCount) {
        bundle.lastExtraCount = extraCount;
        while (bundle.extraGroup.children.length > 0) {
          bundle.extraGroup.remove(bundle.extraGroup.children[0]);
        }
        for (let i = 0; i < Math.min(4, extraCount); i++) {
          const pMesh = createItemMesh({ kind: s.type === 'sink' ? 'dirty_plate' : 'plate' });
          pMesh.position.y = i * 0.085;
          bundle.extraGroup.add(pMesh);
        }
      }

      // Progress bar (chopping, washing, cooking, burning)
      let pct = 0;
      let color = '#4ade80';
      if (s.chopProgress > 0 && s.chopProgress < 1) {
        pct = s.chopProgress;
        color = '#4ade80';
      } else if (s.washProgress > 0 && s.washProgress < 1) {
        pct = s.washProgress;
        color = '#38bdf8';
      } else if (s.type === 'stove' && s.item?.kind === 'pot' && (s.item.cookProgress || 0) > 0) {
        const cp = s.item.cookProgress || 0;
        pct = Math.min(1, cp >= 1 ? cp - 1 : cp);
        color = cp >= 1 ? '#ef4444' : '#fbbf24';
      }

      const showBar = pct > 0.02;
      bundle.progressGroup.visible = showBar;
      if (showBar) {
        bundle.progressBarFill.scale.x = Math.max(0.05, pct);
        bundle.progressBarFill.position.x = -0.49 * (1 - pct);
        (bundle.progressBarFill.material as THREE.MeshBasicMaterial).color.set(color);
        bundle.progressGroup.quaternion.copy(this.camera.quaternion);
      }

      bundle.fireGroup.visible = s.fireActive;
    }
  }

  private syncChefs(snap: RoomSnapshot) {
    const activeIds = new Set<string>();
    const localPid = this.opts.localPlayerIdRef.current;

    for (const p of snap.players) {
      activeIds.add(p.id);
      let rig = this.chefRigs.get(p.id);
      let interp = this.chefInterp.get(p.id);
      if (!rig || !interp) {
        rig = createChefRig(p.name, p.color, p.hatColor);
        this.chefsGroup.add(rig.root);
        this.chefRigs.set(p.id, rig);
        interp = {
          x: p.x,
          z: p.z,
          angle: p.angle,
          walkPhase: 0,
          errX: 0,
          errZ: 0,
          wasRespawning: p.respawnTimer > 0,
          wasStunned: p.stunTimer > 0,
          ghost: 0,
          lastSeqRecorded: -1,
          lastLevelKey: this.currentLevelKey,
          history: [],
        };
        this.chefInterp.set(p.id, interp);
      }

      // Reset prediction cleanly on level change or respawn transition
      const isRespawning = p.respawnTimer > 0;
      const isStunned = p.stunTimer > 0;
      if (interp.lastLevelKey !== this.currentLevelKey) {
        interp.x = p.x;
        interp.z = p.z;
        interp.errX = 0;
        interp.errZ = 0;
        interp.history = [];
        interp.lastLevelKey = this.currentLevelKey;
      }

      const isLocal =
        snap.phase === 'playing' &&
        !this.opts.isAdminRef.current &&
        localPid !== null &&
        p.id === localPid;

      if (isLocal) {
        if (isRespawning || (interp.wasRespawning && !isRespawning) || (!interp.wasStunned && isStunned)) {
          interp.x = p.x;
          interp.z = p.z;
          interp.errX = 0;
          interp.errZ = 0;
          interp.history = [];
        } else if (typeof p.lastInputSeq === 'number' && p.lastInputSeq > 0) {
          // True seq-matched reconciliation: compare server's position at acked seq to WHERE WE WERE at that seq!
          const matchIdx = interp.history.findIndex((h) => h.seq === p.lastInputSeq);
          if (matchIdx !== -1) {
            const hist = interp.history[matchIdx];
            const ex = p.x - hist.x;
            const ez = p.z - hist.z;
            const errDist = Math.hypot(ex, ez);
            // Ignore tiny floating-point/tick-quantization differences while walking freely
            if (errDist > 0.55) {
              interp.x += ex;
              interp.z += ez;
              // Absorb the correction smoothly into visual error offset so there is ZERO snap/shake
              interp.errX = Math.max(-1.6, Math.min(1.6, interp.errX - ex));
              interp.errZ = Math.max(-1.6, Math.min(1.6, interp.errZ - ez));
              // Shift history too so future comparisons don't double-correct the same offset
              for (let k = matchIdx + 1; k < interp.history.length; k++) {
                interp.history[k].x += ex;
                interp.history[k].z += ez;
              }
            }
            interp.history.splice(0, matchIdx + 1);
          }
        }
      }
      interp.wasRespawning = isRespawning;
      interp.wasStunned = isStunned;

      const key = serializeItem(p.heldItem);
      if (key !== rig.lastItemKey) {
        rig.lastItemKey = key;
        while (rig.itemAnchor.children.length > 0) {
          rig.itemAnchor.remove(rig.itemAnchor.children[0]);
        }
        if (p.heldItem) {
          rig.itemAnchor.add(createItemMesh(p.heldItem));
        }
      }

      const isCursed =
        snap.curse.active &&
        (snap.curse.playerAId === p.id || snap.curse.playerBId === p.id);
      rig.curseRing.visible = isCursed && !isRespawning;
      rig.speakRing.visible = p.speaking && !p.micMuted && !isRespawning;
      rig.stunHalo.visible = p.stunTimer > 0 && !isRespawning;
      rig.pingSprite.visible = p.pingTimer > 0 && !isRespawning;
    }

    for (const [id, rig] of this.chefRigs.entries()) {
      if (!activeIds.has(id)) {
        this.chefsGroup.remove(rig.root);
        this.chefRigs.delete(id);
        this.chefInterp.delete(id);
      }
    }
  }

  private syncHazards(hazards: BossHazardState[]) {
    const active = new Set<string>();
    for (const h of hazards) {
      active.add(h.id);
      let bundle = this.hazardMeshes.get(h.id);
      if (!bundle) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(h.radius * 0.78, h.radius, 28),
          new THREE.MeshBasicMaterial({
            color: '#ff3b30',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(h.x, 0.05, h.z);
        const core = new THREE.Mesh(
          new THREE.CircleGeometry(h.radius * 0.78, 24),
          new THREE.MeshBasicMaterial({
            color: '#ff8a1e',
            transparent: true,
            opacity: 0.35,
            depthWrite: false,
          })
        );
        core.rotation.x = -Math.PI / 2;
        core.position.set(h.x, 0.045, h.z);
        this.hazardsGroup.add(ring, core);
        bundle = { ring, core };
        this.hazardMeshes.set(h.id, bundle);
      }

      if (h.impacted) {
        (bundle.core.material as THREE.MeshBasicMaterial).color.set('#ffe04a');
        (bundle.core.material as THREE.MeshBasicMaterial).opacity = Math.max(0, h.impactFade * 0.85);
        (bundle.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, h.impactFade);
      } else {
        const prog = 1 - Math.max(0, h.timer / Math.max(0.01, h.duration));
        bundle.core.scale.setScalar(0.2 + prog * 0.8);
        (bundle.core.material as THREE.MeshBasicMaterial).opacity = 0.25 + prog * 0.45;
      }
    }

    for (const [id, b] of this.hazardMeshes.entries()) {
      if (!active.has(id)) {
        this.hazardsGroup.remove(b.ring, b.core);
        this.hazardMeshes.delete(id);
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastTickMs) / 1000;
    this.lastTickMs = nowMs;
    const dt = Math.min(Math.max(0.001, rawDt), 0.05);
    this.elapsed += dt;

    this.animateWorld(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    // Throttled 2D projected callouts over chefs/stations
    if (this.opts.onCalloutsChange && this.elapsed - this.lastCalloutEmit > 0.14) {
      this.lastCalloutEmit = this.elapsed;
      this.emitProjectedCallouts();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private animateWorld(dt: number) {
    const t = this.elapsed;
    const snap = this.latestSnapshot;

    // Giant Meatball/Spaghetti Boss lively animation
    this.boss.head.position.y = Math.sin(t * 1.45) * 0.35;
    this.boss.head.rotation.z = Math.sin(t * 0.7) * 0.06;
    this.boss.jaw.rotation.x = 0.06 + Math.abs(Math.sin(t * 1.8)) * 0.16;
    this.boss.leftArm.rotation.x = Math.sin(t * 1.6) * 0.16;
    this.boss.leftArm.rotation.z = Math.cos(t * 1.2) * 0.12;
    this.boss.rightArm.rotation.x = Math.cos(t * 1.5) * 0.18;
    this.boss.rightArm.rotation.z = -Math.sin(t * 1.3) * 0.12;

    // Scroll lava glow
    if (this.lavaMesh && this.textures.lavaFlow) {
      this.textures.lavaFlow.offset.y = (t * 0.04) % 1;
      this.textures.lavaFlow.offset.x = Math.sin(t * 0.2) * 0.04;
    }

    // Floating rooftop embers
    for (let i = 0; i < this.emberData.length; i++) {
      const e = this.emberData[i];
      const y = ((e.y + t * e.speed + 4) % 15) - 3;
      const x = e.x + Math.sin(t * 0.9 + e.phase) * 0.65;
      _v3A.set(x, y, e.z);
      _quat.setFromAxisAngle(_v3B.set(0, 1, 0), t * 2 + e.phase);
      const pulse = e.s * (0.7 + 0.3 * Math.sin(t * 4 + e.phase));
      _scale.set(pulse, pulse, pulse);
      _mat4.compose(_v3A, _quat, _scale);
      this.embersMesh.setMatrixAt(i, _mat4);
    }
    this.embersMesh.instanceMatrix.needsUpdate = true;

    // Burst particle pool physics
    for (let i = 0; i < this.burstPool.length; i++) {
      const p = this.burstPool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeTranslation(0, -50, 0);
        this.burstMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const sc = 1 - p.life / p.maxLife;
      _v3A.set(p.x, p.y, p.z);
      _quat.identity();
      _scale.setScalar(Math.max(0.05, sc * 1.1));
      _mat4.compose(_v3A, _quat, _scale);
      this.burstMesh.setMatrixAt(i, _mat4);
    }
    this.burstMesh.instanceMatrix.needsUpdate = true;

    if (!snap) return;

    // Animate moving platforms smoothly & track per-frame deltas for riding chefs
    const platformDeltas = new Map<string, { dx: number; dz: number }>();
    const smoothPlatforms = snap.platforms.map((p) => {
      const mesh = this.platformMeshes.get(p.id);
      const pi = this.platformInterp.get(p.id);
      if (!mesh || !pi) return p;
      const oldX = pi.x;
      const oldZ = pi.z;
      pi.x = THREE.MathUtils.damp(pi.x, p.x, 14, dt);
      pi.z = THREE.MathUtils.damp(pi.z, p.z, 14, dt);
      mesh.position.x = pi.x;
      mesh.position.z = pi.z;
      platformDeltas.set(p.id, { dx: pi.x - oldX, dz: pi.z - oldZ });
      return { ...p, x: pi.x, z: pi.z };
    });

    // Flicker active stove fires & gently bob ENTREGAR badge
    for (const s of snap.stations) {
      const b = this.stationMeshes.get(s.id);
      if (!b) continue;
      if (s.type === 'serve' && b.badgeSprite) {
        b.badgeSprite.position.y = 2.16 + Math.sin(t * 4.5) * 0.14;
      }
      if (s.fireActive) {
        b.fireGroup.rotation.y = t * 5;
        const sc = 0.88 + Math.sin(t * 14) * 0.16;
        b.fireGroup.scale.set(sc, sc + 0.1, sc);
      }
    }

    // Highlight nearest station for the local human player (using predicted position!)
    const localPid = this.opts.localPlayerIdRef.current;
    if (snap.phase === 'playing' && localPid && !this.opts.isAdminRef.current) {
      const me = snap.players.find((pl) => pl.id === localPid);
      const myInterp = this.chefInterp.get(localPid);
      if (me && me.respawnTimer <= 0 && myInterp) {
        const nearest = findNearestInteractStation(
          { x: myInterp.x + myInterp.errX, z: myInterp.z + myInterp.errZ, angle: myInterp.angle },
          snap.stations,
          snap.cols,
          snap.rows
        );
        if (nearest) {
          const sx = (nearest.gx - (snap.cols - 1) / 2) * TILE_SIZE;
          const sz = (nearest.gz - (snap.rows - 1) / 2) * TILE_SIZE;
          this.interactHighlight.visible = true;
          this.interactHighlight.position.set(sx, 0.59, sz);
        } else {
          this.interactHighlight.visible = false;
        }
      } else {
        this.interactHighlight.visible = false;
      }
    } else {
      this.interactHighlight.visible = false;
    }

    // Smoothly predict & animate chefs (ZERO trembling, grounded feet, smooth bridge riding, lava tumble!)
    const localInput = this.opts.localInputRef.current;
    for (const p of snap.players) {
      const rig = this.chefRigs.get(p.id);
      const interp = this.chefInterp.get(p.id);
      if (!rig || !interp) continue;

      const isRespawning = p.respawnTimer > 0;
      const isLocal =
        snap.phase === 'playing' &&
        !this.opts.isAdminRef.current &&
        localPid !== null &&
        p.id === localPid;

      if (isRespawning) {
        const elapsedFall = Math.max(0, RESPAWN_DURATION - p.respawnTimer);
        if (elapsedFall < 0.72) {
          rig.root.visible = true;
          rig.root.position.set(p.x, -elapsedFall * elapsedFall * 11.5, p.z);
          rig.body.position.y = 0;
          rig.body.rotation.x = elapsedFall * 6.5;
          rig.body.rotation.z = Math.sin(elapsedFall * 16) * 0.4;
          rig.body.scale.setScalar(Math.max(0.45, 1 - elapsedFall * 0.6));
          rig.nameSprite.visible = false;
        } else {
          rig.root.visible = false;
        }
        continue;
      }

      if (!rig.root.visible) {
        rig.root.visible = true;
        rig.nameSprite.visible = true;
      }
      rig.body.rotation.x = 0;

      let speed = Math.hypot(p.vx, p.vz);

      if (isLocal && p.stunTimer <= 0) {
        // Carry local player smoothly along with moving bridge under their feet!
        const plat = getPlatformAt(interp.x, interp.z, smoothPlatforms, 0.28);
        if (plat) {
          const pd = platformDeltas.get(plat.id);
          if (pd) {
            interp.x += pd.dx;
            interp.z += pd.dz;
          }
        }

        const len = Math.hypot(localInput.mx, localInput.mz);
        if (len > 0.05) {
          const nx = localInput.mx / Math.max(1, len);
          const nz = localInput.mz / Math.max(1, len);
          const stepSpeed = p.dashTimer > 0 ? MOVE_SPEED * 2.15 : MOVE_SPEED;
          const predicted = resolveStationCollisions(
            interp.x + nx * stepSpeed * dt,
            interp.z + nz * stepSpeed * dt,
            PLAYER_RADIUS,
            snap.stations,
            smoothPlatforms,
            snap.cols,
            snap.rows,
            true
          );
          interp.x = predicted.x;
          interp.z = predicted.z;
          const targetAngle = Math.atan2(nx, nz);
          let diff = targetAngle - interp.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          interp.angle += diff * Math.min(1, dt * 22);
          speed = stepSpeed;
        } else {
          // Idle: let visual error decay gracefully without snapping back violently
          const serverIdle = Math.hypot(p.vx, p.vz) < 0.12;
          if (serverIdle) {
            const dx = p.x - interp.x;
            const dz = p.z - interp.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.12) {
              interp.x = THREE.MathUtils.damp(interp.x, p.x, 7, dt);
              interp.z = THREE.MathUtils.damp(interp.z, p.z, 7, dt);
            }
          }
          speed = 0;
        }

        // Record predicted state at latest sent seq for exact reconciliation
        if (localInput.seq > interp.lastSeqRecorded) {
          interp.lastSeqRecorded = localInput.seq;
          interp.history.push({ seq: localInput.seq, x: interp.x, z: interp.z });
          if (interp.history.length > 90) interp.history.shift();
        }

        // Smoothly decay visual reconciliation error offset
        interp.errX = THREE.MathUtils.damp(interp.errX, 0, 14, dt);
        interp.errZ = THREE.MathUtils.damp(interp.errZ, 0, 14, dt);
      } else {
        // Remote chefs & stunned local chef interpolate smoothly onto authoritative position
        interp.x = THREE.MathUtils.damp(interp.x, p.x, 16, dt);
        interp.z = THREE.MathUtils.damp(interp.z, p.z, 16, dt);
        interp.errX = THREE.MathUtils.damp(interp.errX, 0, 16, dt);
        interp.errZ = THREE.MathUtils.damp(interp.errZ, 0, 16, dt);
        let diff = p.angle - interp.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        interp.angle += diff * Math.min(1, dt * 16);
      }

      rig.root.position.set(interp.x + interp.errX, 0, interp.z + interp.errZ);
      rig.body.rotation.y = interp.angle;

      // Grounded walk bounce driven strictly by accumulated walkPhase (NEVER coupled to world X/Z!)
      if (speed > 0.25) {
        interp.walkPhase += dt * (p.dashTimer > 0 ? 18 : 12.5);
        rig.body.position.y = Math.abs(Math.sin(interp.walkPhase)) * 0.085;
      } else {
        rig.body.position.y = THREE.MathUtils.damp(rig.body.position.y, 0, 20, dt);
      }

      // Squash/stretch on dash + subtle idle breathing (keeps feet firmly on the floor!)
      const isDash = p.dashTimer > 0;
      const breath = speed > 0.25 ? 1 : 1 + Math.sin(t * 2.8) * 0.015;
      const sx = THREE.MathUtils.damp(rig.body.scale.x, isDash ? 0.86 : 1, 16, dt);
      const sy = THREE.MathUtils.damp(rig.body.scale.y, isDash ? 1.15 : breath, 16, dt);
      const sz = THREE.MathUtils.damp(rig.body.scale.z, isDash ? 1.16 : 1, 16, dt);
      rig.body.scale.set(sx, sy, sz);

      // Chopping arm animation
      if (p.choppingStationId) {
        rig.rightArm.rotation.x = 0.7 + Math.sin(t * 22) * 0.65;
      } else {
        rig.rightArm.rotation.x = p.heldItem ? 1.05 : 0.55 + Math.sin(interp.walkPhase) * (speed > 0.25 ? 0.35 : 0.02);
      }
      rig.leftArm.rotation.x = p.heldItem ? 1.05 : 0.55 - Math.sin(interp.walkPhase) * (speed > 0.25 ? 0.35 : 0.02);

      // Stun wobble & spinning stars
      if (p.stunTimer > 0) {
        rig.stunHalo.rotation.y = t * 6.5;
        rig.body.rotation.z = Math.sin(t * 20) * 0.18;
      } else {
        rig.body.rotation.z = THREE.MathUtils.damp(rig.body.rotation.z, 0, 12, dt);
      }

      if (rig.curseRing.visible) {
        const pulse = 0.94 + Math.sin(t * 10) * 0.1;
        rig.curseRing.scale.set(pulse, pulse, 1);
      }
    }

    // Ghost pass-through look: chefs go translucent while their bodies overlap another chef,
    // then fade back to solid once they separate.
    for (const p of snap.players) {
      const rig = this.chefRigs.get(p.id);
      const interp = this.chefInterp.get(p.id);
      if (!rig || !interp) continue;
      if (p.respawnTimer > 0) {
        interp.ghost = 0;
        applyChefGhost(rig, 0);
        continue;
      }
      const px = interp.x + interp.errX;
      const pz = interp.z + interp.errZ;
      let targetGhost = 0;
      for (const other of snap.players) {
        if (other.id === p.id || other.respawnTimer > 0) continue;
        const oi = this.chefInterp.get(other.id);
        if (!oi) continue;
        const d = Math.hypot(px - (oi.x + oi.errX), pz - (oi.z + oi.errZ));
        targetGhost = Math.max(targetGhost, computeGhostFactor(d));
      }
      interp.ghost = THREE.MathUtils.damp(interp.ghost, targetGhost, targetGhost > interp.ghost ? 18 : 7, dt);
      if (interp.ghost < 0.01) interp.ghost = 0;
      applyChefGhost(rig, interp.ghost);
    }

    // Glowing electric tether beam linking the two cursed players
    if (snap.curse.active) {
      const pA = snap.players.find((pl) => pl.id === snap.curse.playerAId);
      const pB = snap.players.find((pl) => pl.id === snap.curse.playerBId);
      const a = this.chefInterp.get(snap.curse.playerAId);
      const b = this.chefInterp.get(snap.curse.playerBId);
      if (a && b && pA && pB && pA.respawnTimer <= 0 && pB.respawnTimer <= 0) {
        this.curseTether.visible = true;
        const segments = 11;
        for (let i = 0; i <= segments; i++) {
          const u = i / segments;
          const jitter = i === 0 || i === segments ? 0 : Math.sin(t * 28 + i * 2.1) * 0.18;
          this.curseTetherPositions[i * 3] = a.x + (b.x - a.x) * u + jitter;
          this.curseTetherPositions[i * 3 + 1] = 0.95 + Math.sin(u * Math.PI) * 0.45 + jitter * 0.7;
          this.curseTetherPositions[i * 3 + 2] = a.z + (b.z - a.z) * u;
        }
        (this.curseTether.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      } else {
        this.curseTether.visible = false;
      }
    } else {
      this.curseTether.visible = false;
    }
  }

  private updateCamera(dt: number) {
    const snap = this.latestSnapshot;
    const t = this.elapsed;

    if (!snap || snap.phase === 'title') {
      // Hero framing showing kitchen deck + cute green chef + giant Spaghetti Boss cleanly to the right of title!
      this.camPosTarget.set(-1.6 + Math.sin(t * 0.2) * 2.4, 10.2 + Math.sin(t * 0.35) * 0.35, 12.6);
      this.camLookTarget.set(-0.6, 0.9, -2.8);
    } else if (this.opts.isAdminRef.current && this.opts.followPlayerIdRef.current) {
      const p = snap.players.find((pl) => pl.id === this.opts.followPlayerIdRef.current);
      if (p) {
        this.camPosTarget.set(p.x * 0.8, 8.8, p.z + 8.6);
        this.camLookTarget.set(p.x, 0.5, p.z - 0.6);
      }
    } else {
      // Iconic elevated Overcooked 3/4 view fitting the entire level cleanly!
      const wider = snap.cols > 12 ? 1.8 : 0;
      const offsetAdmin = this.opts.isAdminRef.current ? 1.4 : 0;
      this.camPosTarget.set(0 + offsetAdmin, 12.6 + wider, 12.8 + wider * 0.85);
      this.camLookTarget.set(0, -0.1, -0.55);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camPosTarget.x, 4.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camPosTarget.y, 4.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camPosTarget.z, 4.5, dt);

    this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, this.camLookTarget.x, 5.5, dt);
    this.camLookCurrent.y = THREE.MathUtils.damp(this.camLookCurrent.y, this.camLookTarget.y, 5.5, dt);
    this.camLookCurrent.z = THREE.MathUtils.damp(this.camLookCurrent.z, this.camLookTarget.z, 5.5, dt);

    this.camera.lookAt(this.camLookCurrent);

    // Decaying trauma shake on heavy events (boss slam, stun, serve)
    if (this.trauma > 0.005) {
      const shake = this.trauma * this.trauma * 0.35;
      this.camera.position.x += (Math.random() * 2 - 1) * shake;
      this.camera.position.y += (Math.random() * 2 - 1) * shake * 0.6;
      this.trauma = Math.max(0, this.trauma - dt * 1.4);
    }
  }

  private emitProjectedCallouts() {
    const snap = this.latestSnapshot;
    if (!snap || !this.opts.onCalloutsChange || snap.callouts.length === 0) {
      if (this.opts.onCalloutsChange) this.opts.onCalloutsChange([]);
      return;
    }
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const out: Array<{ id: string; text: string; color: string; sx: number; sy: number }> = [];

    for (const c of snap.callouts) {
      const age = (snap.serverTime - c.createdAt) / 1000;
      if (age < 0 || age > 2.2) continue;
      _v3A.set(c.x, 2.25 + age * 0.9, c.z);
      _v3A.project(this.camera);
      if (_v3A.z < -1 || _v3A.z > 1) continue;
      out.push({
        id: c.id,
        text: c.text,
        color: c.color,
        sx: (_v3A.x * 0.5 + 0.5) * w,
        sy: (-_v3A.y * 0.5 + 0.5) * h,
      });
    }
    this.opts.onCalloutsChange(out);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
