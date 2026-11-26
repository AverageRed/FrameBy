import * as THREE from "three";
import type { Scene3D, SceneObject } from "./types";
import type { StageAnchor } from "./scene3d-stage";

export type StagePass = "shaded" | "depth" | "normal";

export function createWebGLStage() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const sphere = new THREE.SphereGeometry(0.5, 24, 16);
  const rod = new THREE.CylinderGeometry(1, 1, 1, 12);
  const floor = new THREE.PlaneGeometry(32, 32);
  const normal = new THREE.MeshNormalMaterial();
  const depth = new THREE.ShaderMaterial({
    vertexShader: `
      varying float cameraDepth;
      void main() {
        vec4 positionView = modelViewMatrix * vec4(position, 1.);
        cameraDepth = -positionView.z;
        gl_Position = projectionMatrix * positionView;
      }
    `,
    fragmentShader: `
      varying float cameraDepth;
      void main() {
        float gray = 1. - clamp((cameraDepth - 1.5) / 26.5, 0., 1.);
        gl_FragColor = vec4(vec3(gray), 1.);
      }
    `,
  });
  const grid = new THREE.GridHelper(32, 32, 0x665f82, 0x3f3d57);
  const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x242336, roughness: 0.9 });
  const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 74);
  const light = new THREE.DirectionalLight(0xffe2cf, 3);
  light.position.set(-7, 11, -5);

  function buildObject(object: SceneObject, material: THREE.Material) {
    const group = new THREE.Group();
    group.position.set(-object.x, object.y, object.z);
    group.rotation.set((object.pose?.lean ?? 0) * Math.PI / 180, -(object.pose?.rotY ?? 0) * Math.PI / 180, 0, "YXZ");
    const { w, h, d } = object;
    const mesh = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const part = new THREE.Mesh(geometry, material);
      part.position.set(x, y, z);
      part.scale.set(sx, sy, sz);
      group.add(part);
      return part;
    };
    const limb = (x: number, y: number, dx: number, dy: number, dz: number, thickness: number) => {
      const direction = new THREE.Vector3(dx, dy, dz);
      const part = mesh(rod, x + dx / 2, y + dy / 2, dz / 2, thickness, direction.length(), thickness);
      part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    };
    if (object.shape === "person") {
      mesh(box, 0, h * 0.62, 0, w * 0.56, h * 0.32, d * 0.55);
      mesh(sphere, 0, h * 0.9, 0, w * 0.42, h * 0.22, d * 0.55);
      const spread = Math.sin((object.pose?.legSpread ?? 10) * Math.PI / 180) * h * 0.23;
      for (const side of [-1, 1]) {
        const arm = ((side < 0 ? object.pose?.armL : object.pose?.armR) ?? 15) * Math.PI / 180;
        limb(side * w * 0.33, h * 0.77, side * Math.sin(arm) * h * 0.34, -Math.cos(arm) * h * 0.34, Math.sin(arm) * 0.18, w * 0.072);
        limb(side * w * 0.17, h * 0.46, side * spread, -h * 0.45, 0, w * 0.09);
      }
    } else {
      mesh(object.shape === "sphere" ? sphere : box, 0, h / 2, 0, w, h, d);
    }
    return group;
  }

  function draw(canvas: HTMLCanvasElement, saved: Scene3D, pass: StagePass, selected: number): StageAnchor[] {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(pass === "shaded" ? 0x171625 : 0);
    const materials: THREE.Material[] = [];
    const renderedObjects: THREE.Group[] = [];
    if (pass === "shaded") {
      scene.add(light, new THREE.HemisphereLight(0xccccff, 0x888077, 2.1), grid);
      grid.position.y = 0.003;
    } else {
      scene.overrideMaterial = pass === "depth" ? depth : normal;
    }
    const plane = new THREE.Mesh(floor, floorMaterial);
    plane.rotation.x = -Math.PI / 2;
    scene.add(plane);
    for (const [index, object] of saved.objects.entries()) {
      const material = new THREE.MeshStandardMaterial({
        color: object.color, roughness: 0.72,
        emissive: index === selected ? 0x312054 : 0x000000,
      });
      materials.push(material);
      const group = buildObject(object, material);
      scene.add(group);
      renderedObjects.push(group);
    }

    const { width, height } = canvas;
    const c = saved.camera;
    const target = new THREE.Vector3(-(c.targetX ?? 0), c.targetY ?? 1.1, c.targetZ ?? 0);
    const yaw = THREE.MathUtils.degToRad(c.yaw);
    const pitch = THREE.MathUtils.degToRad(c.pitch);
    camera.position.copy(target).add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(c.distance));
    camera.fov = c.fov;
    camera.aspect = width / height;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height, false);
    renderer.render(scene, camera);
    canvas.getContext("2d")!.drawImage(renderer.domElement, 0, 0, width, height);
    const anchors = renderedObjects.flatMap((group, index) => {
      const object = saved.objects[index];
      const center = new THREE.Vector3(0, object.h / 2, 0).applyMatrix4(group.matrixWorld);
      const distance = -center.clone().applyMatrix4(camera.matrixWorldInverse).z;
      if (distance < 0.3) return [];
      const projected = center.project(camera);
      const scale = height / (2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * distance);
      return [{ x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2,
        depth: distance, scale, index, r: Math.max(13, Math.max(object.h, object.w) * scale * 0.48) }];
    });
    for (const material of materials) material.dispose();
    return anchors;
  }

  return {
    draw,
    dispose() {
      for (const resource of [box, sphere, rod, floor, normal, depth, floorMaterial, grid.geometry, grid.material]) resource.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
