import * as THREE from 'three';
import { IngredientId, ItemState, StationType } from '../shared/types';
import { TILE_SIZE } from '../shared/levels';
import { TextureBundle } from './textures';

/**
 * Creates a cute chunky Overcooked-style 3D Chef character (8-12 distinct parts),
 * inspired by the adorable green alien/sprout chef from the reference image.
 */
export interface ChefRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  itemAnchor: THREE.Group;
  stunHalo: THREE.Group;
  curseRing: THREE.Mesh;
  speakRing: THREE.Mesh;
  nameSprite: THREE.Sprite;
  pingSprite: THREE.Sprite;
  eyes: THREE.Mesh[];
  lastItemKey: string;
  /** Body materials that fade when the chef ghosts through another chef. */
  ghostMats: Array<{ mat: THREE.Material; baseOpacity: number }>;
}

function makeTextSprite(text: string, bg: string, fg = '#fff8ee'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 72);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 52, 26);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(32,16,8,0.85)';
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = 'bold 30px Fredoka, Nunito, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 12), 128, 37);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.45, 0.42, 1);
  return sprite;
}

export function createChefRig(name: string, colorHex: string, hatColorHex: string): ChefRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Ghost-capable materials are created transparent from the start so fading them to a
  // translucent "ghost" state at runtime never triggers shader recompiles.
  const skinMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.04, transparent: true, opacity: 1 });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatColorHex, roughness: 0.85, metalness: 0.02, transparent: true, opacity: 1 });
  const apronMat = new THREE.MeshStandardMaterial({ color: '#fdfaf3', roughness: 0.78, metalness: 0.02, transparent: true, opacity: 1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1b130e', roughness: 0.2, metalness: 0.1, transparent: true, opacity: 1 });
  const cheekMat = new THREE.MeshStandardMaterial({ color: '#ff8a80', roughness: 0.6, transparent: true, opacity: 0.65 });

  // Soft radial contact shadow
  const shadowGeo = new THREE.CircleGeometry(0.56, 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#1a0c05',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Feet
  const footGeo = new THREE.CapsuleGeometry(0.11, 0.12, 4, 8);
  const leftFoot = new THREE.Mesh(footGeo, darkMat);
  leftFoot.position.set(-0.16, 0.11, 0.04);
  leftFoot.rotation.x = Math.PI / 2;
  const rightFoot = leftFoot.clone();
  rightFoot.position.x = 0.16;
  body.add(leftFoot, rightFoot);

  // Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.56, 16), skinMat);
  torso.position.y = 0.42;
  torso.castShadow = true;
  body.add(torso);

  // Cute white chef apron front
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.18), apronMat);
  apron.position.set(0, 0.38, 0.22);
  body.add(apron);

  // Neck scarf collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 8, 18), apronMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.68;
  body.add(collar);

  // Rounded oversized head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 16), skinMat);
  head.scale.set(1.08, 0.92, 0.98);
  head.position.y = 0.96;
  head.castShadow = true;
  body.add(head);

  // Cute little side ears/antennae matching screenshot alien chef charm
  const earGeo = new THREE.ConeGeometry(0.09, 0.24, 8);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.37, 1.07, 0.02);
  leftEar.rotation.z = 0.92;
  const rightEar = leftEar.clone();
  rightEar.position.x = 0.37;
  rightEar.rotation.z = -0.92;
  body.add(leftEar, rightEar);

  // Expressive eyes
  const eyeGeo = new THREE.SphereGeometry(0.062, 10, 10);
  const eyeL = new THREE.Mesh(eyeGeo, darkMat);
  eyeL.position.set(-0.14, 0.97, 0.34);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.14;
  body.add(eyeL, eyeR);

  // Eye glints
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1 });
  const glintGeo = new THREE.SphereGeometry(0.02, 6, 6);
  const glintL = new THREE.Mesh(glintGeo, glintMat);
  glintL.position.set(-0.125, 0.99, 0.39);
  const glintR = glintL.clone();
  glintR.position.set(0.155, 0.99, 0.39);
  body.add(glintL, glintR);

  // Rosy cheeks
  const cheekGeo = new THREE.CircleGeometry(0.06, 10);
  const cheekL = new THREE.Mesh(cheekGeo, cheekMat);
  cheekL.position.set(-0.24, 0.88, 0.31);
  cheekL.rotation.y = -0.35;
  const cheekR = new THREE.Mesh(cheekGeo, cheekMat);
  cheekR.position.set(0.24, 0.88, 0.31);
  cheekR.rotation.y = 0.35;
  body.add(cheekL, cheekR);

  // Puffed iconic Chef Toque Hat (band + 3 puffs)
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.30, 0.2, 16), hatMat);
  hatBand.position.y = 1.28;
  hatBand.castShadow = true;
  body.add(hatBand);

  const puffGeo = new THREE.SphereGeometry(0.24, 14, 12);
  const puffCenter = new THREE.Mesh(puffGeo, hatMat);
  puffCenter.position.set(0, 1.48, 0);
  puffCenter.scale.set(1.1, 0.85, 1.0);
  const puffL = new THREE.Mesh(puffGeo, hatMat);
  puffL.scale.set(0.75, 0.72, 0.78);
  puffL.position.set(-0.22, 1.43, 0);
  const puffR = puffL.clone();
  puffR.position.x = 0.22;
  body.add(puffCenter, puffL, puffR);

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.095, 0.28, 5, 10);
  const leftArm = new THREE.Mesh(armGeo, skinMat);
  leftArm.position.set(-0.38, 0.56, 0.14);
  leftArm.rotation.x = 0.55;
  leftArm.rotation.z = 0.25;
  const rightArm = new THREE.Mesh(armGeo, skinMat);
  rightArm.position.set(0.38, 0.56, 0.14);
  rightArm.rotation.x = 0.55;
  rightArm.rotation.z = -0.25;
  body.add(leftArm, rightArm);

  // Item anchor in front of chef
  const itemAnchor = new THREE.Group();
  itemAnchor.position.set(0, 0.62, 0.58);
  body.add(itemAnchor);

  // Spinning stun stars halo
  const stunHalo = new THREE.Group();
  stunHalo.position.y = 1.82;
  stunHalo.visible = false;
  const starGeo = new THREE.OctahedronGeometry(0.11, 0);
  const starMat = new THREE.MeshStandardMaterial({
    color: '#ffe04a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const s = new THREE.Mesh(starGeo, starMat);
    s.position.set(Math.cos(a) * 0.42, Math.sin(a * 2) * 0.08, Math.sin(a) * 0.42);
    stunHalo.add(s);
  }
  root.add(stunHalo);

  // No-Touch Conflict glowing ring beneath player
  const curseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.72, 28),
    new THREE.MeshBasicMaterial({
      color: '#ff2e63',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  curseRing.rotation.x = -Math.PI / 2;
  curseRing.position.y = 0.04;
  curseRing.visible = false;
  root.add(curseRing);

  // Voice chat speaking ring beneath player
  const speakRing = new THREE.Mesh(
    new THREE.RingGeometry(0.47, 0.55, 24),
    new THREE.MeshBasicMaterial({
      color: '#4ade80',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  speakRing.rotation.x = -Math.PI / 2;
  speakRing.position.y = 0.035;
  speakRing.visible = false;
  root.add(speakRing);

  // Floating subtle name tag
  const nameSprite = makeTextSprite(name, colorHex, '#1f1208');
  nameSprite.position.set(0, 2.02, 0);
  nameSprite.scale.set(1.15, 0.34, 1);
  root.add(nameSprite);

  // Ping bubble sprite
  const pingSprite = makeTextSprite('¡Aquí!', '#fff4d6', '#3b1e0a');
  pingSprite.position.set(0, 2.48, 0);
  pingSprite.visible = false;
  root.add(pingSprite);

  return {
    root,
    body,
    leftArm,
    rightArm,
    itemAnchor,
    stunHalo,
    curseRing,
    speakRing,
    nameSprite,
    pingSprite,
    eyes: [eyeL, eyeR],
    lastItemKey: '',
    ghostMats: [
      { mat: skinMat, baseOpacity: 1 },
      { mat: hatMat, baseOpacity: 1 },
      { mat: apronMat, baseOpacity: 1 },
      { mat: darkMat, baseOpacity: 1 },
      { mat: cheekMat, baseOpacity: 0.65 },
      { mat: glintMat, baseOpacity: 1 },
    ],
  };
}

/**
 * Builds the colossal smiling Meatball/Spaghetti Boss looming behind the kitchen deck,
 * faithfully matching the iconic silhouette in the user's screenshot!
 */
export interface BossRig {
  root: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  jaw: THREE.Group;
}

export function createSpaghettiBoss(textures: TextureBundle): BossRig {
  const root = new THREE.Group();
  const head = new THREE.Group();
  root.add(head);

  const skinMat = new THREE.MeshStandardMaterial({
    map: textures.meatballSkin,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.04,
  });
  const darkMouthMat = new THREE.MeshStandardMaterial({ color: '#240b06', roughness: 0.9 });
  const toothMat = new THREE.MeshStandardMaterial({ color: '#f2e4bd', roughness: 0.38, metalness: 0.05 });
  const tongueMat = new THREE.MeshStandardMaterial({ color: '#b83c28', roughness: 0.55 });
  const pastaMat = new THREE.MeshStandardMaterial({ color: '#e8b954', roughness: 0.42, metalness: 0.06 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#c8cdd4', roughness: 0.25, metalness: 0.82 });

  // Giant dimpled meatball cranium
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(2.6, 26, 22), skinMat);
  cranium.scale.set(1.06, 0.96, 0.95);
  cranium.position.y = 0.6;
  head.add(cranium);

  // Expressive brow ridge & playful squinted eyes
  const browL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.35), skinMat);
  browL.position.set(-0.88, 1.38, 2.22);
  browL.rotation.z = -0.18;
  const browR = browL.clone();
  browR.position.x = 0.88;
  browR.rotation.z = 0.18;
  head.add(browL, browR);

  const socketGeo = new THREE.SphereGeometry(0.46, 12, 10);
  const eyeL = new THREE.Mesh(socketGeo, darkMouthMat);
  eyeL.position.set(-0.88, 1.04, 2.15);
  eyeL.scale.set(1.22, 0.52, 0.5);
  eyeL.rotation.z = -0.22;
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.88;
  eyeR.rotation.z = 0.22;
  head.add(eyeL, eyeR);

  // Giant smiling mouth cavity
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(1.82, 20, 14), darkMouthMat);
  mouth.scale.set(1.14, 0.74, 0.62);
  mouth.position.set(0, -0.35, 1.62);
  head.add(mouth);

  // Upper teeth row (bold chunky ivory teeth brought forward in front of cavity!)
  const toothGeo = new THREE.BoxGeometry(0.54, 0.58, 0.36);
  for (let i = -3; i <= 3; i++) {
    const t = new THREE.Mesh(toothGeo, toothMat);
    const angle = i * 0.25;
    t.position.set(Math.sin(angle) * 1.72, 0.08, 1.98 + Math.cos(angle) * 0.68);
    t.rotation.y = angle * 0.85;
    head.add(t);
  }

  // Hinged jaw with prominent bottom teeth & tongue
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.52, 1.0);
  head.add(jaw);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(1.52, 16, 12), skinMat);
  chin.scale.set(1.28, 0.52, 0.82);
  chin.position.set(0, -0.82, 0.78);
  jaw.add(chin);

  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 10), tongueMat);
  tongue.scale.set(1.18, 0.38, 0.92);
  tongue.position.set(0, -0.36, 1.25);
  jaw.add(tongue);

  for (let i = -2; i <= 2; i++) {
    const t = new THREE.Mesh(toothGeo, toothMat);
    const angle = i * 0.27;
    t.scale.set(0.95, 0.82, 0.95);
    t.position.set(Math.sin(angle) * 1.42, -0.34, 1.28 + Math.cos(angle) * 0.58);
    t.rotation.y = angle * 0.8;
    jaw.add(t);
  }

  // Coiled Spaghetti Noodle Arms holding giant fork & spoon
  const makeSpaghettiArm = (side: number): THREE.Group => {
    const arm = new THREE.Group();
    const curvePoints = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      curvePoints.push(
        new THREE.Vector3(
          side * (0.2 + Math.sin(t * Math.PI * 3) * 0.65 + t * 0.5),
          Math.cos(t * Math.PI * 2.5) * 0.55 - 0.5,
          t * 3.0
        )
      );
    }
    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.22, 10, false), pastaMat);
    arm.add(tube);

    // Coiled noodle fist
    const fist = new THREE.Mesh(new THREE.TorusKnotGeometry(0.55, 0.16, 48, 8, 2, 3), pastaMat);
    fist.position.set(side * 0.7, -0.35, 3.05);
    arm.add(fist);

    // Giant utensil (fork on left, ladle/spoon on right)
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.8, 10), steelMat);
    handle.position.set(side * 0.7, 0.95, 3.2);
    handle.rotation.z = side * -0.18;
    arm.add(handle);

    if (side < 0) {
      const headBar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.16), steelMat);
      headBar.position.set(side * 0.36, 2.75, 3.2);
      arm.add(headBar);
      for (let p = -1; p <= 1; p++) {
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.75, 8), steelMat);
        prong.position.set(side * 0.36 + p * 0.24, 3.15, 3.2);
        arm.add(prong);
      }
    } else {
      const spoon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 12), steelMat);
      spoon.scale.set(0.85, 1.25, 0.35);
      spoon.position.set(side * 0.36, 2.85, 3.2);
      arm.add(spoon);
    }

    arm.position.set(side * 2.85, -0.25, 0.45);
    return arm;
  };

  const leftArm = makeSpaghettiArm(-1);
  const rightArm = makeSpaghettiArm(1);
  root.add(leftArm, rightArm);

  return { root, head, leftArm, rightArm, jaw };
}

/**
 * Builds visual 3D mesh for an ingredient or plated dish/pot.
 */
export function createIngredientMesh(ing: IngredientId): THREE.Group {
  const g = new THREE.Group();
  switch (ing) {
    case 'tomato': {
      // Plump glossy heirloom tomato with 5-point calyx leaves, curved stem & highlight
      const redMat = new THREE.MeshStandardMaterial({ color: '#e02826', roughness: 0.22, metalness: 0.04 });
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), redMat);
      lobe.scale.set(1.08, 0.82, 1.05);
      lobe.position.y = 0.18;
      g.add(lobe);

      // Subtle glossy highlight dot for juicy look
      const shine = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 8, 8),
        new THREE.MeshBasicMaterial({ color: '#ff9b96', transparent: true, opacity: 0.55 })
      );
      shine.position.set(-0.1, 0.27, 0.14);
      shine.scale.set(1, 0.7, 0.5);
      g.add(shine);

      // 5-pointed star green calyx leaves
      const leafMat = new THREE.MeshStandardMaterial({ color: '#2e8b2c', roughness: 0.6 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 4), leafMat);
        leaf.position.set(Math.cos(a) * 0.08, 0.34, Math.sin(a) * 0.08);
        leaf.rotation.z = -Math.cos(a) * 1.15;
        leaf.rotation.x = Math.sin(a) * 1.15;
        g.add(leaf);
      }
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.11, 6), leafMat);
      stem.position.y = 0.39;
      stem.rotation.z = 0.18;
      g.add(stem);
      break;
    }
    case 'tomato_chopped': {
      // 3 juicy fanned tomato slices with red skin ring, lighter pulp & pale seeds
      const skinMat = new THREE.MeshStandardMaterial({ color: '#d92620', roughness: 0.3 });
      const pulpMat = new THREE.MeshStandardMaterial({ color: '#ff6659', roughness: 0.28 });
      const seedMat = new THREE.MeshBasicMaterial({ color: '#ffe599' });
      for (let i = 0; i < 3; i++) {
        const slice = new THREE.Group();
        const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 16), skinMat);
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.054, 14), pulpMat);
        slice.add(outer, inner);
        for (let s = 0; s < 4; s++) {
          const sa = (s / 4) * Math.PI * 2 + 0.4;
          const seed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 5), seedMat);
          seed.position.set(Math.cos(sa) * 0.075, 0.028, Math.sin(sa) * 0.075);
          slice.add(seed);
        }
        slice.position.set((i - 1) * 0.11, 0.045 + i * 0.036, (i === 1 ? -0.04 : 0.04));
        slice.rotation.z = (i - 1) * -0.18;
        g.add(slice);
      }
      break;
    }
    case 'lettuce': {
      // Fresh ruffled layered head of lettuce (dark outer leaves + crisp lime inner rosette + pale core)
      const outerLeafMat = new THREE.MeshStandardMaterial({ color: '#2e8b22', roughness: 0.65 });
      const midLeafMat = new THREE.MeshStandardMaterial({ color: '#52b830', roughness: 0.58 });
      const innerLeafMat = new THREE.MeshStandardMaterial({ color: '#8ee053', roughness: 0.52 });

      const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), innerLeafMat);
      core.scale.y = 0.85;
      core.position.y = 0.18;
      g.add(core);

      // Outer ring of 6 cupped broad leaves
      const outerGeo = new THREE.SphereGeometry(0.145, 10, 8);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const leaf = new THREE.Mesh(outerGeo, outerLeafMat);
        leaf.scale.set(1.15, 0.9, 0.55);
        leaf.position.set(Math.cos(a) * 0.16, 0.17, Math.sin(a) * 0.16);
        leaf.lookAt(Math.cos(a) * 1.2, 0.36, Math.sin(a) * 1.2);
        g.add(leaf);
      }
      // Mid ring of 5 crisp brighter leaves rotated in between
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.32;
        const leaf = new THREE.Mesh(outerGeo, midLeafMat);
        leaf.scale.set(0.92, 0.82, 0.48);
        leaf.position.set(Math.cos(a) * 0.10, 0.23, Math.sin(a) * 0.10);
        leaf.lookAt(Math.cos(a) * 1.0, 0.55, Math.sin(a) * 1.0);
        g.add(leaf);
      }
      break;
    }
    case 'lettuce_chopped': {
      // Bright layered crisp lettuce leaves/ribbons
      const darkMat = new THREE.MeshStandardMaterial({ color: '#45a82a', roughness: 0.62 });
      const brightMat = new THREE.MeshStandardMaterial({ color: '#82de48', roughness: 0.55 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const leaf = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.032, 0.22),
          i % 2 === 0 ? brightMat : darkMat
        );
        leaf.position.set(Math.cos(a) * 0.095, 0.04 + (i % 3) * 0.025, Math.sin(a) * 0.095);
        leaf.rotation.y = a + 0.35;
        leaf.rotation.x = (i % 2 === 0 ? 0.16 : -0.14);
        g.add(leaf);
      }
      break;
    }
    case 'pasta': {
      // Classic Italian dry spaghetti sheaf (fanned golden sticks cinched with a red band!)
      const pastaMat = new THREE.MeshStandardMaterial({ color: '#f3cb55', roughness: 0.42 });
      const bandMat = new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.55 });
      const stickGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.52, 6);
      for (let i = 0; i < 9; i++) {
        const stick = new THREE.Mesh(stickGeo, pastaMat);
        const angle = (i / 9) * Math.PI * 2;
        stick.position.set(Math.cos(angle) * 0.055, 0.22, Math.sin(angle) * 0.055);
        stick.rotation.z = Math.cos(angle) * 0.24;
        stick.rotation.x = Math.sin(angle) * 0.24;
        g.add(stick);
      }
      const centerStick = new THREE.Mesh(stickGeo, pastaMat);
      centerStick.position.y = 0.22;
      g.add(centerStick);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.024, 8, 16), bandMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.2;
      g.add(band);
      break;
    }
    case 'pasta_cooked': {
      // Coiled golden spaghetti mound with rich red marinara center & green basil leaf
      const pastaMat = new THREE.MeshStandardMaterial({ color: '#f6c343', roughness: 0.3 });
      const sauceMat = new THREE.MeshStandardMaterial({ color: '#d92e20', roughness: 0.22 });
      const basilMat = new THREE.MeshStandardMaterial({ color: '#2e8b2c', roughness: 0.5 });
      const swirl = new THREE.Mesh(new THREE.TorusKnotGeometry(0.145, 0.042, 32, 7, 2, 3), pastaMat);
      swirl.rotation.x = Math.PI / 2;
      swirl.scale.set(1.12, 1.12, 0.72);
      swirl.position.y = 0.095;
      const sauce = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 8), sauceMat);
      sauce.scale.set(1.15, 0.42, 1.05);
      sauce.position.y = 0.145;
      const basil = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), basilMat);
      basil.scale.set(1.4, 0.3, 0.8);
      basil.position.set(0.03, 0.19, 0.02);
      basil.rotation.y = 0.5;
      g.add(swirl, sauce, basil);
      break;
    }
    case 'meat': {
      // Unmistakable marbled raw steak cut with creamy-white fat edge & white bone accent
      const meatMat = new THREE.MeshStandardMaterial({ color: '#b82e39', roughness: 0.42 });
      const fatMat = new THREE.MeshStandardMaterial({ color: '#f8e6d2', roughness: 0.55 });
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.13, 14), fatMat);
      outer.scale.set(1.22, 1, 0.92);
      outer.position.y = 0.08;
      const slab = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.145, 14), meatMat);
      slab.scale.set(1.18, 1, 0.88);
      slab.position.set(0.015, 0.08, 0);
      // Small marbling streaks
      const streak1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.03), fatMat);
      streak1.position.set(-0.04, 0.155, 0.03);
      streak1.rotation.y = 0.45;
      const streak2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.026), fatMat);
      streak2.position.set(0.07, 0.155, -0.05);
      streak2.rotation.y = -0.3;
      // Bone dot
      const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 8), new THREE.MeshStandardMaterial({ color: '#fff8ee', roughness: 0.4 }));
      bone.position.set(-0.14, 0.08, -0.02);
      g.add(outer, slab, streak1, streak2, bone);
      break;
    }
    case 'meat_chopped': {
      // Raw pink minced burger patty
      const patty = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.21, 0.095, 16),
        new THREE.MeshStandardMaterial({ color: '#d6525a', roughness: 0.52 })
      );
      patty.position.y = 0.06;
      const fleckMat = new THREE.MeshBasicMaterial({ color: '#f9dede' });
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.015, 0.025), fleckMat);
        f.position.set(Math.cos(i * 1.7) * 0.09, 0.11, Math.sin(i * 1.7) * 0.09);
        f.rotation.y = i * 0.8;
        g.add(f);
      }
      g.add(patty);
      break;
    }
    case 'meat_cooked': {
      // Rich seared grilled burger patty with diagonal char marks
      const patty = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.105, 16),
        new THREE.MeshStandardMaterial({ color: '#5c2f18', roughness: 0.68 })
      );
      patty.position.y = 0.065;
      const charMat = new THREE.MeshBasicMaterial({ color: '#2b1207' });
      for (let i = -1; i <= 1; i++) {
        const mark = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.012, 0.032), charMat);
        mark.position.set(0, 0.12, i * 0.085);
        mark.rotation.y = 0.35;
        g.add(mark);
      }
      g.add(patty);
      break;
    }
    case 'bun': {
      // Golden toasted burger bun (bottom slice + pale seam + domed top + sesame seeds!)
      const crustMat = new THREE.MeshStandardMaterial({ color: '#e09a43', roughness: 0.56 });
      const crumbMat = new THREE.MeshStandardMaterial({ color: '#fae0b0', roughness: 0.72 });
      const seedMat = new THREE.MeshBasicMaterial({ color: '#fff7e0' });
      const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.065, 16), crustMat);
      bot.position.y = 0.035;
      const seam = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.024, 16), crumbMat);
      seam.position.y = 0.075;
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.225, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), crustMat);
      top.scale.y = 0.78;
      top.position.y = 0.085;
      g.add(bot, seam, top);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const r = i % 2 === 0 ? 0.085 : 0.135;
        const sy = i % 2 === 0 ? 0.238 : 0.202;
        const seed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 5), seedMat);
        seed.scale.set(1.4, 0.55, 0.8);
        seed.position.set(Math.cos(a) * r, sy, Math.sin(a) * r);
        seed.rotation.y = -a;
        g.add(seed);
      }
      break;
    }
    case 'soup': {
      // Rich glossy tomato soup with cream swirl dot & pair of green basil leaves
      const liquid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.22, 0.095, 18),
        new THREE.MeshStandardMaterial({ color: '#e6331e', roughness: 0.2, emissive: '#591005', emissiveIntensity: 0.3 })
      );
      liquid.position.y = 0.075;
      const cream = new THREE.Mesh(
        new THREE.TorusGeometry(0.09, 0.018, 6, 16),
        new THREE.MeshBasicMaterial({ color: '#fff4dc' })
      );
      cream.rotation.x = Math.PI / 2;
      cream.position.y = 0.125;
      const basilMat = new THREE.MeshStandardMaterial({ color: '#2e8b2c', roughness: 0.5 });
      const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 6), basilMat);
      b1.scale.set(1.4, 0.25, 0.8);
      b1.position.set(0.03, 0.135, 0);
      b1.rotation.y = 0.4;
      const b2 = b1.clone();
      b2.position.set(-0.03, 0.135, 0.03);
      b2.rotation.y = -0.8;
      g.add(liquid, cream, b1, b2);
      break;
    }
    case 'burnt': {
      const charMat = new THREE.MeshStandardMaterial({ color: '#262120', roughness: 0.95 });
      const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), charMat);
      lump.position.y = 0.14;
      g.add(lump);
      break;
    }
    default: {
      const fallback = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8),
        new THREE.MeshStandardMaterial({ color: '#f5b041', roughness: 0.4 })
      );
      fallback.position.y = 0.14;
      g.add(fallback);
    }
  }
  return g;
}

export function createItemMesh(item: ItemState): THREE.Group {
  const g = new THREE.Group();
  const porcelainMat = new THREE.MeshStandardMaterial({ color: '#fff4e8', roughness: 0.25, metalness: 0.05 });
  const dirtyMat = new THREE.MeshStandardMaterial({ color: '#a8927e', roughness: 0.85, metalness: 0.02 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#9aa4ad', roughness: 0.32, metalness: 0.82 });

  if (item.kind === 'plate') {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.28, 0.07, 18), porcelainMat);
    plate.position.y = 0.04;
    g.add(plate);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.032, 8, 20), porcelainMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.075;
    g.add(rim);
    if (item.contents && item.contents.length > 0) {
      item.contents.forEach((c, idx) => {
        const sub = createIngredientMesh(c);
        sub.position.y = 0.07 + idx * 0.08;
        g.add(sub);
      });
    }
    return g;
  }

  if (item.kind === 'dirty_plate') {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.28, 0.07, 18), dirtyMat);
    plate.position.y = 0.04;
    const stain = new THREE.Mesh(
      new THREE.CircleGeometry(0.2, 10),
      new THREE.MeshBasicMaterial({ color: '#6b4728' })
    );
    stain.rotation.x = -Math.PI / 2;
    stain.position.y = 0.08;
    g.add(plate, stain);
    return g;
  }

  if (item.kind === 'pot') {
    const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.34, 16), steelMat);
    potBody.position.y = 0.17;
    const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 8, 16), steelMat);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.y = 0.34;
    const handleL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.08), steelMat);
    handleL.position.set(-0.36, 0.27, 0);
    const handleR = handleL.clone();
    handleR.position.x = 0.36;
    g.add(potBody, potRim, handleL, handleR);

    if (item.contents && item.contents.length > 0) {
      const color = item.burnt
        ? '#211c1a'
        : item.contents.includes('pasta') || item.contents.includes('pasta_cooked')
          ? '#f5b833'
          : item.contents.includes('meat') || item.contents.includes('meat_chopped') || item.contents.includes('meat_cooked')
            ? '#7d4026'
            : '#e63b22';
      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(0.28, 14),
        new THREE.MeshStandardMaterial({
          color,
          roughness: item.burnt ? 0.95 : 0.28,
          emissive: item.burnt ? '#000000' : color,
          emissiveIntensity: (item.cookProgress || 0) >= 0.95 && !item.burnt ? 0.35 : 0.1,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 0.29;
      g.add(fill);
    }
    return g;
  }

  if (item.ingredient) {
    g.add(createIngredientMesh(item.ingredient));
  }
  return g;
}

/**
 * Builds a rich composite Overcooked kitchen station matching the screenshot's warm oak counters,
 * white porcelain sink, arched faucet, brass handles, and glowing stoves.
 */
export interface StationMeshBundle {
  root: THREE.Group;
  itemAnchor: THREE.Group;
  progressGroup: THREE.Group;
  progressBarFill: THREE.Mesh;
  fireGroup: THREE.Group;
  extraGroup: THREE.Group;
  badgeSprite: THREE.Sprite | null;
  lastItemKey: string;
  lastExtraCount: number;
}

export function createStationMesh(type: StationType, textures: TextureBundle): StationMeshBundle {
  const root = new THREE.Group();
  const s = TILE_SIZE;
  const h = 1.02;

  const counterBodyMat = new THREE.MeshStandardMaterial({
    map: textures.woodDrawer,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.05,
  });
  const counterTopMat = new THREE.MeshStandardMaterial({
    map: textures.woodCounter,
    bumpMap: textures.bumpWood,
    bumpScale: 0.02,
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.06,
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#e5b95c', roughness: 0.28, metalness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#b4bcc4', roughness: 0.28, metalness: 0.84 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#fff4e6', roughness: 0.25, metalness: 0.04 });

  // Base wooden drawer cabinet
  const base = new THREE.Mesh(new THREE.BoxGeometry(s * 0.96, h - 0.14, s * 0.96), counterBodyMat);
  base.position.y = (h - 0.14) / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  // Brass drawer pulls on front and back for crisp Overcooked silhouette
  const pullGeo = new THREE.BoxGeometry(0.28, 0.05, 0.07);
  for (const side of [-1, 1]) {
    const pullTop = new THREE.Mesh(pullGeo, brassMat);
    pullTop.position.set(0, 0.62, side * (s * 0.49));
    const pullBot = new THREE.Mesh(pullGeo, brassMat);
    pullBot.position.set(0, 0.28, side * (s * 0.49));
    root.add(pullTop, pullBot);
  }

  // Beveled top slab
  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(s * 1.0, 0.16, s * 1.0), counterTopMat);
  topSlab.position.y = h - 0.06;
  topSlab.castShadow = true;
  topSlab.receiveShadow = true;
  root.add(topSlab);

  let badgeSprite: THREE.Sprite | null = null;

  // Station-specific hero props
  if (type === 'cutting_board') {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.07, 0.66),
      new THREE.MeshStandardMaterial({ color: '#fff6eb', roughness: 0.55 })
    );
    board.position.set(0, h + 0.05, 0);
    const knifeHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.07, 0.24),
      new THREE.MeshStandardMaterial({ color: '#8a3222', roughness: 0.6 })
    );
    knifeHandle.position.set(0.28, h + 0.11, 0.12);
    const knifeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.34), steelMat);
    knifeBlade.position.set(0.28, h + 0.11, -0.15);
    root.add(board, knifeHandle, knifeBlade);
  } else if (type === 'stove') {
    const stovePlate = new THREE.Mesh(
      new THREE.BoxGeometry(s * 0.88, 0.08, s * 0.88),
      new THREE.MeshStandardMaterial({ color: '#38302c', roughness: 0.48, metalness: 0.62 })
    );
    stovePlate.position.y = h + 0.05;
    const burner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.38, 0.05, 20),
      new THREE.MeshStandardMaterial({ color: '#1f1a18', roughness: 0.4, metalness: 0.7 })
    );
    burner.position.y = h + 0.095;
    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.29, 20),
      new THREE.MeshBasicMaterial({ color: '#ff6d1f', side: THREE.DoubleSide })
    );
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = h + 0.125;
    root.add(stovePlate, burner, glowRing);
  } else if (type === 'sink') {
    // Gleaming white porcelain sink matching screenshot foreground!
    const sinkRim = new THREE.Mesh(new THREE.BoxGeometry(s * 0.94, 0.12, s * 0.94), whiteMat);
    sinkRim.position.y = h + 0.05;
    const basin = new THREE.Mesh(
      new THREE.BoxGeometry(s * 0.7, 0.05, s * 0.64),
      new THREE.MeshStandardMaterial({ color: '#7cc6e8', roughness: 0.18, metalness: 0.1 })
    );
    basin.position.set(0, h + 0.095, 0.05);
    // Arched gooseneck faucet
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, h + 0.1, -0.38),
      new THREE.Vector3(0, h + 0.62, -0.38),
      new THREE.Vector3(0, h + 0.72, -0.18),
      new THREE.Vector3(0, h + 0.56, -0.04),
    ]);
    const faucet = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 16, 0.055, 8, false), steelMat);
    root.add(sinkRim, basin, faucet);
  } else if (type === 'serve') {
    // Bright glowing serving hatch with animated chevron arrows
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(s * 0.92, 0.09, s * 0.92),
      new THREE.MeshStandardMaterial({
        color: '#f5b82e',
        emissive: '#d97706',
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    pad.position.y = h + 0.06;
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#fff3cd' });
    for (let i = -1; i <= 1; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.52), stripeMat);
      bar.position.set(i * 0.28, h + 0.115, 0);
      root.add(bar);
    }
    root.add(pad);
  } else if (type === 'trash') {
    const bin = new THREE.Mesh(
      new THREE.BoxGeometry(s * 0.72, 0.18, s * 0.72),
      new THREE.MeshStandardMaterial({ color: '#2b2626', roughness: 0.85 })
    );
    bin.position.y = h + 0.02;
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(s * 0.82, 0.08, s * 0.82),
      new THREE.MeshStandardMaterial({ color: '#706865', roughness: 0.45, metalness: 0.55 })
    );
    rim.position.y = h + 0.08;
    root.add(bin, rim);
  } else if (type === 'plate_rack') {
    const matPad = new THREE.Mesh(new THREE.BoxGeometry(s * 0.84, 0.06, s * 0.84), whiteMat);
    matPad.position.y = h + 0.04;
    root.add(matPad);
  } else if (type.startsWith('crate_')) {
    const crateColors: Record<
      string,
      { box: string; inner: string; ing: IngredientId; label: string; bg: string; fg: string }
    > = {
      crate_tomato: { box: '#b33227', inner: '#5e1712', ing: 'tomato', label: 'TOMATE', bg: '#b91c1c', fg: '#fff5f5' },
      crate_lettuce: { box: '#3b8c24', inner: '#1e4a12', ing: 'lettuce', label: 'LECHUGA', bg: '#3f9121', fg: '#f0fdf4' },
      crate_pasta: { box: '#c99322', inner: '#66490e', ing: 'pasta', label: 'PASTA', bg: '#eab308', fg: '#2b1704' },
      crate_meat: { box: '#822731', inner: '#421218', ing: 'meat', label: 'CARNE', bg: '#8f2230', fg: '#fff1f2' },
      crate_bun: { box: '#b57128', inner: '#5e3811', ing: 'bun', label: 'PAN', bg: '#c97a28', fg: '#fff8ee' },
    };
    const info = crateColors[type] || crateColors.crate_tomato;

    // Authentic open-top wooden produce crate with darker interior recess
    const crateRim = new THREE.Mesh(
      new THREE.BoxGeometry(s * 0.92, 0.14, s * 0.92),
      new THREE.MeshStandardMaterial({ color: info.box, roughness: 0.68 })
    );
    crateRim.position.y = h + 0.06;
    const crateInner = new THREE.Mesh(
      new THREE.BoxGeometry(s * 0.78, 0.05, s * 0.78),
      new THREE.MeshStandardMaterial({ color: info.inner, roughness: 0.9 })
    );
    crateInner.position.y = h + 0.125;
    root.add(crateRim, crateInner);

    // Rich cluster of 3 realistic miniature ingredients peeking out of the crate
    const offsets = [
      { x: -0.22, z: -0.18, ry: 0.4, sc: 1.04 },
      { x: 0.22, z: -0.14, ry: -0.6, sc: 1.0 },
      { x: 0, z: 0.14, ry: 1.1, sc: 1.12 },
    ];
    offsets.forEach((off, idx) => {
      const mini = createIngredientMesh(info.ing);
      mini.scale.setScalar(off.sc);
      mini.position.set(off.x, h + 0.14, off.z);
      mini.rotation.y = off.ry;
      if (info.ing === 'pasta') {
        mini.rotation.z = idx === 0 ? 0.55 : idx === 1 ? -0.52 : 0.28;
        mini.rotation.x = 0.35;
        mini.position.y = h + 0.2;
      }
      root.add(mini);
    });

    // Compact color-coded label cleanly positioned on the front rim so it never covers the 3D food or neighbor labels
    badgeSprite = makeTextSprite(info.label, info.bg, info.fg);
    badgeSprite.position.set(0, h + 0.26, 0.58);
    badgeSprite.scale.set(0.84, 0.21, 1);
    badgeSprite.renderOrder = 8;
    root.add(badgeSprite);
  }

  // Crisp world-space badge over key stations so players understand every zone immediately
  if (!badgeSprite) {
    if (type === 'serve') {
      badgeSprite = makeTextSprite('▼ ENTREGAR', '#f7b924', '#261306');
      badgeSprite.position.set(0, h + 1.12, 0);
      badgeSprite.scale.set(1.55, 0.44, 1);
      root.add(badgeSprite);
    } else if (type === 'plate_rack') {
      badgeSprite = makeTextSprite('PLATOS', '#fff4e3', '#2b160c');
      badgeSprite.position.set(0, h + 0.92, 0);
      badgeSprite.scale.set(1.05, 0.3, 1);
      root.add(badgeSprite);
    } else if (type === 'sink') {
      badgeSprite = makeTextSprite('LAVAR', '#7cc6e8', '#102430');
      badgeSprite.position.set(0, h + 1.15, 0);
      badgeSprite.scale.set(1.05, 0.3, 1);
      root.add(badgeSprite);
    } else if (type === 'trash') {
      badgeSprite = makeTextSprite('BASURA', '#5c5350', '#fff4e6');
      badgeSprite.position.set(0, h + 0.92, 0);
      badgeSprite.scale.set(1.05, 0.3, 1);
      root.add(badgeSprite);
    } else if (type === 'cutting_board') {
      badgeSprite = makeTextSprite('PICAR', '#a3e635', '#1a2e05');
      badgeSprite.position.set(0, h + 0.95, 0);
      badgeSprite.scale.set(0.95, 0.27, 1);
      root.add(badgeSprite);
    } else if (type === 'stove') {
      badgeSprite = makeTextSprite('OLLA', '#fb923c', '#2b1105');
      badgeSprite.position.set(0, h + 0.95, 0);
      badgeSprite.scale.set(0.92, 0.27, 1);
      root.add(badgeSprite);
    }
  }

  // Anchor for items resting on this station
  const itemAnchor = new THREE.Group();
  itemAnchor.position.set(0, h + 0.11, 0);
  root.add(itemAnchor);

  const extraGroup = new THREE.Group();
  extraGroup.position.set(0, h + 0.11, 0);
  root.add(extraGroup);

  // World-space floating progress bar wrapped in one billboard group so fill never clips behind background!
  const progressGroup = new THREE.Group();
  progressGroup.position.set(0, h + 1.18, 0);
  progressGroup.visible = false;
  const progressBarBg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.2),
    new THREE.MeshBasicMaterial({ color: '#1b0d06', side: THREE.DoubleSide, depthTest: false })
  );
  progressBarBg.renderOrder = 10;
  const progressBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.11),
    new THREE.MeshBasicMaterial({ color: '#4ade80', side: THREE.DoubleSide, depthTest: false })
  );
  progressBarFill.position.z = 0.02;
  progressBarFill.renderOrder = 11;
  progressGroup.add(progressBarBg, progressBarFill);
  root.add(progressGroup);

  // Fire flames group for burning pots
  const fireGroup = new THREE.Group();
  fireGroup.position.set(0, h + 0.35, 0);
  fireGroup.visible = false;
  const flameMatOuter = new THREE.MeshBasicMaterial({ color: '#ff521b', transparent: true, opacity: 0.9 });
  const flameMatInner = new THREE.MeshBasicMaterial({ color: '#ffe04a', transparent: true, opacity: 0.95 });
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.2 + i * 0.03, 0.7 + (i % 2) * 0.25, 7), i % 2 === 0 ? flameMatOuter : flameMatInner);
    f.position.set((i - 1.5) * 0.12, 0.22, ((i % 2) - 0.5) * 0.14);
    fireGroup.add(f);
  }
  root.add(fireGroup);

  return {
    root,
    itemAnchor,
    progressGroup,
    progressBarFill,
    fireGroup,
    extraGroup,
    badgeSprite,
    lastItemKey: '',
    lastExtraCount: -1,
  };
}
