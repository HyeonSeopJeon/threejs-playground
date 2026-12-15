import * as THREE from 'three';

export interface FactoryTextures {
  floor: THREE.CanvasTexture;
  hazard: THREE.CanvasTexture;
  conveyor: THREE.CanvasTexture;
  brushedSteel: THREE.CanvasTexture;
  corrugatedWall: THREE.CanvasTexture;
}

export function createFactoryTextures(): FactoryTextures {
  return {
    floor: makeConcreteFloorTexture(),
    hazard: makeHazardStripeTexture(),
    conveyor: makeConveyorBeltTexture(),
    brushedSteel: makeBrushedSteelTexture(),
    corrugatedWall: makeCorrugatedWallTexture(),
  };
}

function makeConcreteFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Base worn concrete slab tone
  ctx.fillStyle = '#252b33';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle aggregate & grime speckles
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const v = 26 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 9}, 0.28)`;
    ctx.fillRect(x, y, 3, 3);
  }

  // Oil stain patches
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = 24 + Math.random() * 65;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(10, 12, 15, 0.36)');
    g.addColorStop(1, 'rgba(10, 12, 15, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expansion slab joints
  ctx.strokeStyle = 'rgba(12, 15, 19, 0.65)';
  ctx.lineWidth = 3;
  const step = 256;
  for (let p = 0; p <= 1024; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e0a334';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#14171c';
  for (let i = -256; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 0);
    ctx.lineTo(i - 96, 256);
    ctx.lineTo(i - 128, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle scuff wear
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  for (let i = 0; i < 350; i++) {
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 4, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeConveyorBeltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1a1f26';
  ctx.fillRect(0, 0, 256, 128);

  // Rubber cleat ribs
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = '#28303b';
    ctx.fillRect(x, 6, 10, 116);
    ctx.fillStyle = '#101419';
    ctx.fillRect(x + 10, 6, 4, 116);
  }

  // Side guide tracks
  ctx.fillStyle = '#384352';
  ctx.fillRect(0, 0, 256, 7);
  ctx.fillRect(0, 121, 256, 7);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrushedSteelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#687382';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const shade = 95 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 14})`;
    ctx.fillRect(0, y, 256, 1);
  }

  // Panel rivets & seam
  ctx.strokeStyle = 'rgba(20, 25, 32, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, 250, 250);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCorrugatedWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  for (let x = 0; x < 256; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#1c232d');
    g.addColorStop(0.5, '#2b3544');
    g.addColorStop(1, '#161b23');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
