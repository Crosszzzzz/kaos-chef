import * as THREE from 'three';

function makeCanvas(w = 256, h = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface TextureBundle {
  woodCounter: THREE.CanvasTexture;
  woodDrawer: THREE.CanvasTexture;
  kitchenTile: THREE.CanvasTexture;
  terracottaRoof: THREE.CanvasTexture;
  meatballSkin: THREE.CanvasTexture;
  lavaFlow: THREE.CanvasTexture;
  bumpWood: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): TextureBundle {
  // 1. Warm oak wood counter top (matching screenshot rich amber wood!)
  const [wc, wctx] = makeCanvas(256, 256);
  wctx.fillStyle = '#c27b3a';
  wctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    const y = (i / 64) * 256;
    wctx.fillStyle = i % 2 === 0 ? 'rgba(92,46,16,0.16)' : 'rgba(245,190,120,0.11)';
    wctx.fillRect(0, y, 256, 3 + (i % 4));
  }
  // Subtle bevel seam border
  wctx.strokeStyle = 'rgba(65,28,10,0.55)';
  wctx.lineWidth = 10;
  wctx.strokeRect(5, 5, 246, 246);
  wctx.strokeStyle = 'rgba(255,214,158,0.28)';
  wctx.lineWidth = 3;
  wctx.strokeRect(12, 12, 232, 232);
  const woodCounter = new THREE.CanvasTexture(wc);
  woodCounter.colorSpace = THREE.SRGBColorSpace;
  woodCounter.anisotropy = maxAnisotropy;

  // 2. Wood drawer front
  const [dc, dctx] = makeCanvas(256, 256);
  dctx.fillStyle = '#9c5c26';
  dctx.fillRect(0, 0, 256, 256);
  dctx.fillStyle = '#844b1e';
  dctx.fillRect(18, 22, 220, 96);
  dctx.fillRect(18, 138, 220, 96);
  dctx.strokeStyle = '#53290e';
  dctx.lineWidth = 6;
  dctx.strokeRect(18, 22, 220, 96);
  dctx.strokeRect(18, 138, 220, 96);
  dctx.strokeStyle = 'rgba(255,205,140,0.25)';
  dctx.lineWidth = 3;
  dctx.strokeRect(24, 28, 208, 84);
  dctx.strokeRect(24, 144, 208, 84);
  const woodDrawer = new THREE.CanvasTexture(dc);
  woodDrawer.colorSpace = THREE.SRGBColorSpace;
  woodDrawer.anisotropy = maxAnisotropy;

  // 3. Wood bump map (linear)
  const [bc, bctx] = makeCanvas(128, 128);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    bctx.fillStyle = i % 2 === 0 ? '#686868' : '#969696';
    bctx.fillRect(0, (i / 40) * 128, 128, 2);
  }
  const bumpWood = new THREE.CanvasTexture(bc);
  bumpWood.wrapS = bumpWood.wrapT = THREE.RepeatWrapping;

  // 4. Warm bistro kitchen floor tile
  const [fc, fctx] = makeCanvas(256, 256);
  fctx.fillStyle = '#e8c499';
  fctx.fillRect(0, 0, 128, 128);
  fctx.fillRect(128, 128, 128, 128);
  fctx.fillStyle = '#d39f6b';
  fctx.fillRect(128, 0, 128, 128);
  fctx.fillRect(0, 128, 128, 128);
  fctx.strokeStyle = 'rgba(90,48,22,0.35)';
  fctx.lineWidth = 4;
  fctx.strokeRect(0, 0, 128, 128);
  fctx.strokeRect(128, 0, 128, 128);
  fctx.strokeRect(0, 128, 128, 128);
  fctx.strokeRect(128, 128, 128, 128);
  const kitchenTile = new THREE.CanvasTexture(fc);
  kitchenTile.colorSpace = THREE.SRGBColorSpace;
  kitchenTile.wrapS = kitchenTile.wrapT = THREE.RepeatWrapping;
  kitchenTile.anisotropy = maxAnisotropy;

  // 5. Terracotta roof brick texture
  const [tc, tctx] = makeCanvas(256, 256);
  tctx.fillStyle = '#5c2c1c';
  tctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const offset = row % 2 === 0 ? 0 : 24;
    for (let col = -1; col < 6; col++) {
      const shade = 115 + ((row * 17 + col * 31) % 35);
      tctx.fillStyle = `rgb(${shade}, ${Math.floor(shade * 0.48)}, ${Math.floor(shade * 0.34)})`;
      tctx.fillRect(col * 52 + offset + 3, row * 32 + 3, 46, 26);
    }
  }
  const terracottaRoof = new THREE.CanvasTexture(tc);
  terracottaRoof.colorSpace = THREE.SRGBColorSpace;
  terracottaRoof.wrapS = terracottaRoof.wrapT = THREE.RepeatWrapping;
  terracottaRoof.repeat.set(2, 2);

  // 6. Dimpled Meatball Boss skin (warm reddish-brown blotches matching screenshot)
  const [mc, mctx] = makeCanvas(256, 256);
  mctx.fillStyle = '#9c3e26';
  mctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 65; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 8 + (i % 16);
    mctx.fillStyle = i % 3 === 0 ? 'rgba(62,18,10,0.45)' : 'rgba(195,84,48,0.28)';
    mctx.beginPath();
    mctx.arc(x, y, r, 0, Math.PI * 2);
    mctx.fill();
  }
  const meatballSkin = new THREE.CanvasTexture(mc);
  meatballSkin.colorSpace = THREE.SRGBColorSpace;

  // 7. Glowing magma/lava texture for Levels 2 & 3
  const [lc, lctx] = makeCanvas(256, 256);
  const grad = lctx.createRadialGradient(128, 128, 20, 128, 128, 160);
  grad.addColorStop(0, '#ffae2b');
  grad.addColorStop(0.45, '#e84a14');
  grad.addColorStop(1, '#5e1406');
  lctx.fillStyle = grad;
  lctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 36; i++) {
    const x = (i * 61) % 256;
    const y = (i * 97) % 256;
    lctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,90,0.38)' : 'rgba(90,15,5,0.42)';
    lctx.beginPath();
    lctx.ellipse(x, y, 22 + (i % 14), 10 + (i % 8), i * 0.4, 0, Math.PI * 2);
    lctx.fill();
  }
  const lavaFlow = new THREE.CanvasTexture(lc);
  lavaFlow.colorSpace = THREE.SRGBColorSpace;
  lavaFlow.wrapS = lavaFlow.wrapT = THREE.RepeatWrapping;
  lavaFlow.repeat.set(3, 3);

  return {
    woodCounter,
    woodDrawer,
    kitchenTile,
    terracottaRoof,
    meatballSkin,
    lavaFlow,
    bumpWood,
    dispose: () => {
      woodCounter.dispose();
      woodDrawer.dispose();
      kitchenTile.dispose();
      terracottaRoof.dispose();
      meatballSkin.dispose();
      lavaFlow.dispose();
      bumpWood.dispose();
    },
  };
}
