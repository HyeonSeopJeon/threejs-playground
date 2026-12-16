import * as THREE from 'three';
import {
  BLOCK_MACHINING_FEATURES,
  HEAD_MACHINING_FEATURES,
  MachiningFeatureSpec,
  MachiningPartId,
} from './peTypes';

export class PEMachining3DView {
  public readonly root = new THREE.Group();

  private fixtureGroup = new THREE.Group();
  private blockGroup = new THREE.Group();
  private headGroup = new THREE.Group();
  private spindleGroup = new THREE.Group();
  private cutterSpinMesh!: THREE.Group;
  private toolpathLine: THREE.Line | null = null;
  private cuttingLight!: THREE.PointLight;

  private featureZones = new Map<string, THREE.Mesh[]>();
  private featureMarkers = new Map<string, THREE.Mesh>();

  private activePart: MachiningPartId = 'cylinder_block';
  private selectedFeatureId: string | null = 'blk_deck_mill';

  // Animated CAM toolpath playback state
  public isSimulating = false;
  private simSequence: string[] = [];
  private simStepIdx = 0;
  private simSegmentT = 0;
  private machinedCompletedIds = new Set<string>();

  private readonly roughCastMat = new THREE.MeshStandardMaterial({
    color: '#5a6370',
    roughness: 0.84,
    metalness: 0.35,
  });

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.buildCncFixtureTable();
    this.buildCylinderBlockModel();
    this.buildCylinderHeadModel();
    this.buildCncSpindleTool();

    this.root.add(this.blockGroup);
    this.root.add(this.headGroup);
    this.root.add(this.spindleGroup);

    this.setActivePart('cylinder_block');
  }

  private registerFeatureMesh(featureId: string, mesh: THREE.Mesh): void {
    mesh.userData.featureId = featureId;
    const list = this.featureZones.get(featureId) ?? [];
    list.push(mesh);
    this.featureZones.set(featureId, list);
  }

  private makeZoneMat(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: '#6e7987',
      roughness: 0.72,
      metalness: 0.48,
    });
  }

  private buildCncFixtureTable(): void {
    this.root.add(this.fixtureGroup);

    const tableMat = new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.55,
      metalness: 0.7,
    });
    const clampMat = new THREE.MeshStandardMaterial({
      color: '#d99326',
      roughness: 0.4,
      metalness: 0.5,
    });

    // Rotary 5-Axis CNC Trunnion Table Platen
    const platen = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.05, 0.24, 40), tableMat);
    platen.position.y = -1.24;
    platen.receiveShadow = true;
    this.fixtureGroup.add(platen);

    // T-Slot machined grooves
    for (const tz of [-1.2, -0.4, 0.4, 1.2]) {
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(4.6, 0.02, 0.08),
        new THREE.MeshBasicMaterial({ color: '#0d1218' }),
      );
      slot.position.set(0, -1.11, tz);
      this.fixtureGroup.add(slot);
    }

    // 4 Datum Reference Locating Clamps
    for (const cx of [-2.15, 2.15]) {
      for (const cz of [-0.72, 0.72]) {
        const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.24), clampMat);
        clamp.position.set(cx, -0.94, cz);
        clamp.castShadow = true;
        this.fixtureGroup.add(clamp);
      }
    }
  }

  private buildCylinderBlockModel(): void {
    this.blockGroup.position.y = 0.02;

    // Main A356-T6 Rough Cast Aluminum Body (4 cylinders along X: -1.44, -0.48, +0.48, +1.44)
    const upperBody = new THREE.Mesh(new THREE.BoxGeometry(3.96, 1.28, 1.44), this.roughCastMat);
    upperBody.position.y = 0.34;
    upperBody.castShadow = true;
    upperBody.receiveShadow = true;
    this.blockGroup.add(upperBody);

    const lowerSkirt = new THREE.Mesh(new THREE.BoxGeometry(4.02, 0.72, 1.66), this.roughCastMat);
    lowerSkirt.position.y = -0.66;
    lowerSkirt.castShadow = true;
    this.blockGroup.add(lowerSkirt);

    // BLK-M1: Top Deck Face Milling Surface
    const deckFace = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.06, 1.4), this.makeZoneMat());
    deckFace.position.y = 1.0;
    this.registerFeatureMesh('blk_deck_mill', deckFace);
    this.blockGroup.add(deckFace);

    // 4 Cylinder Bores: Rough Boring Outer Ring (BLK-M3) + Honed Inner Sleeve (BLK-M4)
    const cylX = [-1.44, -0.48, 0.48, 1.44];
    for (const cx of cylX) {
      const roughRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.41, 0.41, 1.24, 24, 1, true),
        this.makeZoneMat(),
      );
      roughRing.position.set(cx, 0.43, 0);
      (roughRing.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      this.registerFeatureMesh('blk_cyl_rough', roughRing);
      this.blockGroup.add(roughRing);

      const honeSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 1.22, 24),
        this.makeZoneMat(),
      );
      honeSleeve.position.set(cx, 0.44, 0);
      this.registerFeatureMesh('blk_cyl_hone', honeSleeve);
      this.blockGroup.add(honeSleeve);

      // Dark hollow cylinder center recessed slightly below deck
      const boreHole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.31, 0.31, 0.06, 22),
        new THREE.MeshBasicMaterial({ color: '#10151d' }),
      );
      boreHole.position.set(cx, 1.03, 0);
      this.blockGroup.add(boreHole);
    }

    // BLK-M2: 5 Lower Crankshaft Main Bearing Saddles (Line Boring Tunnel)
    const mainX = [-1.92, -0.96, 0, 0.96, 1.92];
    for (const mx of mainX) {
      const saddle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.22, 20),
        this.makeZoneMat(),
      );
      saddle.rotation.z = Math.PI / 2;
      saddle.position.set(mx, -0.74, 0);
      this.registerFeatureMesh('blk_main_bore', saddle);
      this.blockGroup.add(saddle);
    }
    const crankAxisBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 4.25, 16),
      this.makeZoneMat(),
    );
    crankAxisBar.rotation.z = Math.PI / 2;
    crankAxisBar.position.set(0, -0.74, 0);
    this.registerFeatureMesh('blk_main_bore', crankAxisBar);
    this.blockGroup.add(crankAxisBar);

    // BLK-M5: 10 Cylinder Head Bolt Bosses (M10 Tapping)
    for (const bx of [-1.72, -0.86, 0, 0.86, 1.72]) {
      for (const bz of [-0.56, 0.56]) {
        const boss = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085, 0.085, 0.1, 14),
          this.makeZoneMat(),
        );
        boss.position.set(bx, 1.04, bz);
        this.registerFeatureMesh('blk_bolt_tap', boss);
        this.blockGroup.add(boss);
      }
    }

    // BLK-M6: High-Pressure Side Main Oil Gallery Rail
    const oilGallery = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 3.85, 14),
      this.makeZoneMat(),
    );
    oilGallery.rotation.z = Math.PI / 2;
    oilGallery.position.set(0, -0.14, -0.76);
    this.registerFeatureMesh('blk_oil_gallery', oilGallery);
    this.blockGroup.add(oilGallery);

    this.addFeatureMarkers(BLOCK_MACHINING_FEATURES, this.blockGroup);
  }

  private buildCylinderHeadModel(): void {
    this.headGroup.position.y = 0.08;

    // Main AC4B Cast Aluminum 16V Cylinder Head Body
    const headBody = new THREE.Mesh(new THREE.BoxGeometry(3.96, 0.92, 1.56), this.roughCastMat);
    headBody.position.y = 0.06;
    headBody.castShadow = true;
    headBody.receiveShadow = true;
    this.headGroup.add(headBody);

    // HD-M1: Lower Combustion Deck Mating Surface
    const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(3.94, 0.08, 1.54), this.makeZoneMat());
    lowerDeck.position.y = -0.43;
    this.registerFeatureMesh('hd_deck_mill', lowerDeck);
    this.headGroup.add(lowerDeck);

    // HD-M2: 16 Valve Seats & Guides (4 valves per cylinder)
    const cylX = [-1.44, -0.48, 0.48, 1.44];
    for (const cx of cylX) {
      for (const vx of [-0.18, 0.18]) {
        for (const vz of [-0.28, 0.28]) {
          const guide = new THREE.Mesh(
            new THREE.CylinderGeometry(0.075, 0.11, 0.88, 14),
            this.makeZoneMat(),
          );
          guide.position.set(cx + vx, 0.06, vz);
          guide.rotation.x = vz < 0 ? 0.2 : -0.2;
          this.registerFeatureMesh('hd_valve_seat', guide);
          this.headGroup.add(guide);
        }
      }

      // HD-M5: Central Spark Plug & GDI Injector Tube Well
      const plugWell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.09, 0.88, 14),
        this.makeZoneMat(),
      );
      plugWell.position.set(cx, 0.2, 0);
      this.registerFeatureMesh('hd_plug_gdi', plugWell);
      this.headGroup.add(plugWell);
    }

    // HD-M3: DOHC Dual Camshaft Bearing Bridges & Line-Bored Journals
    for (const camZ of [-0.44, 0.44]) {
      const camTunnel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.13, 4.05, 16),
        this.makeZoneMat(),
      );
      camTunnel.rotation.z = Math.PI / 2;
      camTunnel.position.set(0, 0.62, camZ);
      this.registerFeatureMesh('hd_cam_bore', camTunnel);
      this.headGroup.add(camTunnel);

      for (const bx of [-1.85, -0.96, 0, 0.96, 1.85]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.34), this.makeZoneMat());
        cap.position.set(bx, 0.62, camZ);
        this.registerFeatureMesh('hd_cam_bore', cap);
        this.headGroup.add(cap);
      }
    }

    // HD-M4: Intake (-Z) & Exhaust (+Z) Manifold Port Flanges
    for (const fz of [-0.81, 0.81]) {
      const flange = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.48, 0.08), this.makeZoneMat());
      flange.position.set(0, 0.05, fz);
      this.registerFeatureMesh('hd_port_flange', flange);
      this.headGroup.add(flange);

      for (const cx of cylX) {
        const portHole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.15, 0.1, 14),
          new THREE.MeshBasicMaterial({ color: '#10151d' }),
        );
        portHole.rotation.x = Math.PI / 2;
        portHole.position.set(cx, 0.05, fz);
        this.headGroup.add(portHole);
      }
    }

    this.addFeatureMarkers(HEAD_MACHINING_FEATURES, this.headGroup);
  }

  private addFeatureMarkers(
    features: MachiningFeatureSpec[],
    parent: THREE.Group,
  ): void {
    for (const f of features) {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 16, 16),
        new THREE.MeshBasicMaterial({ color: '#f3c64f' }),
      );
      marker.position.set(...f.markerPos);
      marker.userData.featureId = f.id;
      parent.add(marker);
      this.featureMarkers.set(f.id, marker);
    }
  }

  private buildCncSpindleTool(): void {
    const housingMat = new THREE.MeshStandardMaterial({
      color: '#25303d',
      roughness: 0.42,
      metalness: 0.72,
    });
    const cutterMat = new THREE.MeshStandardMaterial({
      color: '#e5a93c',
      roughness: 0.22,
      metalness: 0.88,
    });

    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.72, 18), housingMat);
    head.position.y = 0.72;
    this.spindleGroup.add(head);

    this.cutterSpinMesh = new THREE.Group();
    this.spindleGroup.add(this.cutterSpinMesh);

    const arbor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.45, 14),
      new THREE.MeshStandardMaterial({ color: '#d4dfec', metalness: 0.92, roughness: 0.18 }),
    );
    arbor.position.y = 0.24;
    this.cutterSpinMesh.add(arbor);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.16, 8), cutterMat);
    tip.position.y = 0.05;
    this.cutterSpinMesh.add(tip);

    this.cuttingLight = new THREE.PointLight('#6ec8ff', 4.5, 4.5, 1.5);
    this.cuttingLight.position.y = 0.05;
    this.spindleGroup.add(this.cuttingLight);

    this.spindleGroup.visible = false;
  }

  public setActivePart(part: MachiningPartId): void {
    this.activePart = part;
    this.blockGroup.visible = part === 'cylinder_block';
    this.headGroup.visible = part === 'cylinder_head';
    this.stopToolpathSim();
    this.refreshVisualHighlights();
  }

  public getActivePart(): MachiningPartId {
    return this.activePart;
  }

  public setSelectedFeature(featureId: string | null): void {
    this.selectedFeatureId = featureId;
    this.rebuildToolpathLine(featureId);
    this.refreshVisualHighlights();
  }

  public setMachinedCompleted(ids: string[]): void {
    this.machinedCompletedIds = new Set(ids);
    this.refreshVisualHighlights();
  }

  public startToolpathSim(orderedFeatureIds: string[]): void {
    if (orderedFeatureIds.length === 0) return;
    this.simSequence = [...orderedFeatureIds];
    this.simStepIdx = 0;
    this.simSegmentT = 0;
    this.machinedCompletedIds.clear();
    this.isSimulating = true;
    this.spindleGroup.visible = true;
    this.setSelectedFeature(this.simSequence[0]);
  }

  public stopToolpathSim(): void {
    this.isSimulating = false;
    this.spindleGroup.visible = false;
  }

  private getFeatureSpec(id: string | null): MachiningFeatureSpec | undefined {
    if (!id) return undefined;
    return (
      BLOCK_MACHINING_FEATURES.find((f) => f.id === id) ??
      HEAD_MACHINING_FEATURES.find((f) => f.id === id)
    );
  }

  private rebuildToolpathLine(featureId: string | null): void {
    if (this.toolpathLine) {
      this.toolpathLine.parent?.remove(this.toolpathLine);
      this.toolpathLine.geometry.dispose();
      this.toolpathLine = null;
    }

    const spec = this.getFeatureSpec(featureId);
    if (!spec || spec.part !== this.activePart) return;

    const pts = spec.toolpathPoints.map((p) => new THREE.Vector3(...p));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: '#59c4ff',
      transparent: true,
      opacity: 0.9,
    });
    this.toolpathLine = new THREE.Line(geo, mat);
    const host = this.activePart === 'cylinder_block' ? this.blockGroup : this.headGroup;
    host.add(this.toolpathLine);
  }

  public refreshVisualHighlights(errorFeatureCodes: Set<string> = new Set()): void {
    const features =
      this.activePart === 'cylinder_block'
        ? BLOCK_MACHINING_FEATURES
        : HEAD_MACHINING_FEATURES;

    for (const f of features) {
      const isSelected = f.id === this.selectedFeatureId;
      const isMachined = this.machinedCompletedIds.has(f.id);
      const hasErr = errorFeatureCodes.has(f.code);

      const meshes = this.featureZones.get(f.id) ?? [];
      for (const m of meshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (hasErr) {
          mat.color.set('#d9534f');
          mat.emissive.set('#df4b40');
          mat.emissiveIntensity = 0.45;
          mat.roughness = 0.45;
          mat.metalness = 0.5;
        } else if (isSelected) {
          mat.color.set('#e5b44c');
          mat.emissive.set('#e5a93c');
          mat.emissiveIntensity = 0.35;
          mat.roughness = 0.25;
          mat.metalness = 0.85;
        } else if (isMachined) {
          // Bright mirror-honed / CNC milled aluminum & steel sheen!
          mat.color.set('#d9e4f0');
          mat.emissive.set('#2c6e49');
          mat.emissiveIntensity = 0.12;
          mat.roughness = 0.16;
          mat.metalness = 0.92;
        } else {
          mat.color.set('#6a7482');
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
          mat.roughness = 0.72;
          mat.metalness = 0.46;
        }
      }

      const marker = this.featureMarkers.get(f.id);
      if (marker) {
        const mm = marker.material as THREE.MeshBasicMaterial;
        mm.color.set(
          hasErr ? '#df4b40' : isSelected ? '#59c4ff' : isMachined ? '#58c47c' : '#f3c64f',
        );
        const s = isSelected ? 1.35 : 0.95;
        marker.scale.setScalar(s);
      }
    }
  }

  public pickFeatureFromRay(raycaster: THREE.Raycaster): string | null {
    const targetGroup =
      this.activePart === 'cylinder_block' ? this.blockGroup : this.headGroup;
    const hits = raycaster.intersectObjects(targetGroup.children, true);
    for (const hit of hits) {
      if (typeof hit.object.userData?.featureId === 'string') {
        return hit.object.userData.featureId;
      }
    }
    return null;
  }

  public update(
    dt: number,
    time: number,
    onStepChanged?: (featureId: string | null, finishedAll: boolean) => void,
  ): void {
    // Gentle pulse on selected feature marker
    if (this.selectedFeatureId) {
      const m = this.featureMarkers.get(this.selectedFeatureId);
      if (m) {
        const pulse = 1.25 + Math.sin(time * 7) * 0.2;
        m.scale.setScalar(pulse);
      }
    }

    if (!this.isSimulating || this.simSequence.length === 0) return;

    this.cutterSpinMesh.rotation.y += dt * 34;

    const currentId = this.simSequence[this.simStepIdx];
    const spec = this.getFeatureSpec(currentId);
    if (!spec || spec.toolpathPoints.length < 2) {
      this.stopToolpathSim();
      return;
    }

    const totalSegs = spec.toolpathPoints.length - 1;
    this.simSegmentT += dt * 2.1; // smooth crisp traverse speed

    if (this.simSegmentT >= totalSegs) {
      this.machinedCompletedIds.add(currentId);
      this.simStepIdx += 1;
      this.simSegmentT = 0;

      if (this.simStepIdx >= this.simSequence.length) {
        this.isSimulating = false;
        this.spindleGroup.visible = false;
        this.refreshVisualHighlights();
        onStepChanged?.(null, true);
        return;
      }

      const nextId = this.simSequence[this.simStepIdx];
      this.setSelectedFeature(nextId);
      onStepChanged?.(nextId, false);
      return;
    }

    const segIdx = Math.floor(this.simSegmentT);
    const localU = this.simSegmentT - segIdx;
    const pA = new THREE.Vector3(...spec.toolpathPoints[segIdx]);
    const pB = new THREE.Vector3(...spec.toolpathPoints[segIdx + 1]);
    const pos = pA.lerp(pB, localU);
    const yOffset = this.activePart === 'cylinder_block' ? 0.02 : 0.08;
    this.spindleGroup.position.set(pos.x, pos.y + yOffset, pos.z);
  }
}
