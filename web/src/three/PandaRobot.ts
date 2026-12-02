import * as THREE from 'three';
import type { RobotView, SceneGeometry } from '../api/client';

interface Visual {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

/** 直接显示 MuJoCo 的真实几何，不再在浏览器重复计算机器人运动学。 */
export class PandaRobot {
  readonly group = new THREE.Group();
  private readonly world = new THREE.Group();
  private readonly visuals = new Map<number, Visual>();
  private signature = '';
  private snap = true;

  constructor() {
    // 仿真为 Z 向上；只在世界根节点统一转换一次。
    this.world.rotation.x = -Math.PI / 2;
    this.group.add(this.world);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: 0xe7ecf2, roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.012;
    floor.receiveShadow = true;
    this.group.add(floor);
    const grid = new THREE.GridHelper(6, 60, 0xa8b7c8, 0xd0d9e3);
    grid.position.y = -0.01;
    grid.material.transparent = true;
    grid.material.opacity = 0.45;
    this.group.add(grid);
  }

  private makeGeometry(item: SceneGeometry): THREE.BufferGeometry {
    const [x = 0.01, y = x, z = x] = item.size;
    switch (item.type) {
      case 'mesh': {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(item.vertices ?? [], 3));
        geometry.setIndex(item.indices ?? []);
        geometry.computeVertexNormals();
        return geometry;
      }
      case 'box': return new THREE.BoxGeometry(x * 2, y * 2, z * 2);
      case 'sphere': return new THREE.SphereGeometry(x, 32, 20);
      case 'ellipsoid': return new THREE.SphereGeometry(1, 32, 20).scale(x, y, z);
      // MuJoCo 圆柱、胶囊轴线沿局部 Z，Three.js 默认沿 Y。
      case 'cylinder': return new THREE.CylinderGeometry(x, x, y * 2, 32).rotateX(Math.PI / 2);
      case 'capsule': return new THREE.CapsuleGeometry(x, y * 2, 10, 24).rotateX(Math.PI / 2);
      case 'plane': return new THREE.PlaneGeometry(x * 2, y * 2);
    }
  }

  private clearVisuals(): void {
    for (const { mesh } of this.visuals.values()) {
      this.world.remove(mesh);
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => material.dispose());
    }
    this.visuals.clear();
  }

  update(view: RobotView): void {
    if (view.scene && this.signature !== view.scene.signature) {
      this.clearVisuals();
      this.signature = view.scene.signature;
      for (const item of view.scene.geometries) {
        const [r = 0.7, g = 0.7, b = 0.7, a = 1] = item.rgba;
        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace),
          roughness: 0.48,
          metalness: 0.12,
          transparent: a < 1,
          opacity: a,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(this.makeGeometry(item), material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.visible = false;
        this.world.add(mesh);
        this.visuals.set(item.id, {
          mesh, position: new THREE.Vector3(), quaternion: new THREE.Quaternion(),
        });
      }
    }
    // reset 不插值，避免机器人从旧位置穿过桌面回到初始位置。
    this.snap = Boolean(view.scene);
    for (const pose of view.poses ?? []) {
      const visual = this.visuals.get(pose.id);
      if (!visual || ![...pose.position, ...pose.quaternion].every(Number.isFinite)) continue;
      visual.position.fromArray(pose.position);
      visual.quaternion.fromArray(pose.quaternion).normalize();
      if (this.snap || !visual.mesh.visible) {
        visual.mesh.position.copy(visual.position);
        visual.mesh.quaternion.copy(visual.quaternion);
      }
      visual.mesh.visible = true;
    }
  }

  /** 指数平滑只用于显示，不改变引擎的物理状态。 */
  tick(delta: number): void {
    const alpha = 1 - Math.exp(-Math.min(delta, 0.1) * 28);
    for (const visual of this.visuals.values()) {
      visual.mesh.position.lerp(visual.position, alpha);
      visual.mesh.quaternion.slerp(visual.quaternion, alpha);
    }
  }

  dispose(): void {
    this.clearVisuals();
    this.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });
  }
}
