import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PandaRobot } from './PandaRobot';

export function createLabScene(mount: HTMLDivElement) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeaf0f5);
  scene.fog = new THREE.Fog(0xeaf0f5, 7, 18);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 40);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  mount.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xe8f3ff, 0xa6a19a, 2.2));
  const keyLight = new THREE.DirectionalLight(0xfff4e5, 3.2);
  keyLight.position.set(3, 5, 2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = keyLight.shadow.camera.bottom = -3;
  keyLight.shadow.camera.right = keyLight.shadow.camera.top = 3;
  keyLight.shadow.camera.near = 0.1;
  keyLight.shadow.camera.far = 12;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.bias = -0.0001;
  keyLight.target.position.set(-0.15, 0.75, 0);
  scene.add(keyLight, keyLight.target);

  // 地面和真实仿真几何均由 PandaRobot 管理。
  const robot = new PandaRobot();
  scene.add(robot.group);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.6;
  controls.maxDistance = 7;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  controls.minTargetRadius = 0;
  controls.maxTargetRadius = 2;
  controls.cursor.set(-0.15, 0.75, 0);
  controls.screenSpacePanning = false;

  const keepAboveGround = () => {
    controls.target.y = Math.max(0.1, controls.target.y);
    camera.position.y = Math.max(0.12, camera.position.y);
  };
  controls.addEventListener('change', keepAboveGround);
  const resetCamera = () => {
    controls.reset();
    controls.target.set(-0.15, 0.75, 0);
    camera.position.set(1.8, 1.65, 2);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
  };
  resetCamera();
  controls.saveState();

  const resize = () => {
    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  resize();

  const clock = new THREE.Clock();
  let disposed = false;
  let frame = 0;
  const animate = () => {
    if (disposed) return;
    frame = requestAnimationFrame(animate);
    robot.tick(Math.min(clock.getDelta(), 0.1));
    controls.update();
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(animate);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    controls.removeEventListener('change', keepAboveGround);
    controls.dispose();
    clock.stop();
    robot.dispose();
    keyLight.shadow.dispose();
    scene.clear();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
  return { robot, resetCamera, dispose };
}
