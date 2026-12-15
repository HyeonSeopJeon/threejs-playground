import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const canvas = document.querySelector<HTMLCanvasElement>('#app');
if (!canvas) {
  throw new Error('Canvas element #app not found');
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#070b14');
scene.fog = new THREE.FogExp2('#070b14', 0.045);

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  100,
);
const initialCameraPosition = new THREE.Vector3(4.5, 2.8, 5.5);
camera.position.copy(initialCameraPosition);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 2.5;
controls.maxDistance = 18;
controls.maxPolarAngle = Math.PI * 0.48;
controls.target.set(0, 0.8, 0);
controls.update();

// Lights
const hemiLight = new THREE.HemisphereLight('#93c5fd', '#0f172a', 0.8);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight('#ffffff', 2.4);
keyLight.position.set(5, 8, 4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 25;
keyLight.shadow.camera.left = -6;
keyLight.shadow.camera.right = 6;
keyLight.shadow.camera.top = 6;
keyLight.shadow.camera.bottom = -6;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const rimLight = new THREE.PointLight('#38bdf8', 8, 16, 1.5);
rimLight.position.set(-4, 2.5, -3);
scene.add(rimLight);

const warmLight = new THREE.PointLight('#f472b6', 6, 14, 1.5);
warmLight.position.set(3.5, 1.8, -3.5);
scene.add(warmLight);

// Ground
const groundGeometry = new THREE.CircleGeometry(18, 64);
const groundMaterial = new THREE.MeshStandardMaterial({
  color: '#0b1220',
  roughness: 0.45,
  metalness: 0.25,
});
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(24, 24, '#1e293b', '#0f172a');
grid.position.y = 0.005;
scene.add(grid);

// Centerpiece TorusKnot
const knotGeometry = new THREE.TorusKnotGeometry(1.05, 0.32, 220, 36);
const knotMaterial = new THREE.MeshStandardMaterial({
  color: '#38bdf8',
  roughness: 0.18,
  metalness: 0.82,
});
const knot = new THREE.Mesh(knotGeometry, knotMaterial);
knot.position.set(0, 1.55, 0);
knot.castShadow = true;
knot.receiveShadow = true;
scene.add(knot);

// Orbiting satellites
const satellitesGroup = new THREE.Group();
satellitesGroup.position.copy(knot.position);
scene.add(satellitesGroup);

const satelliteColors = ['#38bdf8', '#a78bfa', '#f472b6'];
const satelliteGeometry = new THREE.IcosahedronGeometry(0.18, 1);
const satellites = satelliteColors.map((hex, index) => {
  const material = new THREE.MeshStandardMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.5,
  });
  const mesh = new THREE.Mesh(satelliteGeometry, material);
  mesh.castShadow = true;
  const angle = (index / satelliteColors.length) * Math.PI * 2;
  mesh.position.set(Math.cos(angle) * 2.4, Math.sin(angle * 2) * 0.35, Math.sin(angle) * 2.4);
  satellitesGroup.add(mesh);
  return mesh;
});

// Background particles
const starCount = 450;
const starPositions = new Float32Array(starCount * 3);
for (let i = 0; i < starCount; i++) {
  const radius = 8 + Math.random() * 18;
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
  starPositions[i * 3 + 1] = Math.abs(radius * Math.cos(phi)) + 0.5;
  starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
}
const starsGeometry = new THREE.BufferGeometry();
starsGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const starsMaterial = new THREE.PointsMaterial({
  color: '#cbd5e1',
  size: 0.05,
  transparent: true,
  opacity: 0.7,
});
const stars = new THREE.Points(starsGeometry, starsMaterial);
scene.add(stars);

// UI Controls
let isAnimating = true;
let elapsedPausedOffset = 0;

const toggleRotationBtn = document.querySelector<HTMLButtonElement>('#toggle-rotation');
const toggleWireframeBtn = document.querySelector<HTMLButtonElement>('#toggle-wireframe');
const resetCameraBtn = document.querySelector<HTMLButtonElement>('#reset-camera');

toggleRotationBtn?.addEventListener('click', () => {
  isAnimating = !isAnimating;
  toggleRotationBtn.textContent = isAnimating ? 'Pause' : 'Resume';
});

toggleWireframeBtn?.addEventListener('click', () => {
  knotMaterial.wireframe = !knotMaterial.wireframe;
  satellites.forEach((sat) => {
    (sat.material as THREE.MeshStandardMaterial).wireframe = knotMaterial.wireframe;
  });
  toggleWireframeBtn.textContent = knotMaterial.wireframe ? 'Solid' : 'Wireframe';
});

resetCameraBtn?.addEventListener('click', () => {
  camera.position.copy(initialCameraPosition);
  controls.target.set(0, 0.8, 0);
  controls.update();
});

// Resize handler
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// Animation loop
const clock = new THREE.Clock();
let lastTime = 0;

function animate() {
  requestAnimationFrame(animate);

  const now = clock.getElapsedTime();
  const delta = now - lastTime;
  lastTime = now;

  if (isAnimating) {
    elapsedPausedOffset += delta;
    knot.rotation.x = elapsedPausedOffset * 0.35;
    knot.rotation.y = elapsedPausedOffset * 0.55;
    knot.position.y = 1.55 + Math.sin(elapsedPausedOffset * 1.4) * 0.12;

    satellitesGroup.rotation.y = elapsedPausedOffset * 0.65;
    satellitesGroup.rotation.z = Math.sin(elapsedPausedOffset * 0.4) * 0.15;
    satellites.forEach((sat, index) => {
      sat.rotation.x += delta * (0.8 + index * 0.2);
      sat.rotation.y += delta * (1.0 + index * 0.2);
    });

    stars.rotation.y = elapsedPausedOffset * 0.02;
  }

  controls.update();
  renderer.render(scene, camera);
}

animate();
