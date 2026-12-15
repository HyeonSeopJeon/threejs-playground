import * as THREE from 'three';

interface ParticleEntry {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  color: THREE.Color;
}

export class IndustrialParticles {
  private pool: ParticleEntry[] = [];
  private geometry: THREE.BufferGeometry;
  private positions: Float32Array;
  private colors: Float32Array;
  private points: THREE.Points;
  private readonly maxCount = 320;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(this.maxCount * 3);
    this.colors = new Float32Array(this.maxCount * 3);

    for (let i = 0; i < this.maxCount; i++) {
      this.pool.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        gravity: 9.8,
        color: new THREE.Color('#ffaa33'),
      });
      this.positions[i * 3 + 1] = -100;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.13,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.points = new THREE.Points(this.geometry, material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  public emitWeldingSparks(origin: THREE.Vector3, count = 8): void {
    let spawned = 0;
    for (const p of this.pool) {
      if (p.active) continue;
      p.active = true;
      p.pos.copy(origin);
      p.vel.set(
        (Math.random() - 0.5) * 4.8,
        1.2 + Math.random() * 3.4,
        (Math.random() - 0.5) * 4.8,
      );
      p.life = 0;
      p.maxLife = 0.25 + Math.random() * 0.35;
      p.gravity = 12.5;
      p.color.setHex(Math.random() > 0.3 ? 0xffb347 : 0xfff1c1);
      spawned++;
      if (spawned >= count) break;
    }
  }

  public emitOverheatSteam(origin: THREE.Vector3, count = 3): void {
    let spawned = 0;
    for (const p of this.pool) {
      if (p.active) continue;
      p.active = true;
      p.pos.set(
        origin.x + (Math.random() - 0.5) * 0.9,
        origin.y,
        origin.z + (Math.random() - 0.5) * 0.9,
      );
      p.vel.set(
        (Math.random() - 0.5) * 0.9,
        1.6 + Math.random() * 1.6,
        (Math.random() - 0.5) * 0.9,
      );
      p.life = 0;
      p.maxLife = 0.7 + Math.random() * 0.6;
      p.gravity = -0.4; // rises upward
      p.color.setHex(Math.random() > 0.4 ? 0xd96b43 : 0x9aa5b4);
      spawned++;
      if (spawned >= count) break;
    }
  }

  public emitDispatchBurst(origin: THREE.Vector3): void {
    let spawned = 0;
    for (const p of this.pool) {
      if (p.active) continue;
      p.active = true;
      p.pos.copy(origin);
      p.vel.set(
        (Math.random() - 0.5) * 5.5,
        2.5 + Math.random() * 4.0,
        (Math.random() - 0.5) * 5.5,
      );
      p.life = 0;
      p.maxLife = 0.5 + Math.random() * 0.4;
      p.gravity = 8.5;
      p.color.setHex(0x6be896);
      spawned++;
      if (spawned >= 26) break;
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.maxCount; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.positions[i * 3 + 1] = -100;
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.04) {
        p.pos.y = 0.04;
        p.vel.y *= -0.35;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }

      const fade = 1 - p.life / p.maxLife;
      this.positions[i * 3] = p.pos.x;
      this.positions[i * 3 + 1] = p.pos.y;
      this.positions[i * 3 + 2] = p.pos.z;

      this.colors[i * 3] = p.color.r * fade;
      this.colors[i * 3 + 1] = p.color.g * fade;
      this.colors[i * 3 + 2] = p.color.b * fade;
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
