import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { CONFIG } from './config.js';
import { drawSampleImage, drawBlackboard } from './sampleImage.js';

const MM = 0.001; // 3Dモデルの単位はメートル（F-21）

function box(wM, hM, dM, color) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(wM, hM, dM),
    new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1 }),
  );
  return m;
}

function texturedPlane(wM, hM, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveMap: tex,
    map: tex,
    roughness: 1,
    metalness: 0,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), mat);
}

/**
 * 検証用の板を作る（単位：メートル）。
 *  placement 'stand': 原点＝床。板の水平中央が x=0、板の下端が y=設置高さ。前面は +Z。細い脚つき。
 *  placement 'wall' : 原点＝板の中心。背面が z=0（壁に付く面）、前面は +Z。脚なし。
 */
export function buildPanel({ model, installHeightMm, placement, blackboard }) {
  const P = CONFIG.panelA;
  const W = model.widthMm * MM;
  const H = model.heightMm * MM;
  const D = model.depthMm * MM;
  const root = new THREE.Group();
  root.name = `led-${placement}`;

  const body = box(W, H, D, P.bodyColor);
  const display = texturedPlane(W, H, drawSampleImage(model));
  const faceZ = D / 2 + P.displayInsetMm * MM;
  display.position.z = faceZ;
  const panel = new THREE.Group();
  panel.add(body, display);

  if (placement === 'stand') {
    const bottom = installHeightMm * MM;
    panel.position.set(0, bottom + H / 2, 0);
    root.add(panel);
    const legT = P.legThicknessMm * MM;
    const footL = P.footLengthMm * MM;
    const footT = P.footThicknessMm * MM;
    for (const sx of [-1, 1]) {
      const x = sx * (W / 2 - P.legInsetMm * MM);
      const leg = box(legT, bottom, legT, P.legColor);
      leg.position.set(x, bottom / 2, 0);
      const foot = box(legT, footT, footL, P.legColor);
      foot.position.set(x, footT / 2, 0);
      root.add(leg, foot);
    }
  } else {
    panel.position.set(0, 0, D / 2); // 背面を z=0 に
    root.add(panel);
  }

  if (blackboard) {
    const B = P.blackboard;
    const bw = B.widthMm * MM;
    const bh = B.heightMm * MM;
    const plate = texturedPlane(bw, bh, drawBlackboard(model, installHeightMm));
    const x = W / 2 + B.gapMm * MM + bw / 2;
    if (placement === 'stand') {
      const y = B.heightFromFloorMm * MM + bh / 2;
      plate.position.set(x, y, 0.02);
      const pole = box(P.legThicknessMm * MM, B.heightFromFloorMm * MM, P.legThicknessMm * MM, P.legColor);
      pole.position.set(x, (B.heightFromFloorMm * MM) / 2, 0);
      root.add(pole);
    } else {
      plate.position.set(x, -H / 2 + bh / 2, 0.02);
    }
    root.add(plate);
  }
  return root;
}

/** シーンを .glb にして Blob で返す（model-viewer の src に渡す）。 */
export async function exportGlb(object) {
  const scene = new THREE.Scene();
  scene.add(object);
  const exporter = new GLTFExporter();
  const buf = await exporter.parseAsync(scene, { binary: true });
  return new Blob([buf], { type: 'model/gltf-binary' });
}
