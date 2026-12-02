import * as THREE from 'three';
import {
  createFeatureWallTexture,
  createServerRackFaceTexture,
  createWainscotTexture,
} from './assetLoader.js';

export function buildInteriorArchitecture(theme) {
  const group = new THREE.Group();
  const style = theme.id || 'warm-wood';
  const isCyber = style === 'cyber-lab' || style === 'cozy-night';
  const isNature = style === 'nature-glasshouse' || style === 'matcha-meadow';
  const isBauhaus = style === 'bauhaus-gallery';

  const primaryMat = new THREE.MeshStandardMaterial({
    color: isCyber ? '#273654' : isNature ? '#7ea372' : isBauhaus ? '#262626' : '#c68f59',
    roughness: isCyber ? 0.35 : 0.56,
    metalness: isCyber ? 0.55 : 0.04,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: isCyber ? '#151e30' : isNature ? '#58784e' : isBauhaus ? '#e5e2da' : '#8c5d38',
    roughness: isCyber ? 0.38 : 0.55,
    metalness: isCyber ? 0.45 : 0.04,
  });

  const accentColor = isCyber ? '#38bdf8' : isNature ? '#86efac' : isBauhaus ? '#2563eb' : '#ffd89b';

  // 1. Single-Draw-Call Feature Wall Texture (replaces 43 shadow-casting slats!)
  const featTex = createFeatureWallTexture(style);
  const featureWall = new THREE.Mesh(
    new THREE.PlaneGeometry(8.9, 3.85),
    new THREE.MeshStandardMaterial({ map: featTex, roughness: isCyber ? 0.45 : 0.72 })
  );
  featureWall.position.set(0.2, 2.02, -4.87);
  featureWall.receiveShadow = true;
  group.add(featureWall);

  // 2. Single-Draw-Call Wainscot Panels on Left Wall & Back Left
  const wainscotTex = createWainscotTexture(style);
  const leftWainscot = new THREE.Mesh(
    new THREE.PlaneGeometry(10.0, 1.1),
    new THREE.MeshStandardMaterial({ map: wainscotTex, roughness: 0.65 })
  );
  leftWainscot.rotation.y = Math.PI / 2;
  leftWainscot.position.set(-6.61, 0.62, 0);
  leftWainscot.receiveShadow = true;
  group.add(leftWainscot);

  const wainscotRailLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 10.1), secondaryMat);
  wainscotRailLeft.position.set(-6.58, 1.2, 0);
  group.add(wainscotRailLeft);

  // 3. Studio Entrance Doorway Nook (Right Back Wall)
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 2.75, 0.16), secondaryMat);
  doorFrame.position.set(5.55, 1.4, -4.88);
  group.add(doorFrame);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.58, 0.18), primaryMat);
  doorPanel.position.set(5.55, 1.35, -4.86);
  group.add(doorPanel);

  const doorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 1.25),
    new THREE.MeshStandardMaterial({
      color: isCyber ? '#38bdf8' : '#cfe8ff',
      roughness: 0.2,
      emissive: isCyber ? '#0ea5e9' : '#fff3d6',
      emissiveIntensity: isCyber ? 0.45 : 0.18,
    })
  );
  doorGlass.position.set(5.55, 1.72, -4.76);
  group.add(doorGlass);

  const doorHandle = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 12, 12),
    new THREE.MeshStandardMaterial({ color: '#e5a94c', roughness: 0.28, metalness: 0.7 })
  );
  doorHandle.position.set(5.06, 1.25, -4.74);
  group.add(doorHandle);

  // Floating Wall Shelf on Back-Left
  const wallShelf = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.36), secondaryMat);
  wallShelf.position.set(-5.35, 1.24, -4.74);
  group.add(wallShelf);

  // 4. Ceiling Trim & Flanking Pergola Beams with Spotlights
  const crownBack = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.18, 0.36), secondaryMat);
  crownBack.position.set(0, 4.1, -4.92);
  group.add(crownBack);

  const crownLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 10.4), secondaryMat);
  crownLeft.position.set(-6.68, 4.1, 0);
  group.add(crownLeft);

  [-4.1, 4.4].forEach((bx) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 1.35), secondaryMat);
    beam.position.set(bx, 4.02, -4.25);
    group.add(beam);

    const spotHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.4, metalness: 0.6 })
    );
    spotHousing.position.set(bx, 3.86, -3.75);
    group.add(spotHousing);

    const spotBulb = new THREE.Mesh(
      new THREE.CircleGeometry(0.085, 12),
      new THREE.MeshBasicMaterial({ color: accentColor })
    );
    spotBulb.rotation.x = Math.PI / 2;
    spotBulb.position.set(bx, 3.76, -3.75);
    group.add(spotBulb);
  });

  if (isNature) {
    const leafMat = new THREE.MeshStandardMaterial({ color: '#3c9d6e', roughness: 0.72 });
    [-4.1, -2.5, 2.8, 4.4].forEach((vx, idx) => {
      for (let d = 0; d < 3; d++) {
        const vineLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.14 - d * 0.02, 10, 8), leafMat);
        vineLeaf.position.set(vx + (d % 2 ? 0.08 : -0.06), 3.85 - d * 0.24, -4.7 + (idx % 2) * 0.12);
        group.add(vineLeaf);
      }
    });
  }

  // 5. Exterior Window Flower Box & Stylized Garden Trees
  const flowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 3.5), secondaryMat);
  flowerBox.position.set(-7.05, 1.15, -0.1);
  group.add(flowerBox);

  const bushMat = new THREE.MeshStandardMaterial({
    color: isCyber ? '#0ea5e9' : '#4ea871',
    roughness: 0.78,
  });
  for (let i = 0; i < 6; i++) {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), bushMat);
    bush.position.set(-7.05, 1.38, -1.4 + i * 0.52);
    group.add(bush);
  }

  [
    { x: -8.3, z: -1.4, s: 1.1 },
    { x: -8.7, z: 0.2, s: 1.35 },
  ].forEach((tr) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * tr.s, 0.2 * tr.s, 1.8 * tr.s, 8), secondaryMat);
    trunk.position.set(tr.x, 0.9 * tr.s, tr.z);
    group.add(trunk);

    const crown1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.85 * tr.s, 12, 10),
      new THREE.MeshStandardMaterial({ color: isCyber ? '#1d4ed8' : '#4ea871', roughness: 0.8 })
    );
    crown1.position.set(tr.x, 2.1 * tr.s, tr.z);
    group.add(crown1);
  });

  // 6. Raised Executive Platform
  const bossDeck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.09, 5.8), secondaryMat);
  bossDeck.position.set(-4.55, 0.045, 0.85);
  bossDeck.receiveShadow = true;
  group.add(bossDeck);

  const bossDeckGlow = new THREE.Mesh(
    new THREE.BoxGeometry(3.84, 0.025, 5.84),
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: isCyber ? 0.7 : 0.45 })
  );
  bossDeckGlow.position.set(-4.55, 0.015, 0.85);
  group.add(bossDeckGlow);

  // 7. Single-Box Textured AI Server Rack + Floor Data Conduits
  const rackTex = createServerRackFaceTexture(isCyber);
  const rackSideMat = new THREE.MeshStandardMaterial({ color: '#1e2433', roughness: 0.38, metalness: 0.5 });
  const rackFrontMat = new THREE.MeshStandardMaterial({ map: rackTex, roughness: 0.32 });
  const serverRack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.58, 0.62), [
    rackSideMat,
    rackSideMat,
    rackSideMat,
    rackSideMat,
    rackFrontMat,
    rackSideMat,
  ]);
  serverRack.position.set(4.55, 0.79, 0.65);
  serverRack.rotation.y = -0.35;
  serverRack.castShadow = true;
  group.add(serverRack);

  const conduitMat = new THREE.MeshBasicMaterial({
    color: isCyber ? '#38bdf8' : isNature ? '#3c9d6e' : '#6366f1',
    transparent: true,
    opacity: isCyber ? 0.55 : 0.28,
  });
  [-2.9, 0.2, 3.3].forEach((wx) => {
    const lineToWall = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 3.6), conduitMat);
    lineToWall.rotation.x = -Math.PI / 2;
    lineToWall.position.set(wx, 0.022, -2.7);
    group.add(lineToWall);
  });
  const busLine = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.06), conduitMat);
  busLine.rotation.x = -Math.PI / 2;
  busLine.position.set(0.2, 0.022, 0.75);
  group.add(busLine);

  group.userData = { serverRack };
  return group;
}
