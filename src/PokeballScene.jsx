import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export default function PokeballScene() {
  const containerRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let disposed = false;
    let frameId;
    let mixer;
    let model;
    let animatedRoot;
    let renderer;
    let isHovered = false;
    let hoverScale = 1;
    let previousTime = performance.now();
    const hoverTarget = container.parentElement || container;
    const handlePointerEnter = () => { isHovered = true; };
    const handlePointerLeave = () => {
      isHovered = false;
      previousTime = performance.now();
    };

    try {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      container.appendChild(renderer.domElement);
      hoverTarget.addEventListener("pointerenter", handlePointerEnter);
      hoverTarget.addEventListener("pointerleave", handlePointerLeave);

      scene.add(new THREE.HemisphereLight(0xfff4e5, 0x66505a, 2.2));

      const keyLight = new THREE.DirectionalLight(0xffffff, 3.2);
      keyLight.position.set(4, 8, 6);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xff7164, 1.4);
      fillLight.position.set(-6, 3, -4);
      scene.add(fillLight);

      const resize = () => {
        const { width, height } = container.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };

      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
      resize();

      new GLTFLoader().load(
        "/models/pokeball-stay.glb",
        (gltf) => {
          if (disposed) return;

          model = gltf.scene;
          const floor = model.getObjectByName("Dark_studio_floor");
          if (floor) floor.removeFromParent();

          model.traverse((object) => {
            if (object.name.toLowerCase().includes("path_controller")) {
              object.scale.multiplyScalar(1.5);
            }
            if (object.isMesh) {
              object.castShadow = true;
              object.receiveShadow = true;
            }
          });

          const bounds = new THREE.Box3().setFromObject(model);
          const center = bounds.getCenter(new THREE.Vector3());
          const size = bounds.getSize(new THREE.Vector3());
          model.position.sub(center);
          animatedRoot = new THREE.Group();
          animatedRoot.add(model);
          model.traverse((object) => {
            if (object.name.toLowerCase().includes("path_controller")) {
              object.scale.multiplyScalar(1.2);
            }
          });
          scene.add(animatedRoot);

          const maxDimension = Math.max(size.x, size.y, size.z);
          const distance = (maxDimension * 0.7) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
          camera.position.set(0, distance * 0.65, distance);
          camera.lookAt(0, 0, 0);

          if (gltf.animations.length) {
            mixer = new THREE.AnimationMixer(model);
            gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
          }
        },
        undefined,
        (loadError) => {
          if (disposed) return;
          console.error("Не удалось загрузить 3D-модель:", loadError);
          setError("Не удалось загрузить 3D-модель.");
        }
      );

      const animate = () => {
        frameId = window.requestAnimationFrame(animate);
        const currentTime = performance.now();
        const delta = Math.min((currentTime - previousTime) / 1000, 0.05);
        if (mixer) mixer.update(delta);
        if (animatedRoot) {
          const targetScale = isHovered ? 1.08 : 1;
          hoverScale += (targetScale - hoverScale) * (1 - Math.exp(-delta * 8));
          animatedRoot.scale.setScalar(hoverScale);
        }
        previousTime = currentTime;
        renderer.render(scene, camera);
      };
      animate();

      return () => {
        disposed = true;
        window.cancelAnimationFrame(frameId);
        resizeObserver.disconnect();
        hoverTarget.removeEventListener("pointerenter", handlePointerEnter);
        hoverTarget.removeEventListener("pointerleave", handlePointerLeave);
        if (model) {
          model.traverse((object) => {
            if (!object.isMesh) return;
            object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material) => material.dispose());
          });
        }
        renderer.dispose();
        renderer.domElement.remove();
      };
    } catch (sceneError) {
      console.error("Не удалось создать 3D-сцену:", sceneError);
      setError("3D-сцена недоступна в этом браузере.");
      return () => {
        disposed = true;
        hoverTarget.removeEventListener("pointerenter", handlePointerEnter);
        hoverTarget.removeEventListener("pointerleave", handlePointerLeave);
        if (renderer) {
          renderer.dispose();
          renderer.domElement.remove();
        }
      };
    }
  }, []);

  return (
    <a className="hero-scene" href="#stays" ref={containerRef} aria-label="Перейти к разделу «Найди свой покебол»">
      {error && <span className="hero-scene-error">{error}</span>}
    </a>
  );
}
