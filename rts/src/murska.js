// Broken-building geometry: irregular slabs, angular blocks and bent rebar (unit size, scaled per instance).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const h = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const geo = (kolmiot) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(kolmiot.flat(2), 3));
  g.computeVertexNormals();   // non-indexed: hard edges
  return g;
};

/** A snapped floor / wall panel: jagged seven-sided outline, uneven top. */
export function laattaGeo() {
  const N = 7, yla = [], ala = [];
  for (let i = 0; i < N; i++) {
    const a = (i + (h(i) - 0.5) * 0.7) / N * Math.PI * 2, r = 0.4 + h(i + 9) * 0.34;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    yla.push([x, 0.22 + h(i + 21) * 0.55, z]);
    ala.push([x * (0.75 + h(i + 33) * 0.3), -0.5 + h(i + 41) * 0.2, z * (0.75 + h(i + 47) * 0.3)]);
  }
  const k = [], ky = [0, 0.55, 0], ka = [0, -0.5, 0];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    k.push([ky, yla[j], yla[i]], [ka, ala[i], ala[j]], [yla[i], yla[j], ala[j]], [yla[i], ala[j], ala[i]]);
  }
  return geo(k);
}

/** A lump of concrete or brickwork: a box with every corner knocked somewhere else. */
export function lohkareGeo() {
  const kulma = [];
  for (let i = 0; i < 8; i++) {
    const s = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
    kulma.push(s.map((v, a) => v * (0.22 + h(i * 3 + a + 60) * 0.45)));
  }
  const k = [];
  for (const [a, b, c, d] of [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]) {
    k.push([kulma[a], kulma[b], kulma[c]], [kulma[a], kulma[c], kulma[d]]);
  }
  return geo(k);
}

/** Bent reinforcement steel sticking out of the pile (about 1.6 long at scale 1). */
export function rautaGeo() {
  const osa = (ax, ay, az, bx, by, bz) => {
    const a = new THREE.Vector3(ax, ay, az), d = new THREE.Vector3(bx, by, bz).sub(a), L = d.length();
    const g = new THREE.BoxGeometry(0.035, L, 0.035);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(a.x + d.x * L / 2, a.y + d.y * L / 2, a.z + d.z * L / 2);
    return g;
  };
  return mergeGeometries([osa(0, 0, 0, 0.08, 0.7, 0), osa(0.08, 0.7, 0, 0.38, 1.1, 0.1), osa(0.38, 1.1, 0.1, 0.85, 1.12, 0.05),
    osa(0.25, 0, 0.2, 0.2, 0.55, 0.28), osa(0.2, 0.55, 0.28, -0.15, 0.9, 0.5)]);
}

/** A burnt-out tree, one unit tall: a broken trunk and a few bare limbs, no crown. */
export function hiilipuuGeo() {
  const oksa = (a, b, r0, r1) => {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), L = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, 5, 1);
    g.translate(0, L / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(p.x, p.y, p.z);
    return g;
  };
  return mergeGeometries([
    oksa([0, 0, 0], [0.012, 0.52, 0], 0.034, 0.022), oksa([0.012, 0.52, 0], [-0.015, 0.86, 0.012], 0.022, 0.009),
    oksa([0.005, 0.34, 0], [0.17, 0.5, 0.05], 0.013, 0.005), oksa([0.012, 0.47, 0], [-0.19, 0.64, -0.03], 0.013, 0.004),
    oksa([0.01, 0.56, 0], [0.08, 0.77, -0.14], 0.011, 0.004), oksa([0, 0.66, 0.004], [-0.07, 0.83, 0.15], 0.01, 0.003),
    oksa([-0.005, 0.74, 0.008], [0.12, 0.9, 0.03], 0.008, 0.002), oksa([0.1, 0.45, 0.03], [0.14, 0.62, 0.1], 0.006, 0.002),
    oksa([-0.12, 0.58, -0.02], [-0.16, 0.73, -0.1], 0.006, 0.002),
  ]);
}
