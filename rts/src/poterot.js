// Foxholes on the ground: a low horseshoe berm per hole (dirt on soft ground, sandbag-coloured on asphalt/paving).
// The game logic lives in peli.js (_potero); this only draws peli.poterot.
import * as THREE from 'three';

export class Poterot {
  constructor(scene, peli, max = 400) {
    this.peli = peli; this.versio = -1;
    const g = new THREE.TorusGeometry(0.72, 0.2, 5, 9, Math.PI * 1.45);
    g.rotateX(-Math.PI / 2);                     // lie flat
    g.rotateY(Math.PI / 2 - Math.PI * 0.725);    // closed side toward +z (the way the soldier faces)
    g.scale(1, 0.75, 1);
    // lumpy: push vertices around by a position hash so it is not a perfect tube
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const h = Math.sin(p.getX(i) * 12.9898 + p.getY(i) * 78.233 + p.getZ(i) * 37.719) * 43758.5453;
      const k = 1 + ((h - Math.floor(h)) - 0.5) * 0.22;
      p.setXYZ(i, p.getX(i) * k, Math.max(0, p.getY(i) * k), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), max);
    this.mesh.count = 0; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this._M = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._c = new THREE.Color();
    this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
  }
  paivita() {
    const peli = this.peli;
    if ((peli.poteroVersio || 0) === this.versio) return;
    this.versio = peli.poteroVersio || 0;
    const n = Math.min(peli.poterot.length, this.mesh.instanceMatrix.count);
    for (let i = 0; i < n; i++) {
      const o = peli.poterot[i];
      this._q.setFromEuler(this._e.set(0, o.suunta, 0));
      this._M.compose(this._p.set(o.x, peli.k.korkeus(o.x, o.z) + 0.02, o.z), this._q, this._s);
      this.mesh.setMatrixAt(i, this._M);
      const v = 0.85 + (Math.abs(Math.sin(o.x * 3.1 + o.z * 1.7)) * 0.3);
      if (o.kova) this._c.setRGB(0.3 * v, 0.275 * v, 0.215 * v); else this._c.setRGB(0.25 * v, 0.2 * v, 0.14 * v);
      this.mesh.setColorAt(i, this._c);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}
