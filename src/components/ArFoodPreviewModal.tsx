import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { X, RotateCcw, Eye, Sparkles, Info } from 'lucide-react';
import type { ArDishType, MenuItem } from '../types/index.ts';

interface ArFoodPreviewModalProps {
  item: MenuItem | null;
  onClose: () => void;
  onAddToCart: (item: MenuItem) => void;
}

function buildProceduralDish(type: ArDishType): THREE.Group {
  const root = new THREE.Group();

  // Ceramic artisanal plate shared base
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xfaf7f2,
    roughness: 0.25,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd6cfc2,
    roughness: 0.35,
    metalness: 0.1,
  });
  const plateBase = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 1.85, 0.14, 48), plateMat);
  plateBase.position.y = -0.15;
  plateBase.receiveShadow = true;
  root.add(plateBase);

  const plateRim = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.08, 16, 48), rimMat);
  plateRim.rotation.x = Math.PI / 2;
  plateRim.position.y = -0.08;
  root.add(plateRim);

  if (type === 'pizza') {
    const crustMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.72 });
    const sauceMat = new THREE.MeshStandardMaterial({ color: 0xc83222, roughness: 0.5 });
    const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xf6de97, roughness: 0.42 });
    const basilMat = new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.55 });

    const dough = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.72, 0.1, 48), crustMat);
    dough.position.y = -0.02;
    root.add(dough);

    const crustRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.14, 16, 48), crustMat);
    crustRing.rotation.x = Math.PI / 2;
    crustRing.position.y = 0.04;
    root.add(crustRing);

    const sauce = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.02, 48), sauceMat);
    sauce.position.y = 0.04;
    root.add(sauce);

    const cheese = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.44, 0.03, 48), cheeseMat);
    cheese.position.y = 0.06;
    root.add(cheese);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? 0.88 : 0.48;
      const mozz = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 14), cheeseMat);
      mozz.scale.set(1.2, 0.35, 1.1);
      mozz.position.set(Math.cos(ang) * r, 0.09, Math.sin(ang) * r);
      root.add(mozz);

      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), basilMat);
      leaf.scale.set(1.4, 0.15, 0.7);
      leaf.rotation.y = ang + 0.5;
      leaf.position.set(Math.cos(ang + 0.3) * (r * 0.85), 0.11, Math.sin(ang + 0.3) * (r * 0.85));
      root.add(leaf);
    }
  } else if (type === 'burger') {
    const bunMat = new THREE.MeshStandardMaterial({ color: 0xd6893c, roughness: 0.62 });
    const pattyMat = new THREE.MeshStandardMaterial({ color: 0x4b2b1d, roughness: 0.82 });
    const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xf4b41a, roughness: 0.38 });
    const lettuceMat = new THREE.MeshStandardMaterial({ color: 0x4ea832, roughness: 0.6 });
    const tomatoMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.45 });
    const seedMat = new THREE.MeshStandardMaterial({ color: 0xfff3d1, roughness: 0.5 });

    const bottomBun = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.98, 0.28, 36), bunMat);
    bottomBun.position.y = 0.06;
    root.add(bottomBun);

    const lettuce = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.28, 10, 28), lettuceMat);
    lettuce.rotation.x = Math.PI / 2;
    lettuce.scale.set(1.12, 1.12, 0.32);
    lettuce.position.y = 0.24;
    root.add(lettuce);

    const patty = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.08, 0.3, 36), pattyMat);
    patty.position.y = 0.44;
    root.add(patty);

    const cheese = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.07, 1.72), cheeseMat);
    cheese.position.y = 0.62;
    cheese.rotation.y = Math.PI / 5;
    root.add(cheese);

    const tomato = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.1, 32), tomatoMat);
    tomato.position.y = 0.72;
    root.add(tomato);

    const topBun = new THREE.Mesh(
      new THREE.SphereGeometry(1.06, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      bunMat
    );
    topBun.scale.set(1, 0.72, 1);
    topBun.position.y = 0.77;
    root.add(topBun);

    for (let i = 0; i < 14; i++) {
      const phi = 0.35 + (i % 3) * 0.22;
      const theta = (i / 14) * Math.PI * 2;
      const seed = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), seedMat);
      seed.scale.set(1.4, 0.6, 0.8);
      seed.position.set(
        Math.sin(phi) * Math.cos(theta) * 1.04,
        0.77 + Math.cos(phi) * 0.74,
        Math.sin(phi) * Math.sin(theta) * 1.04
      );
      root.add(seed);
    }
  } else if (type === 'dosa') {
    const dosaMat = new THREE.MeshStandardMaterial({ color: 0xc9822c, roughness: 0.58, side: THREE.DoubleSide });
    const chutneyWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.5 });
    const chutneyRedMat = new THREE.MeshStandardMaterial({ color: 0xd94b27, roughness: 0.45 });
    const sambarMat = new THREE.MeshStandardMaterial({ color: 0xb55317, roughness: 0.35 });
    const katoriMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.22, metalness: 0.75 });

    const coneGeo = new THREE.ConeGeometry(0.62, 2.55, 36, 1, true);
    const dosaCone = new THREE.Mesh(coneGeo, dosaMat);
    dosaCone.rotation.z = Math.PI / 2.25;
    dosaCone.rotation.y = 0.25;
    dosaCone.position.set(-0.15, 0.36, -0.2);
    root.add(dosaCone);

    const katoris = [
      { x: 1.0, z: 0.85, fill: chutneyWhiteMat },
      { x: 0.15, z: 1.15, fill: chutneyRedMat },
      { x: -0.75, z: 0.95, fill: sambarMat },
    ];
    for (const k of katoris) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.26, 28), katoriMat);
      cup.position.set(k.x, 0.06, k.z);
      root.add(cup);
      const content = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 24), k.fill);
      content.position.set(k.x, 0.17, k.z);
      root.add(content);
    }
  } else if (type === 'biryani') {
    const potMat = new THREE.MeshStandardMaterial({ color: 0x8f4224, roughness: 0.65 });
    const riceMat = new THREE.MeshStandardMaterial({ color: 0xf7e6b7, roughness: 0.78 });
    const saffronMat = new THREE.MeshStandardMaterial({ color: 0xea6a15, roughness: 0.68 });
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x2f853c, roughness: 0.6 });

    const handi = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.05, 0.78, 40), potMat);
    handi.position.y = 0.3;
    root.add(handi);

    const riceMound = new THREE.Mesh(
      new THREE.SphereGeometry(1.26, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      riceMat
    );
    riceMound.scale.set(1, 0.5, 1);
    riceMound.position.y = 0.62;
    root.add(riceMound);

    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const rad = 0.28 + (i % 4) * 0.22;
      const grain = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.045, 0.12, 6, 8),
        i % 3 === 0 ? saffronMat : mintMat
      );
      grain.rotation.set(Math.PI / 2, ang, 0.4);
      grain.position.set(Math.cos(ang) * rad, 1.04 - rad * 0.22, Math.sin(ang) * rad);
      root.add(grain);
    }
  } else {
    // Healthy harvest bowl
    const bowlMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.35 });
    const quinoaMat = new THREE.MeshStandardMaterial({ color: 0xe9d8b4, roughness: 0.8 });
    const avocadoMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.45 });
    const salmonOrPaneerMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });
    const greensMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 });

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 0.92, 0.68, 40), bowlMat);
    bowl.position.y = 0.25;
    root.add(bowl);

    const baseFill = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.32, 0.1, 36), quinoaMat);
    baseFill.position.y = 0.54;
    root.add(baseFill);

    for (let i = 0; i < 5; i++) {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.28), salmonOrPaneerMat);
      cube.position.set(-0.55 + (i % 3) * 0.3, 0.66, -0.35 + Math.floor(i / 3) * 0.35);
      cube.rotation.y = i * 0.4;
      root.add(cube);

      const avo = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), avocadoMat);
      avo.scale.set(1.3, 0.35, 0.7);
      avo.position.set(0.42 + (i % 2) * 0.22, 0.65, -0.45 + i * 0.22);
      avo.rotation.y = 0.5;
      root.add(avo);

      const green = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), greensMat);
      green.scale.set(1.2, 0.3, 1);
      green.position.set(-0.35 + i * 0.2, 0.64, 0.48);
      root.add(green);
    }
  }

  return root;
}

export function ArFoodPreviewModal({ item, onClose, onAddToCart }: ArFoodPreviewModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [arSupported, setArSupported] = useState<boolean | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const autoRotateRef = useRef(true);
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    if (!item) return;
    setWebglError(null);

    if (typeof navigator !== 'undefined' && 'xr' in navigator && navigator.xr) {
      navigator.xr
        .isSessionSupported('immersive-ar')
        .then((supported) => setArSupported(supported))
        .catch(() => setArSupported(false));
    } else {
      setArSupported(false);
    }

    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
      if (!gl) {
        setWebglError('WebGL hardware context is unavailable in this browser. Showing dish photo fallback.');
        return;
      }

      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 300);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();

      const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 50);
      camera.position.set(0, 2.5, 4.4);

      const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.1);
      keyLight.position.set(3.5, 5, 3);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xffcfb3, 0.9);
      rimLight.position.set(-4, 2, -3);
      scene.add(rimLight);

      const dishGroup = buildProceduralDish(item.arModelType || 'bowl');
      scene.add(dishGroup);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.minDistance = 2.6;
      controls.maxDistance = 6.8;
      controls.maxPolarAngle = Math.PI / 2.05;
      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 1.4;
      controlsRef.current = controls;

      const resizeObserver = new ResizeObserver((entries) => {
        if (!renderer) return;
        for (const entry of entries) {
          const w = Math.max(1, entry.contentRect.width);
          const h = Math.max(1, entry.contentRect.height);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      });
      resizeObserver.observe(container);

      let rafId = 0;
      const animate = () => {
        rafId = requestAnimationFrame(animate);
        controls.update();
        renderer?.render(scene, camera);
      };
      animate();

      return () => {
        cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        controls.dispose();
        controlsRef.current = null;
        dishGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        });
        envRT.dispose();
        pmrem.dispose();
        renderer?.dispose();
        if (renderer?.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    } catch {
      setWebglError('3D WebGL viewport failed to initialize. Showing dish photo fallback.');
      renderer?.dispose();
    }
  }, [item?.id]);

  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`3D Dish Preview for ${item.name}`}
    >
      <div className="w-full max-w-2xl bg-[#FAF7F2] dark:bg-[#141416] border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Interactive 3D & WebXR Portion Preview
            </p>
            <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{item.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
            aria-label="Close 3D preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative h-80 sm:h-96 bg-gradient-to-b from-[#F2ECE1] to-[#E6DDD0] dark:from-zinc-900 dark:to-zinc-950">
          {webglError ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
              <img
                src={item.imageUrl}
                alt={item.name}
                className="h-48 w-72 object-cover rounded-xl border border-zinc-300 dark:border-zinc-700"
              />
              <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-md">{webglError}</p>
            </div>
          ) : (
            <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          )}

          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <span className="px-2.5 py-1 rounded-lg bg-zinc-900/80 text-white text-[11px] backdrop-blur-xs">
              Drag to orbit 360° · Scroll to zoom · Portion: {item.portionSize}
            </span>
            <button
              type="button"
              onClick={() => setAutoRotate((r) => !r)}
              className="pointer-events-auto px-2.5 py-1 rounded-lg bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              {autoRotate ? 'Pause Spin' : 'Auto Spin'}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                ₹{item.price} · {item.calories} kcal · {item.proteinG}g protein
              </p>
              <p className="text-zinc-500 dark:text-zinc-400">
                WebXR AR Status:{' '}
                {arSupported
                  ? 'Supported on this device'
                  : 'Camera AR unsupported on desktop/sandbox — 3D Orbit Viewer active'}
              </p>
            </div>
            <button
              type="button"
              disabled={!item.isAvailable}
              onClick={() => {
                onAddToCart(item);
                onClose();
              }}
              className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:bg-zinc-300 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              Add Portion to Bag
            </button>
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-start gap-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-orange-600" />
            Procedural 3D plating model visualizes approximate serving layout and portion size; actual kitchen presentation may vary.
          </p>
        </div>
      </div>
    </div>
  );
}
