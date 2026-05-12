import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BodyId, CelestialData, moonData, PlanetData, PlanetId, planets, sunData } from "./solarData";

export type SceneMode = "overview" | "detail";

interface SceneOptions {
  onPlanetSelect: (id: BodyId) => void;
  onPlanetHover: (body: CelestialData | null) => void;
}

interface PlanetObject {
  data: PlanetData;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  label: HTMLDivElement;
  angle: number;
  orbitRadius: number;
  visualRadius: number;
}

const AU_SCALE = 6.2;
const EARTH_RADIUS_KM = 6371;
const ORBIT_COLOR = 0x5e728b;
const INITIAL_ANGLES: Record<PlanetId, number> = {
  mercury: 0.15,
  venus: 1.82,
  earth: 3.62,
  mars: 5.28,
  jupiter: 0.76,
  saturn: 2.96,
  uranus: 4.18,
  neptune: 2.18,
};
const REAL_TEXTURES: Record<PlanetId, string> = {
  mercury: "/textures/mercury.jpg",
  venus: "/textures/venus.jpg",
  earth: "/models/realistic-earth/albedo-diffuse.jpg",
  mars: "/textures/mars_8k.jpg",
  jupiter: "/textures/jupiter.jpg",
  saturn: "/textures/saturn.jpg",
  uranus: "/textures/uranus.jpg",
  neptune: "/textures/neptune.jpg",
};

export class SolarSystemScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly gltfLoader = new GLTFLoader();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly clock = new THREE.Clock();
  private readonly options: SceneOptions;
  private readonly overviewGroup = new THREE.Group();
  private readonly detailGroup = new THREE.Group();
  private readonly planetObjects: PlanetObject[] = [];
  private readonly labelLayer: HTMLElement | null;
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly earthSurfaceMaterials = new Set<THREE.ShaderMaterial>();
  private animationFrame = 0;
  private elapsedDays = 0;
  private playing = true;
  private timeScale = 1;
  private labelsVisible = true;
  private selectedPlanetId: BodyId | null = null;
  private overviewSunMesh: THREE.Mesh | null = null;
  private detailPlanetRoot: THREE.Group | null = null;
  private detailPlanetMesh: THREE.Mesh | null = null;
  private detailRing: THREE.Object3D | null = null;
  private detailCloudMesh: THREE.Mesh | null = null;
  private detailSunUniforms: { time: { value: number } } | null = null;
  private detailSunCoronaPlanes: THREE.Mesh[] = [];
  private detailSunLimbFlames: THREE.Mesh[] = [];
  private earthSystemRoot: THREE.Group | null = null;
  private earthSystemEarthMesh: THREE.Mesh | null = null;
  private earthSystemMoonMesh: THREE.Mesh | null = null;
  private moonOrbitAngle = 0;
  private habitableZone: THREE.Mesh | null = null;

  constructor(canvas: HTMLCanvasElement, options: SceneOptions) {
    this.canvas = canvas;
    this.options = options;
    this.labelLayer = document.getElementById("planet-label-layer");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030611);
    this.scene.fog = new THREE.FogExp2(0x030611, 0.004);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
    this.camera.position.set(0, 86, 154);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.panSpeed = 1.15;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 240;
    this.controls.target.set(0, 0, 0);
    this.configureOverviewControls();

    this.scene.add(this.overviewGroup);
    this.scene.add(this.detailGroup);
    this.detailGroup.visible = false;

    this.createLights();
    this.createStars();
    this.createSolarSystem();
    this.attachEvents();
    this.resize();
  }

  start() {
    this.animate();
  }

  dispose() {
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener("resize", this.resize);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("click", this.handleClick);
    this.controls.dispose();
    this.renderer.dispose();
    this.textures.forEach((texture) => texture.dispose());
    this.planetObjects.forEach((planet) => planet.label.remove());
  }

  setSelectedPlanet(id: BodyId | null) {
    this.selectedPlanetId = id;
    if (id) {
      if (id === "earth-system") {
        this.enterEarthMoonSystemMode();
        return;
      }
      if (id === "sun") {
        this.enterSunDetailMode();
        return;
      }
      if (id === "moon") {
        this.enterMoonDetailMode();
        return;
      }
      const planet = planets.find((item) => item.id === id);
      if (planet) {
        this.enterDetailMode(planet);
      }
      return;
    }
    this.enterOverviewMode();
  }

  setTimeScale(value: number) {
    this.timeScale = value;
  }

  setPlaying(value: boolean) {
    this.playing = value;
  }

  setLabelsVisible(value: boolean) {
    this.labelsVisible = value;
    this.planetObjects.forEach((planet) => {
      planet.label.style.display = value && !this.selectedPlanetId ? "block" : "none";
    });
  }

  setHabitableZoneVisible(value: boolean) {
    if (this.habitableZone) {
      this.habitableZone.visible = value && !this.selectedPlanetId;
    }
  }

  private createLights() {
    const ambient = new THREE.AmbientLight(0x97a5c8, 0.22);
    this.scene.add(ambient);

    const sunLight = new THREE.PointLight(0xffefcf, 900, 450, 1.5);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    this.overviewGroup.add(sunLight);

    const detailLight = new THREE.DirectionalLight(0xffffff, 2.2);
    detailLight.position.set(5, 4, 7);
    this.detailGroup.add(detailLight);
    this.detailGroup.add(new THREE.AmbientLight(0x9bb7ff, 0.35));
  }

  private createStars() {
    const geometry = new THREE.BufferGeometry();
    const count = 2600;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i += 1) {
      const radius = 280 + Math.random() * 180;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      color.setHSL(0.58 + Math.random() * 0.12, 0.45, 0.72 + Math.random() * 0.25);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.7,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geometry, material));
  }

  private createSolarSystem() {
    const sunTexture = this.createSunTexture();
    const sunRadius = 0.52;
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(sunRadius, 96, 96),
      new THREE.MeshBasicMaterial({ map: sunTexture, color: 0xffd28a }),
    );
    sun.userData = { body: sunData };
    this.overviewGroup.add(sun);

    const sunGlow = new THREE.Mesh(
      new THREE.SphereGeometry(sunRadius * 1.8, 64, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffa329,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.overviewGroup.add(sunGlow);

    const sunHitArea = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.95, sunRadius * 1.9), 32, 32),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    sunHitArea.userData = { body: sunData };
    this.overviewSunMesh = sunHitArea;
    this.overviewGroup.add(sunHitArea);

    this.habitableZone = new THREE.Mesh(
      new THREE.RingGeometry(0.95 * AU_SCALE, 1.72 * AU_SCALE, 128),
      new THREE.MeshBasicMaterial({
        color: 0x42d392,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.habitableZone.rotation.x = -Math.PI / 2;
    this.overviewGroup.add(this.habitableZone);

    planets.forEach((planet) => {
      const orbitRadius = planet.distanceAu * AU_SCALE;
      const orbit = this.createOrbit(orbitRadius);
      this.overviewGroup.add(orbit);

      const pivot = new THREE.Group();
      pivot.rotation.y = INITIAL_ANGLES[planet.id];
      const visualRadius = this.getOverviewRadius(planet);
      const mesh = this.createPlanetMesh(planet, visualRadius, 64, false);
      mesh.position.x = orbitRadius;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { planet };
      pivot.add(mesh);

      if (planet.id === "saturn") {
        const ring = this.createSaturnRing(visualRadius);
        mesh.add(ring);
      }

      const label = document.createElement("div");
      label.className = "planet-label";
      label.textContent = planet.name;
      this.labelLayer?.appendChild(label);

      this.overviewGroup.add(pivot);
      this.planetObjects.push({
        data: planet,
        pivot,
        mesh,
        label,
        angle: INITIAL_ANGLES[planet.id],
        orbitRadius,
        visualRadius,
      });
    });
  }

  private createOrbit(radius: number) {
    const points = [];
    for (let i = 0; i <= 256; i += 1) {
      const angle = (i / 256) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
      color: ORBIT_COLOR,
      transparent: true,
      opacity: 0.34,
    });
    return new THREE.LineLoop(geometry, material);
  }

  private createPlanetMesh(planet: PlanetData, radius: number, segments: number, detail: boolean) {
    if (detail && planet.id === "earth") {
      return this.createRealisticEarthModelProxy(radius, segments);
    }
    const texture = this.getPlanetTexture(planet, detail);
    const roughness = planet.id === "earth" ? 0.78 : planet.id === "venus" ? 0.93 : 0.88;
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness,
      metalness: 0,
      emissive: new THREE.Color(planet.colorB),
      emissiveIntensity: planet.id === "venus" ? 0.035 : 0.008,
    });

    if (detail && planet.id !== "jupiter" && planet.id !== "saturn" && planet.id !== "uranus" && planet.id !== "neptune") {
      material.bumpMap = this.createReliefTexture(planet);
      material.bumpScale = planet.id === "earth" ? 0.035 : planet.id === "venus" ? 0.015 : 0.055;
    }

    return new THREE.Mesh(new THREE.SphereGeometry(radius, segments, segments), material);
  }

  private createRealisticEarthModelProxy(radius: number, segments: number) {
    const proxy = new THREE.Mesh(
      new THREE.SphereGeometry(radius, segments, segments),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      }),
    );
    proxy.name = "earth-click-proxy";
    proxy.userData = { body: planets.find((planet) => planet.id === "earth")! };
    this.loadRealisticEarthModel(proxy, radius);
    return proxy;
  }

  private loadRealisticEarthModel(parent: THREE.Object3D, radius: number) {
    const token = Math.random();
    parent.userData.realisticEarthToken = token;
    this.gltfLoader.load(
      "/models/realistic-earth/globe.glb?v=earth-surface-4",
      (gltf) => {
        if (!parent.parent || parent.userData.realisticEarthToken !== token) {
          return;
        }
        const model = gltf.scene;
        model.name = "realistic-earth-glb";
        this.normalizeRealisticEarthModel(model, radius);
        this.tuneRealisticEarthModel(model);
        parent.add(model);
      },
      undefined,
      (error) => {
        console.warn("Failed to load realistic Earth GLB", error);
      },
    );
  }

  private normalizeRealisticEarthModel(model: THREE.Object3D, radius: number) {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxSize = Math.max(size.x, size.y, size.z) || 1;
    const scale = (radius * 2) / maxSize;
    model.scale.setScalar(scale);
    model.position.copy(center).multiplyScalar(-scale);
  }

  private tuneRealisticEarthModel(model: THREE.Object3D) {
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) {
        return;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const objectName = mesh.name.toLowerCase();
      if (objectName.includes("cloud") || objectName.includes("atmosphere")) {
        mesh.visible = false;
        return;
      }
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) {
          return;
        }
        if (material.map) {
          material.map.colorSpace = THREE.SRGBColorSpace;
          material.map.anisotropy = 16;
        }
        if (objectName.includes("earth")) {
          mesh.material = this.createRealisticEarthSurfaceMaterial(material.map ?? this.getEarthModelTexture("albedo"));
          return;
        }
        material.metalness = 0;
        material.roughness = 0.82;
        material.envMapIntensity = 1.15;
        if (objectName.includes("cloud")) {
          material.transparent = true;
          material.opacity = 0.36;
          material.depthWrite = false;
        }
        if (objectName.includes("atmosphere")) {
          material.transparent = true;
          material.opacity = 0.1;
          material.depthWrite = false;
          material.blending = THREE.AdditiveBlending;
          material.side = THREE.BackSide;
        }
        material.needsUpdate = true;
      });
    });
  }

  private createRealisticEarthSurfaceMaterial(map: THREE.Texture) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 16;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        earthMap: { value: map },
        sunDirection: { value: this.getEarthShaderSunDirection() },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;

        void main() {
          vUv = uv;
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D earthMap;
        uniform vec3 sunDirection;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;

        void main() {
          vec3 albedo = texture2D(earthMap, vUv).rgb;
          vec3 normal = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPosition);
          float solar = dot(normal, normalize(sunDirection));
          float direct = max(solar, 0.0);
          float daylight = smoothstep(-0.08, 0.2, solar);

          vec3 dayColor = albedo * (0.98 + direct * 0.58) + vec3(0.035, 0.04, 0.045);
          dayColor = pow(dayColor, vec3(0.92));

          float luma = dot(albedo, vec3(0.299, 0.587, 0.114));
          vec3 softenedAlbedo = mix(vec3(luma), albedo, 0.5);
          vec3 nightColor = softenedAlbedo * 0.34 + vec3(0.045, 0.06, 0.09);
          float twilight = smoothstep(-0.34, 0.02, solar) * (1.0 - daylight);
          nightColor += softenedAlbedo * twilight * 0.14;

          float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.4);
          vec3 color = mix(nightColor, dayColor, daylight);
          color += vec3(0.12, 0.23, 0.38) * rim * 0.09;
          gl_FragColor = vec4(min(color, vec3(1.0)), 1.0);
        }
      `,
    });
    material.name = "Actual Earth day-night shader";
    material.userData.isEarthSurfaceMaterial = true;
    this.earthSurfaceMaterials.add(material);
    return material;
  }

  private getEarthShaderSunDirection() {
    const earth = planets.find((planet) => planet.id === "earth")!;
    return this.getCurrentSunDirectionLocal()
      .applyAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(parseFloat(earth.axialTilt)))
      .normalize();
  }

  private updateEarthSurfaceSunDirections() {
    if (this.earthSurfaceMaterials.size === 0) {
      return;
    }
    const sunDirection = this.getEarthShaderSunDirection();
    this.earthSurfaceMaterials.forEach((material) => {
      const uniform = material.uniforms.sunDirection;
      if (uniform?.value instanceof THREE.Vector3) {
        uniform.value.copy(sunDirection);
      }
    });
  }

  private createDownloadedEarthMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        albedoMap: { value: this.getEarthModelTexture("albedo") },
        landOceanMask: { value: this.getEarthModelTexture("mask") },
        nightMap: { value: this.getEarthModelTexture("night") },
        sunDirection: { value: new THREE.Vector3(0.55, 0.25, 0.8).normalize() },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;

        void main() {
          vUv = uv;
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D albedoMap;
        uniform sampler2D landOceanMask;
        uniform sampler2D nightMap;
        uniform vec3 sunDirection;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;

        void main() {
          vec3 albedo = texture2D(albedoMap, vUv).rgb;
          float maskValue = texture2D(landOceanMask, vUv).r;
          float blueDominance = albedo.b - max(albedo.r, albedo.g) * 0.64;
          float waterByColor = smoothstep(0.04, 0.24, blueDominance);
          float waterByMask = 1.0 - smoothstep(0.42, 0.62, maskValue);
          float water = max(waterByColor, waterByMask);
          vec3 clearOcean = vec3(0.36, 0.68, 0.9);
          vec3 brightOcean = vec3(0.58, 0.84, 0.98);
          vec3 ocean = mix(clearOcean, brightOcean, smoothstep(0.18, 0.82, albedo.g));
          vec3 color = mix(albedo * 1.12, ocean, water * 0.7);
          color = pow(color, vec3(0.74));
          color = color * 1.34 + vec3(0.11, 0.12, 0.13);

          vec3 normal = normalize(vWorldNormal);
          vec3 lightDir = normalize(sunDirection);
          vec3 viewDir = normalize(cameraPosition - vWorldPosition);
          float day = max(dot(normal, lightDir), 0.0);
          float terminator = smoothstep(-0.95, 0.18, dot(normal, lightDir));
          vec3 city = texture2D(nightMap, vUv).rgb;
          vec3 nightColor = color * vec3(0.82, 0.86, 0.94) + vec3(0.08, 0.095, 0.12) + city * 0.12;
          vec3 dayColor = color * (1.18 + day * 0.16) + vec3(0.07, 0.075, 0.08);
          color = mix(nightColor, dayColor, terminator);

          vec3 halfDir = normalize(lightDir + viewDir);
          float glint = pow(max(dot(normal, halfDir), 0.0), 96.0) * water * terminator;
          float wideGlint = pow(max(dot(normal, halfDir), 0.0), 24.0) * water * terminator * 0.28;
          color += vec3(1.0, 0.98, 0.84) * glint * 0.28 + vec3(0.58, 0.78, 0.94) * wideGlint * 0.16;

          float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.3);
          color += vec3(0.34, 0.62, 0.96) * rim * 0.2;
          float luma = dot(color, vec3(0.299, 0.587, 0.114));
          color = mix(vec3(luma), color, 0.72);
          color = mix(vec3(0.78), color, 0.68) + vec3(0.08);
          color = min(color, vec3(1.0));
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
  }

  private createDownloadedEarthStandardMaterial() {
    return new THREE.MeshStandardMaterial({
      map: this.getEarthModelTexture("albedo"),
      bumpMap: this.getEarthModelTexture("bump"),
      bumpScale: 0.035,
      roughness: 0.72,
      metalness: 0,
    });
  }

  private createMoonMesh(radius: number, segments: number) {
    const material = new THREE.MeshStandardMaterial({
      map: this.createMoonTexture(),
      bumpMap: this.createMoonReliefTexture(),
      bumpScale: radius > 1 ? 0.08 : 0.018,
      roughness: 0.98,
      metalness: 0,
      color: 0xf1eee4,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(radius, segments, segments), material);
  }

  private createEllipticalOrbit(semiMajor: number, semiMinor: number) {
    const points = [];
    const focusOffset = 0.24;
    for (let i = 0; i <= 360; i += 1) {
      const angle = (i / 360) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * semiMajor - focusOffset, 0, Math.sin(angle) * semiMinor));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
      color: 0x9fb4d8,
      transparent: true,
      opacity: 0.42,
    });
    return new THREE.LineLoop(geometry, material);
  }

  private createSaturnRing(radius: number) {
    const texture = this.createRingTexture();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.1, radius * 2.18, 192),
      new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        opacity: 0.84,
        side: THREE.DoubleSide,
        roughness: 0.95,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    return ring;
  }

  private createDetailedSaturnRings(radius: number) {
    const group = new THREE.Group();
    const layers = [
      { inner: 1.1, outer: 1.2, opacity: 0.07 },
      { inner: 1.22, outer: 1.38, opacity: 0.16 },
      { inner: 1.42, outer: 1.78, opacity: 0.78 },
      { inner: 1.86, outer: 2.18, opacity: 0.5 },
    ];

    layers.forEach((layer, index) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius * layer.inner, radius * layer.outer, 1024, 36),
        this.createSaturnRingBandMaterial(radius * layer.inner, radius * layer.outer, layer.opacity, index),
      );
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
    });
    return group;
  }

  private createSaturnRingBandMaterial(innerRadius: number, outerRadius: number, opacity: number, layer: number) {
    return new THREE.ShaderMaterial({
      uniforms: {
        innerRadius: { value: innerRadius },
        outerRadius: { value: outerRadius },
        opacity: { value: opacity },
        layer: { value: layer },
      },
      vertexShader: `
        varying float vRadius;
        varying float vAngle;

        void main() {
          vRadius = length(position.xy);
          vAngle = atan(position.y, position.x);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float innerRadius;
        uniform float outerRadius;
        uniform float opacity;
        uniform float layer;
        varying float vRadius;
        varying float vAngle;

        float hash(float n) {
          return fract(sin(n) * 43758.5453123);
        }

        void main() {
          float t = clamp((vRadius - innerRadius) / (outerRadius - innerRadius), 0.0, 1.0);

          float fine = sin(t * 1550.0 + layer * 11.0) * 0.055;
          fine += sin(t * 4300.0 + layer * 3.7) * 0.026;
          fine += sin(t * 9100.0) * 0.012;
          float grain = hash(floor(t * 2600.0 + layer * 97.0)) * 0.09;

          float cassini = 1.0 - smoothstep(0.505, 0.526, t) * (1.0 - smoothstep(0.565, 0.585, t));
          float encke = 1.0 - smoothstep(0.782, 0.788, t) * (1.0 - smoothstep(0.794, 0.801, t)) * 0.82;
          float maxwell = 1.0 - smoothstep(0.205, 0.214, t) * (1.0 - smoothstep(0.224, 0.235, t)) * 0.58;
          float microGap = hash(floor(t * 760.0 + layer * 53.0)) > 0.965 ? 0.52 : 1.0;
          float edgeFade = smoothstep(0.0, 0.035, t) * (1.0 - smoothstep(0.965, 1.0, t));

          float alpha = opacity * edgeFade * (0.55 + fine + grain) * cassini * encke * maxwell * microGap;
          float warm = 0.5 + 0.5 * sin(t * 31.0 + layer);
          vec3 cRing = vec3(0.48, 0.42, 0.34);
          vec3 bRing = vec3(0.82, 0.72, 0.55);
          vec3 aRing = vec3(0.66, 0.58, 0.46);
          vec3 color = mix(cRing, bRing, smoothstep(0.16, 0.42, t));
          color = mix(color, aRing, smoothstep(0.62, 0.86, t));
          color += warm * vec3(0.045, 0.035, 0.018);

          float spoke = smoothstep(0.995, 1.0, sin(vAngle * 9.0 + layer * 1.3)) * 0.035;
          color -= spoke;

          gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }

  private getOverviewRadius(planet: PlanetData) {
    const baseRadius = Math.sqrt(planet.radiusKm / EARTH_RADIUS_KM) * 0.32;
    return THREE.MathUtils.clamp(baseRadius, 0.11, 1.2);
  }

  private getDetailRadius(planet: PlanetData) {
    return planet.id === "jupiter" || planet.id === "saturn" ? 2.25 : planet.id === "mercury" || planet.id === "mars" ? 1.85 : 2.05;
  }

  private enterDetailMode(planet: PlanetData) {
    this.detailSunUniforms = null;
    this.earthSystemRoot = null;
    this.earthSystemEarthMesh = null;
    this.earthSystemMoonMesh = null;
    this.overviewGroup.visible = false;
    this.detailGroup.visible = true;
    this.planetObjects.forEach((item) => {
      item.label.style.display = "none";
    });
    this.detailGroup.clear();
    this.detailGroup.add(new THREE.AmbientLight(0xa8b9ff, 0.36));
    const detailLight = new THREE.DirectionalLight(0xffffff, planet.id === "earth" ? 3.0 : 2.6);
    detailLight.position.copy(
      planet.id === "earth"
        ? this.getCurrentSunDirectionLocal().applyAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(parseFloat(planet.axialTilt))).multiplyScalar(8)
        : new THREE.Vector3(5, 4, 8),
    );
    this.detailGroup.add(detailLight);
    const fill = new THREE.PointLight(planet.colorA, 18, 18);
    fill.position.set(-4, -3, 4);
    this.detailGroup.add(fill);

    const radius = this.getDetailRadius(planet);
    this.detailPlanetRoot = new THREE.Group();
    this.detailPlanetRoot.rotation.z = THREE.MathUtils.degToRad(parseFloat(planet.axialTilt));
    this.detailGroup.add(this.detailPlanetRoot);

    this.detailPlanetMesh = this.createPlanetMesh(planet, radius, 192, true);
    this.detailPlanetRoot.add(this.detailPlanetMesh);

    this.detailCloudMesh = planet.id === "earth" ? null : this.createCloudLayer(planet, radius);
    if (this.detailCloudMesh) {
      this.detailPlanetRoot.add(this.detailCloudMesh);
    }

    const atmosphere = planet.id === "earth" ? null : this.createAtmosphere(planet, radius);
    if (atmosphere) {
      this.detailPlanetRoot.add(atmosphere);
    }

    if (planet.id === "saturn") {
      this.detailRing = this.createDetailedSaturnRings(radius);
      this.detailPlanetRoot.add(this.detailRing);
    } else if (planet.id === "uranus" || planet.id === "neptune") {
      this.detailRing = this.createThinIceGiantRing(radius, planet);
      this.detailPlanetRoot.add(this.detailRing);
    } else {
      this.detailRing = null;
    }

    this.camera.position.set(0, 0.35, 7.3);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 3.4;
    this.controls.maxDistance = 16;
    this.controls.enablePan = false;
    this.configureDetailControls();
    this.controls.update();
  }

  private enterEarthMoonSystemMode() {
    this.overviewGroup.visible = false;
    this.detailGroup.visible = true;
    this.planetObjects.forEach((item) => {
      item.label.style.display = "none";
    });
    this.detailGroup.clear();
    this.detailSunUniforms = null;
    this.detailPlanetRoot = null;
    this.detailPlanetMesh = null;
    this.detailCloudMesh = null;
    this.detailRing = null;

    this.detailGroup.add(new THREE.AmbientLight(0x7d8fb8, 0.42));
    const sunLight = new THREE.DirectionalLight(0xffffff, 2.6);
    sunLight.position.set(-6, 3.5, 7);
    this.detailGroup.add(sunLight);
    const fill = new THREE.PointLight(0x87a8ff, 10, 18);
    fill.position.set(4, -2, -5);
    this.detailGroup.add(fill);

    const root = new THREE.Group();
    root.rotation.z = THREE.MathUtils.degToRad(5.1);
    this.earthSystemRoot = root;
    this.detailGroup.add(root);

    const earth = this.createPlanetMesh(planets.find((planet) => planet.id === "earth")!, 1.05, 160, true);
    earth.userData.body = planets.find((planet) => planet.id === "earth")!;
    earth.castShadow = true;
    earth.receiveShadow = true;
    this.earthSystemEarthMesh = earth;
    root.add(earth);

    const orbit = this.createEllipticalOrbit(4.4, 3.95);
    root.add(orbit);

    const moon = this.createMoonMesh(0.285, 128);
    moon.userData = { body: moonData };
    this.earthSystemMoonMesh = moon;
    root.add(moon);
    this.updateEarthMoonSystem(0);

    this.camera.position.set(0, 2.2, 8.4);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 14;
    this.controls.enablePan = false;
    this.configureDetailControls();
    this.controls.update();
  }

  private enterMoonDetailMode() {
    this.overviewGroup.visible = false;
    this.detailGroup.visible = true;
    this.planetObjects.forEach((item) => {
      item.label.style.display = "none";
    });
    this.detailGroup.clear();
    this.detailSunUniforms = null;
    this.earthSystemRoot = null;
    this.detailRing = null;
    this.detailCloudMesh = null;

    this.detailGroup.add(new THREE.AmbientLight(0x9ca8c0, 0.32));
    const key = new THREE.DirectionalLight(0xffffff, 2.55);
    key.position.set(5, 3, 7);
    this.detailGroup.add(key);
    const fill = new THREE.PointLight(0x7c8fb4, 7, 12);
    fill.position.set(-4, -2, 3);
    this.detailGroup.add(fill);

    this.detailPlanetRoot = new THREE.Group();
    this.detailPlanetRoot.rotation.z = THREE.MathUtils.degToRad(6.68);
    this.detailGroup.add(this.detailPlanetRoot);
    this.detailPlanetMesh = this.createMoonMesh(2.02, 192);
    this.detailPlanetRoot.add(this.detailPlanetMesh);

    this.camera.position.set(0, 0.25, 7.1);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 14;
    this.controls.enablePan = false;
    this.configureDetailControls();
    this.controls.update();
  }

  private enterSunDetailMode() {
    this.overviewGroup.visible = false;
    this.detailGroup.visible = true;
    this.planetObjects.forEach((item) => {
      item.label.style.display = "none";
    });
    this.detailGroup.clear();
    this.detailRing = null;
    this.detailCloudMesh = null;
    this.detailSunCoronaPlanes = [];
    this.detailSunLimbFlames = [];
    this.earthSystemRoot = null;
    this.earthSystemEarthMesh = null;
    this.earthSystemMoonMesh = null;

    this.detailGroup.add(new THREE.AmbientLight(0xff9a4d, 0.22));
    const sunRoot = new THREE.Group();
    this.detailPlanetRoot = sunRoot;
    this.detailGroup.add(sunRoot);

    this.detailSunUniforms = { time: { value: 0 } };
    const sunMaterial = this.createAnimatedSunMaterial(this.detailSunUniforms);
    this.detailPlanetMesh = new THREE.Mesh(new THREE.SphereGeometry(2.18, 192, 192), sunMaterial);
    sunRoot.add(this.detailPlanetMesh);

    const chromosphere = new THREE.Mesh(
      new THREE.SphereGeometry(2.205, 160, 160),
      this.createChromosphereMaterial(this.detailSunUniforms),
    );
    sunRoot.add(chromosphere);

    this.createCoronaPlanes().forEach((plane) => {
      this.detailSunCoronaPlanes.push(plane);
      sunRoot.add(plane);
    });

    this.createSolarLimbFlames(2.18).forEach((flame) => {
      this.detailSunLimbFlames.push(flame);
      sunRoot.add(flame);
    });

    this.camera.position.set(0, 0.18, 7.1);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 14;
    this.controls.enablePan = false;
    this.configureDetailControls();
    this.controls.update();
  }

  private enterOverviewMode() {
    this.overviewGroup.visible = true;
    this.detailGroup.visible = false;
    this.earthSystemRoot = null;
    this.earthSystemEarthMesh = null;
    this.earthSystemMoonMesh = null;
    this.setLabelsVisible(this.labelsVisible);
    this.setHabitableZoneVisible(Boolean(this.habitableZone?.visible ?? true));
    this.camera.position.set(0, 86, 154);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 6;
    this.controls.maxDistance = 240;
    this.controls.enablePan = true;
    this.configureOverviewControls();
    this.controls.update();
  }

  private configureOverviewControls() {
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
  }

  private configureDetailControls() {
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
  }

  private animate = () => {
    const delta = this.clock.getDelta();
    if (this.playing && !this.selectedPlanetId) {
      this.elapsedDays += delta * this.timeScale;
    }

    this.updateOverview(delta);
    this.updateDetail(delta);
    this.controls.update();
    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame(this.animate);
  };

  private updateOverview(delta: number) {
    this.planetObjects.forEach((planetObject) => {
      const progress = (this.elapsedDays / planetObject.data.orbitalPeriodDays) * Math.PI * 2;
      planetObject.angle += delta * 0.008;
      planetObject.pivot.rotation.y = progress + planetObject.angle;
      const spinDirection = planetObject.data.rotationPeriodHours < 0 ? -1 : 1;
      const spinSpeed = THREE.MathUtils.clamp(28 / Math.abs(planetObject.data.rotationPeriodHours), 0.08, 2.8);
      planetObject.mesh.rotation.y += delta * spinSpeed * spinDirection;
    });
  }

  private updateDetail(delta: number) {
    this.updateEarthSurfaceSunDirections();
    if (this.selectedPlanetId === "earth-system") {
      this.updateEarthMoonSystem(delta);
      return;
    }
    if (!this.detailPlanetMesh || !this.selectedPlanetId) {
      return;
    }
    if (this.detailSunUniforms) {
      this.detailSunUniforms.time.value += delta;
      this.detailSunCoronaPlanes.forEach((plane, index) => {
        plane.lookAt(this.camera.position);
        plane.rotation.z += delta * (index % 2 === 0 ? 0.012 : -0.008);
        const material = plane.material as THREE.MeshBasicMaterial;
        material.opacity = 0.32 + Math.sin(this.detailSunUniforms!.time.value * 0.7 + index) * 0.045;
      });
      this.detailSunLimbFlames.forEach((flame, index) => {
        flame.lookAt(this.camera.position);
        const material = flame.material as THREE.MeshBasicMaterial;
        const phase = flame.userData.phase as number;
        const angle = flame.userData.angle as number;
        const pulse = 0.82 + Math.sin(this.detailSunUniforms!.time.value * 1.4 + phase) * 0.16;
        material.opacity = 0.52 + Math.sin(this.detailSunUniforms!.time.value * 1.8 + phase) * 0.16;
        flame.scale.setScalar((flame.userData.baseScale as number) * pulse);
        flame.rotateZ(angle - Math.PI / 2 + Math.sin(this.detailSunUniforms!.time.value * 0.8 + index) * 0.08);
      });
    }
    const planet = planets.find((item) => item.id === this.selectedPlanetId);
    const direction = planet && planet.rotationPeriodHours < 0 ? -1 : 1;
    if (planet?.id !== "earth") {
      this.detailPlanetMesh.rotation.y += delta * 0.18 * direction;
    }
    if (this.detailCloudMesh) {
      this.detailCloudMesh.rotation.y += delta * 0.12;
    }
    if (this.detailRing) {
      this.detailRing.rotation.y += delta * 0.18 * direction;
    }
  }

  private updateEarthMoonSystem(delta: number) {
    if (!this.earthSystemRoot || !this.earthSystemEarthMesh || !this.earthSystemMoonMesh) {
      return;
    }
    this.moonOrbitAngle += delta * 0.18 * Math.max(this.timeScale, 0.2);
    const semiMajor = 4.4;
    const semiMinor = 3.95;
    const focusOffset = 0.24;
    this.earthSystemMoonMesh.position.set(
      Math.cos(this.moonOrbitAngle) * semiMajor - focusOffset,
      0,
      Math.sin(this.moonOrbitAngle) * semiMinor,
    );
    this.earthSystemMoonMesh.rotation.y += delta * 0.04;
  }

  private updateLabels() {
    if (!this.labelsVisible || this.selectedPlanetId || !this.labelLayer) {
      return;
    }

    const width = this.renderer.domElement.clientWidth;
    const height = this.renderer.domElement.clientHeight;
    const projected = new THREE.Vector3();

    this.planetObjects.forEach((planetObject) => {
      projected.copy(planetObject.mesh.getWorldPosition(new THREE.Vector3()));
      projected.y += planetObject.visualRadius * 1.75;
      projected.project(this.camera);
      const visible = projected.z < 1;
      planetObject.label.style.display = visible ? "block" : "none";
      planetObject.label.style.transform = `translate(-50%, -50%) translate(${((projected.x + 1) * width) / 2}px, ${((-projected.y + 1) * height) / 2}px)`;
    });
  }

  private attachEvents() {
    window.addEventListener("resize", this.resize);
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    this.canvas.addEventListener("click", this.handleClick);
  }

  private resize = () => {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private handlePointerMove = (event: PointerEvent) => {
    if (this.selectedPlanetId === "earth-system") {
      const body = this.pickEarthMoonBody(event);
      this.options.onPlanetHover(body?.data ?? null);
      this.canvas.style.cursor = body ? "pointer" : "grab";
      return;
    }
    if (this.selectedPlanetId) {
      this.options.onPlanetHover(null);
      this.canvas.style.cursor = "grab";
      return;
    }
    const body = this.pickBody(event);
    this.options.onPlanetHover(body?.data ?? null);
    this.canvas.style.cursor = body ? "pointer" : "grab";
  };

  private handleClick = (event: MouseEvent) => {
    if (this.selectedPlanetId === "earth-system") {
      const body = this.pickEarthMoonBody(event);
      if (body) {
        this.options.onPlanetSelect(body.data.id);
      }
      return;
    }
    if (this.selectedPlanetId) {
      return;
    }
    const body = this.pickBody(event);
    if (body) {
      this.options.onPlanetSelect(body.data.id === "earth" ? "earth-system" : body.data.id);
    }
  };

  private pickBody(event: MouseEvent | PointerEvent): { data: CelestialData; mesh: THREE.Mesh } | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = this.overviewSunMesh ? [this.overviewSunMesh, ...this.planetObjects.map((planet) => planet.mesh)] : this.planetObjects.map((planet) => planet.mesh);
    const intersections = this.raycaster.intersectObjects(meshes, false);
    if (intersections.length === 0) {
      return null;
    }
    const object = intersections[0].object as THREE.Mesh;
    if (object === this.overviewSunMesh) {
      return { data: sunData, mesh: object };
    }
    const planet = this.planetObjects.find((item) => item.mesh === object);
    return planet ? { data: planet.data, mesh: object } : null;
  }

  private pickEarthMoonBody(event: MouseEvent | PointerEvent): { data: CelestialData; mesh: THREE.Mesh } | null {
    if (!this.earthSystemEarthMesh || !this.earthSystemMoonMesh) {
      return null;
    }
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObjects([this.earthSystemEarthMesh, this.earthSystemMoonMesh], false);
    if (intersections.length === 0) {
      return null;
    }
    const mesh = intersections[0].object as THREE.Mesh;
    return { data: mesh.userData.body as CelestialData, mesh };
  }

  private getPlanetTexture(planet: PlanetData, detail: boolean) {
    const key = `${planet.id}:real`;
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const texture = this.textureLoader.load(REAL_TEXTURES[planet.id]);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = detail ? 12 : 8;
    this.textures.set(key, texture);
    return texture;
  }

  private getEarthBathymetryTexture() {
    const key = "earth:nasa-bathymetry";
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const texture = this.textureLoader.load("/textures/earth_nasa_bathymetry.jpg");
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    this.textures.set(key, texture);
    return texture;
  }

  private getEarthModelTexture(kind: "albedo" | "bump" | "clouds" | "mask" | "night") {
    const paths = {
      albedo: "/models/59-earth/textures/earth-albedo.jpg",
      bump: "/models/59-earth/textures/earth-bump.jpg",
      clouds: "/models/59-earth/textures/clouds-earth.png",
      mask: "/models/59-earth/textures/earth-land-ocean-mask.png",
      night: "/models/59-earth/textures/earth-night-lights.png",
    };
    const key = `earth-model:${kind}`;
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const texture = this.textureLoader.load(paths[kind]);
    texture.colorSpace = kind === "bump" || kind === "mask" ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    this.textures.set(key, texture);
    return texture;
  }

  private createPlanetTexture(planet: PlanetData, detail: boolean) {
    const size = detail ? 2048 : 1024;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size / 2;
    const ctx = canvas.getContext("2d")!;

    switch (planet.id) {
      case "mercury":
        this.paintMercury(ctx, canvas.width, canvas.height);
        break;
      case "venus":
        this.paintVenus(ctx, canvas.width, canvas.height);
        break;
      case "earth":
        this.paintEarth(ctx, canvas.width, canvas.height);
        break;
      case "mars":
        this.paintMars(ctx, canvas.width, canvas.height);
        break;
      case "jupiter":
        this.paintJupiter(ctx, canvas.width, canvas.height);
        break;
      case "saturn":
        this.paintSaturn(ctx, canvas.width, canvas.height);
        break;
      case "uranus":
        this.paintIceGiant(ctx, canvas.width, canvas.height, "#7ed6dd", "#2c8f9e", 0.22);
        break;
      case "neptune":
        this.paintIceGiant(ctx, canvas.width, canvas.height, "#2b65d9", "#071d65", 0.38);
        break;
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }

  private createMoonTexture() {
    const key = "moon:high-detail";
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const texture = this.textureLoader.load("/textures/moon_lroc_color_2k.jpg");
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    texture.wrapS = THREE.RepeatWrapping;
    this.textures.set(key, texture);
    return texture;
  }

  private createMoonReliefTexture() {
    const key = "moon:relief-high";
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const texture = this.textureLoader.load("/textures/moon_lola_dem_1k.jpg");
    texture.anisotropy = 16;
    this.textures.set(key, texture);
    return texture;
  }

  private createSunTexture() {
    const existing = this.textures.get("sun");
    if (existing) {
      return existing;
    }
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size / 2;
    const ctx = canvas.getContext("2d")!;
    const gradient = ctx.createLinearGradient(0, 0, size, canvas.height);
    gradient.addColorStop(0, "#ff7a1a");
    gradient.addColorStop(0.45, "#ffe08a");
    gradient.addColorStop(0.72, "#ffad24");
    gradient.addColorStop(1, "#7c2407");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, canvas.height);
    for (let i = 0; i < 900; i += 1) {
      const x = Math.random() * size;
      const y = Math.random() * canvas.height;
      const r = 1 + Math.random() * 7;
      ctx.fillStyle = `rgba(255, ${120 + Math.random() * 120}, 30, ${0.05 + Math.random() * 0.14})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set("sun", texture);
    return texture;
  }

  private createHighDetailSunSurfaceTexture() {
    const key = "sun:surface-high";
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const texture = this.textureLoader.load("/textures/sun_image2_texture.png");
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    this.textures.set(key, texture);
    return texture;
  }

  private createAnimatedSunMaterial(uniforms: { time: { value: number } }) {
    return new THREE.ShaderMaterial({
      uniforms: {
        time: uniforms.time,
        surfaceMap: { value: this.createHighDetailSunSurfaceTexture() },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;

        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        uniform sampler2D surfaceMap;
        varying vec2 vUv;
        varying vec3 vNormal;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
        }

        float fbm(vec2 p) {
          float value = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 3; i++) {
            value += noise(p) * amp;
            p *= 2.05;
            amp *= 0.5;
          }
          return value;
        }

        void main() {
          vec2 flowUv = vec2(vUv.x + time * (0.018 + abs(vUv.y - 0.5) * 0.018), vUv.y);
          vec3 base = texture2D(surfaceMap, flowUv).rgb;
          vec3 slowFlow = texture2D(surfaceMap, vec2(vUv.x + time * 0.006, vUv.y + sin(time * 0.08 + vUv.x * 8.0) * 0.004)).rgb;
          base = mix(base, slowFlow, 0.28);
          float magneticFilaments = fbm(vec2(vUv.x * 20.0 + time * 0.06, vUv.y * 52.0));
          float fibrils = sin((vUv.y + magneticFilaments * 0.034) * 150.0 + time * 1.8) * 0.5 + 0.5;
          base += fibrils * vec3(0.11, 0.038, 0.0);

          float flare = smoothstep(0.042, 0.004, distance(vUv, vec2(0.77 + sin(time * 0.21) * 0.018, 0.34 + cos(time * 0.17) * 0.018)));
          flare += smoothstep(0.032, 0.004, distance(vUv, vec2(0.24 + cos(time * 0.13) * 0.02, 0.62)));
          base += flare * vec3(1.35, 0.72, 0.18) * (0.62 + sin(time * 5.0) * 0.22);

          float rim = pow(1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), 1.9);
          vec3 color = base * 1.18 + rim * vec3(1.95, 0.54, 0.08);
          color = pow(color, vec3(0.86));
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
  }

  private createChromosphereMaterial(uniforms: { time: { value: number } }) {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec3 vNormal;

        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec3 vNormal;

        void main() {
          float rim = pow(1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), 3.4);
          float flicker = 0.72 + sin(time * 2.0 + vNormal.y * 24.0) * 0.16;
          gl_FragColor = vec4(vec3(1.0, 0.19, 0.035) * flicker, rim * 0.42);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
  }

  private createCoronaPlanes() {
    const planes: THREE.Mesh[] = [];
    const sizes = [7.2, 8.4, 6.4];
    sizes.forEach((size, index) => {
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size, 1, 1),
        new THREE.MeshBasicMaterial({
          map: this.createCoronaTexture(index),
          transparent: true,
          opacity: 0.2 - index * 0.032,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      plane.position.z = -0.22 - index * 0.02;
      plane.rotation.z = index * 0.9;
      planes.push(plane);
    });
    return planes;
  }

  private createCoronaTexture(index: number) {
    const key = `sun-corona:${index}`;
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const center = size / 2;
    const image = ctx.createImageData(size, size);
    const data = image.data;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = x - center;
        const dy = y - center;
        const r = Math.sqrt(dx * dx + dy * dy) / center;
        const angle = Math.atan2(dy, dx);
        const innerMask = THREE.MathUtils.smoothstep(r, 0.5, 0.58);
        const outerFade = 1 - THREE.MathUtils.smoothstep(r, 0.58, 1.0);
        const stream =
          Math.pow(Math.max(0, Math.sin(angle * (7 + index * 2) + r * 8 + index)), 5) * 0.45 +
          Math.pow(Math.max(0, Math.cos(angle * (13 + index) - r * 10)), 7) * 0.25;
        const petal = 0.26 + stream;
        const alpha = Math.max(0, innerMask * outerFade * petal * (1.05 - r));
        const offset = (y * size + x) * 4;
        data[offset] = 255;
        data[offset + 1] = 180 + index * 18;
        data[offset + 2] = 80;
        data[offset + 3] = Math.round(THREE.MathUtils.clamp(alpha * 255, 0, 96));
      }
    }

    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  private createSolarLimbFlames(radius: number) {
    const flames: THREE.Mesh[] = [];
    let seed = 93217;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const activeArcs = [
      { center: 0.18, spread: 0.22, count: 2 },
      { center: 0.92, spread: 0.18, count: 1 },
      { center: 1.55, spread: 0.28, count: 3 },
      { center: 2.86, spread: 0.24, count: 2 },
      { center: 4.25, spread: 0.3, count: 2 },
      { center: 5.18, spread: 0.22, count: 1 },
    ];
    let flameIndex = 0;

    activeArcs.forEach((arc) => {
      for (let i = 0; i < arc.count; i += 1) {
        const angle = arc.center + (random() - 0.5) * arc.spread;
        const height = 0.32 + Math.pow(random(), 0.45) * 0.82;
        const width = 0.16 + random() * 0.34;
        const radialLift = 0.06 + random() * 0.42;
        const tangentJitter = (random() - 0.5) * 0.22;
        const depthJitter = (random() - 0.5) * 0.34;
        const outward = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
        const tangent = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
        const flame = new THREE.Mesh(
          new THREE.PlaneGeometry(width, height, 1, 1),
          new THREE.MeshBasicMaterial({
            map: this.createSolarFlameTexture(flameIndex),
            transparent: true,
            opacity: 0.38 + random() * 0.24,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );

        flame.position
          .copy(outward.multiplyScalar(radius + height * 0.16 + radialLift))
          .add(tangent.multiplyScalar(tangentJitter));
        flame.position.z = depthJitter;
        flame.userData = {
          angle,
          phase: flameIndex * 0.91 + random() * 2.0,
          baseScale: 0.62 + random() * 0.62,
        };
        flames.push(flame);
        flameIndex += 1;
      }
    });

    for (let i = 0; i < 3; i += 1) {
      const angle = random() * Math.PI * 2;
      const height = 0.18 + random() * 0.24;
      const width = 0.09 + random() * 0.12;
      const outward = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
      const flame = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height, 1, 1),
        new THREE.MeshBasicMaterial({
          map: this.createSolarFlameTexture(flameIndex),
          transparent: true,
          opacity: 0.22 + random() * 0.18,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      flame.position.copy(outward.multiplyScalar(radius + height * 0.1 + random() * 0.22));
      flame.position.z = (random() - 0.5) * 0.42;
      flame.userData = {
        angle,
        phase: flameIndex * 0.91 + random() * 2.0,
        baseScale: 0.45 + random() * 0.35,
      };
      flames.push(flame);
      flameIndex += 1;
    }
    return flames;
  }

  private createSolarFlameTexture(index: number) {
    const key = `sun-limb-flame:${index}`;
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }

    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, size, size);
    let seed = 4200 + index * 971;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    ctx.globalCompositeOperation = "lighter";
    for (let plume = 0; plume < 5; plume += 1) {
      const baseX = size * (0.42 + random() * 0.16);
      const baseY = size * (0.82 + random() * 0.1);
      const tipX = size * (0.34 + random() * 0.32);
      const tipY = size * (0.04 + random() * 0.24);
      const controlX = size * (0.18 + random() * 0.64);
      const controlY = size * (0.28 + random() * 0.32);
      const gradient = ctx.createLinearGradient(baseX, baseY, tipX, tipY);
      gradient.addColorStop(0, "rgba(255, 64, 5, 0)");
      gradient.addColorStop(0.28, "rgba(255, 96, 8, 0.32)");
      gradient.addColorStop(0.58, "rgba(255, 170, 22, 0.72)");
      gradient.addColorStop(0.88, "rgba(255, 244, 174, 0.5)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");

      ctx.strokeStyle = gradient;
      ctx.lineWidth = 16 + random() * 18;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.quadraticCurveTo(controlX, controlY, tipX, tipY);
      ctx.stroke();
    }

    const core = ctx.createRadialGradient(size * 0.5, size * 0.78, 4, size * 0.5, size * 0.78, size * 0.38);
    core.addColorStop(0, "rgba(255, 255, 218, 0.9)");
    core.addColorStop(0.28, "rgba(255, 156, 22, 0.58)");
    core.addColorStop(0.7, "rgba(255, 58, 7, 0.22)");
    core.addColorStop(1, "rgba(255, 40, 4, 0)");
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  private createSunSpotMeshes(radius: number) {
    const spots: THREE.Object3D[] = [];
    const configs = [
      { lat: -6, lon: 92, size: 0.16, opacity: 0.74 },
      { lat: 12, lon: -28, size: 0.18, opacity: 0.72 },
      { lat: -8, lon: 34, size: 0.13, opacity: 0.66 },
      { lat: 21, lon: 74, size: 0.1, opacity: 0.58 },
      { lat: -18, lon: -82, size: 0.11, opacity: 0.6 },
      { lat: 5, lon: 118, size: 0.08, opacity: 0.52 },
    ];

    configs.forEach((config) => {
      const normal = this.latLonToSphereNormal(config.lat, config.lon);
      const group = new THREE.Group();
      group.position.copy(normal.clone().multiplyScalar(radius + 0.004));
      group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);

      const penumbra = new THREE.Mesh(
        new THREE.CircleGeometry(config.size * 1.45, 48),
        new THREE.MeshBasicMaterial({
          color: 0x5a1a06,
          transparent: true,
          opacity: config.opacity * 0.46,
          depthWrite: false,
        }),
      );
      group.add(penumbra);

      const umbra = new THREE.Mesh(
        new THREE.CircleGeometry(config.size * 0.76, 48),
        new THREE.MeshBasicMaterial({
          color: 0x130604,
          transparent: true,
          opacity: config.opacity,
          depthWrite: false,
        }),
      );
      umbra.position.z = 0.002;
      group.add(umbra);

      spots.push(group);
    });

    return spots;
  }

  private latLonToSphereNormal(latDegrees: number, lonDegrees: number) {
    const lat = THREE.MathUtils.degToRad(latDegrees);
    const lon = THREE.MathUtils.degToRad(lonDegrees);
    return new THREE.Vector3(
      Math.cos(lat) * Math.cos(lon),
      Math.sin(lat),
      Math.cos(lat) * Math.sin(lon),
    ).normalize();
  }

  private createRingTexture() {
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = 24;
    const ctx = canvas.getContext("2d")!;
    for (let x = 0; x < size; x += 1) {
      const t = x / size;
      const cassiniGap = t > 0.61 && t < 0.68 ? 0.08 : 1;
      const innerGap = t > 0.32 && t < 0.36 ? 0.45 : 1;
      const innerFade = t < 0.1 ? 0.16 : t < 0.26 ? 0.34 : 1;
      const alpha = (0.22 + Math.sin(t * 96) * 0.07 + Math.random() * 0.16) * cassiniGap * innerGap * innerFade;
      ctx.fillStyle = `rgba(${188 + t * 45}, ${164 + t * 36}, ${116 + t * 38}, ${alpha})`;
      ctx.fillRect(x, 0, 1, canvas.height);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createDetailedSaturnRingTexture(layerIndex: number) {
    const key = `saturn-ring-detail:${layerIndex}`;
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }

    const width = 4096;
    const height = 32;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, width, height);

    for (let x = 0; x < width; x += 1) {
      const t = x / width;
      const cassette =
        Math.sin(t * 520 + layerIndex * 1.7) * 0.08 +
        Math.sin(t * 1280 + layerIndex * 0.9) * 0.045 +
        Math.sin(t * 3100) * 0.025;
      const cassiniGap = t > 0.515 && t < 0.57 ? 0.08 : 1;
      const enckeGap = t > 0.78 && t < 0.795 ? 0.22 : 1;
      const fineGap = Math.sin(t * 8600 + layerIndex) > 0.985 ? 0.35 : 1;
      const dust = 0.72 + Math.random() * 0.38;
      const alpha = THREE.MathUtils.clamp((0.42 + cassette) * cassiniGap * enckeGap * fineGap * dust, 0, 0.92);
      const warm = 196 + Math.sin(t * 38) * 18 + layerIndex * 6;
      const r = Math.round(warm + Math.random() * 18);
      const g = Math.round(169 + Math.sin(t * 61) * 16 + Math.random() * 14);
      const b = Math.round(119 + Math.sin(t * 47) * 10 + Math.random() * 12);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      ctx.fillRect(x, 0, 1, height);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    this.textures.set(key, texture);
    return texture;
  }

  private createSaturnRingShadowTexture() {
    const key = "saturn-ring-shadow";
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const width = 2048;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = 16;
    const ctx = canvas.getContext("2d")!;
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(0.42, "rgba(0,0,0,0.12)");
    gradient.addColorStop(0.5, "rgba(0,0,0,0.32)");
    gradient.addColorStop(0.58, "rgba(0,0,0,0.12)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, 16);
    const texture = new THREE.CanvasTexture(canvas);
    this.textures.set(key, texture);
    return texture;
  }

  private createThinIceGiantRing(radius: number, planet: PlanetData) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.42, radius * 1.72, 192),
      new THREE.MeshBasicMaterial({
        color: planet.id === "uranus" ? 0xa8e8ee : 0x7da4ff,
        transparent: true,
        opacity: planet.id === "uranus" ? 0.18 : 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI / 2.35;
    ring.rotation.z = planet.id === "uranus" ? Math.PI / 5 : -Math.PI / 9;
    return ring;
  }

  private createCloudLayer(planet: PlanetData, radius: number) {
    if (planet.id !== "venus" && planet.id !== "earth") {
      return null;
    }

    const texture = planet.id === "earth" ? this.getEarthModelTexture("clouds") : this.textureLoader.load("/textures/venus_clouds.jpg");
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      opacity: planet.id === "earth" ? 0.34 : 0.46,
      depthWrite: false,
      roughness: 1,
      blending: planet.id === "earth" ? THREE.NormalBlending : THREE.NormalBlending,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(radius * (planet.id === "earth" ? 1.015 : 1.012), 192, 192), material);
  }

  private createAtmosphere(planet: PlanetData, radius: number) {
    const colors: Partial<Record<PlanetId, number>> = {
      venus: 0xffd68a,
      earth: 0x5fb9ff,
      mars: 0xd47a4c,
      uranus: 0x9debf2,
      neptune: 0x5b7dff,
    };
    const color = colors[planet.id];
    if (!color) {
      return null;
    }
    return new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.055, 128, 128),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: planet.id === "earth" ? 0.16 : 0.11,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
  }

  private getCurrentSunDirectionLocal() {
    const subsolar = this.getSubsolarPoint(new Date());
    const lat = THREE.MathUtils.degToRad(subsolar.lat);
    const lon = THREE.MathUtils.degToRad(subsolar.lon);
    return new THREE.Vector3(
      Math.cos(lat) * Math.cos(lon),
      Math.sin(lat),
      Math.cos(lat) * Math.sin(lon),
    ).normalize();
  }

  private getSubsolarPoint(date: Date) {
    const jd = date.getTime() / 86400000 + 2440587.5;
    const n = jd - 2451545.0;
    const meanLongitude = THREE.MathUtils.euclideanModulo(280.460 + 0.9856474 * n, 360);
    const meanAnomaly = THREE.MathUtils.degToRad(THREE.MathUtils.euclideanModulo(357.528 + 0.9856003 * n, 360));
    const eclipticLongitude = THREE.MathUtils.degToRad(
      meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly),
    );
    const obliquity = THREE.MathUtils.degToRad(23.439 - 0.0000004 * n);
    const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
    const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude));
    const gmst = THREE.MathUtils.degToRad(THREE.MathUtils.euclideanModulo(280.46061837 + 360.98564736629 * n, 360));
    const longitude = THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(rightAscension - gmst) + 540, 360) - 180;

    return {
      lat: THREE.MathUtils.radToDeg(declination),
      lon: longitude,
    };
  }

  private createProceduralEarthCloudTexture() {
    const key = "earth:procedural-clouds";
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const size = 2048;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size / 2;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.paintSwirls(ctx, canvas.width, canvas.height, "rgba(255, 255, 255, 0.58)", 140);
    ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
    for (let i = 0; i < 120; i += 1) {
      ctx.beginPath();
      ctx.ellipse(
        Math.random() * canvas.width,
        Math.random() * canvas.height,
        20 + Math.random() * 84,
        3 + Math.random() * 11,
        Math.random() * 0.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  private createReliefTexture(planet: PlanetData) {
    const key = `${planet.id}:relief`;
    const existing = this.textures.get(key);
    if (existing) {
      return existing;
    }
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size / 2;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = planet.id === "earth" ? "#5c5c5c" : "#767676";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (planet.id === "earth") {
      ctx.fillStyle = "rgba(235, 235, 235, 0.65)";
      this.paintEarthContinents(ctx, canvas.width, canvas.height, true);
    } else {
      const craterCount = planet.id === "mercury" ? 1300 : planet.id === "mars" ? 800 : 220;
      for (let i = 0; i < craterCount; i += 1) {
        const r = 1 + Math.random() * (planet.id === "mercury" ? 14 : 9);
        const x = Math.random() * canvas.width;
        const y = Math.random() * canvas.height;
        ctx.fillStyle = `rgba(210, 210, 210, ${0.15 + Math.random() * 0.22})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(25, 25, 25, ${0.18 + Math.random() * 0.24})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  private paintMercury(ctx: CanvasRenderingContext2D, width: number, height: number) {
    this.paintBaseGradient(ctx, width, height, "#4c4944", "#a39b8f", "#2b2927");
    for (let i = 0; i < 1800; i += 1) {
      const r = 1 + Math.random() * 18;
      const x = Math.random() * width;
      const y = Math.random() * height;
      ctx.fillStyle = `rgba(230, 224, 211, ${0.04 + Math.random() * 0.13})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(25, 23, 21, ${0.08 + Math.random() * 0.24})`;
      ctx.stroke();
    }
    this.paintFineNoise(ctx, width, height, 3500, 0.08);
  }

  private paintEarth(ctx: CanvasRenderingContext2D, width: number, height: number) {
    this.paintBaseGradient(ctx, width, height, "#082b72", "#1764ba", "#04163e");
    this.paintEarthContinents(ctx, width, height, false);
    ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
    ctx.fillRect(0, 0, width, height * 0.055);
    ctx.fillRect(0, height * 0.945, width, height * 0.055);
    this.paintFineNoise(ctx, width, height, 900, 0.04);
  }

  private paintEarthContinents(ctx: CanvasRenderingContext2D, width: number, height: number, reliefOnly: boolean) {
    const land = reliefOnly ? "rgba(235, 235, 235, 0.5)" : "rgba(66, 137, 79, 0.94)";
    const desert = reliefOnly ? "rgba(245, 245, 245, 0.38)" : "rgba(173, 142, 75, 0.58)";
    const continents = [
      { x: 0.22, y: 0.36, sx: 0.14, sy: 0.18, rot: -0.4 },
      { x: 0.31, y: 0.64, sx: 0.08, sy: 0.18, rot: 0.2 },
      { x: 0.52, y: 0.38, sx: 0.18, sy: 0.15, rot: 0.08 },
      { x: 0.56, y: 0.58, sx: 0.1, sy: 0.16, rot: -0.25 },
      { x: 0.72, y: 0.45, sx: 0.18, sy: 0.12, rot: 0.1 },
      { x: 0.78, y: 0.66, sx: 0.09, sy: 0.08, rot: -0.1 },
    ];
    continents.forEach((landmass) => {
      ctx.save();
      ctx.translate(landmass.x * width, landmass.y * height);
      ctx.rotate(landmass.rot);
      ctx.scale(landmass.sx * width, landmass.sy * height);
      ctx.fillStyle = land;
      ctx.beginPath();
      for (let i = 0; i < 28; i += 1) {
        const angle = (i / 28) * Math.PI * 2;
        const radius = 0.55 + Math.sin(angle * 3.1) * 0.11 + Math.sin(angle * 7.3) * 0.08;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = desert;
      ctx.beginPath();
      ctx.ellipse(0.08, -0.08, 0.24, 0.11, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private paintVenus(ctx: CanvasRenderingContext2D, width: number, height: number) {
    this.paintBaseGradient(ctx, width, height, "#8c5520", "#e5bd72", "#604018");
    this.paintSwirls(ctx, width, height, "rgba(255, 236, 179, 0.42)", 320);
    this.paintSwirls(ctx, width, height, "rgba(117, 72, 28, 0.16)", 180);
    this.paintFineNoise(ctx, width, height, 2400, 0.055);
  }

  private paintMars(ctx: CanvasRenderingContext2D, width: number, height: number) {
    this.paintBaseGradient(ctx, width, height, "#6d2f20", "#c9683e", "#351912");
    this.paintFineNoise(ctx, width, height, 3800, 0.12);
    ctx.fillStyle = "rgba(92, 39, 30, 0.42)";
    for (let i = 0; i < 36; i += 1) {
      ctx.beginPath();
      ctx.ellipse(Math.random() * width, height * (0.22 + Math.random() * 0.56), 28 + Math.random() * 120, 6 + Math.random() * 22, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(235, 225, 205, 0.84)";
    ctx.fillRect(0, 0, width, height * 0.055);
    ctx.fillRect(0, height * 0.935, width, height * 0.065);
  }

  private paintJupiter(ctx: CanvasRenderingContext2D, width: number, height: number) {
    this.paintBaseGradient(ctx, width, height, "#6d452e", "#d8b37c", "#442619");
    const palette = ["#d9c39b", "#b7774c", "#f2d8a5", "#8d5334", "#d5a16d"];
    for (let y = 0; y < height; y += 5) {
      const t = y / height;
      const bandHeight = 6 + Math.sin(t * 42) * 4 + Math.random() * 7;
      const color = palette[Math.floor(Math.abs(Math.sin(t * 19)) * palette.length) % palette.length];
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.22 + Math.abs(Math.sin(t * 21)) * 0.3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= width; x += 34) {
        const wave = Math.sin(x * 0.014 + t * 34) * 7 + Math.sin(x * 0.041 + t * 15) * 3;
        ctx.lineTo(x, y + wave);
      }
      ctx.lineTo(width, y + bandHeight);
      ctx.lineTo(0, y + bandHeight);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(165, 65, 39, 0.82)";
    ctx.beginPath();
    ctx.ellipse(width * 0.68, height * 0.57, width * 0.06, height * 0.045, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 221, 178, 0.45)";
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  private paintSaturn(ctx: CanvasRenderingContext2D, width: number, height: number) {
    this.paintBaseGradient(ctx, width, height, "#8f754c", "#e5d1a0", "#5d4b31");
    const palette = ["#ecd9ae", "#c9a86f", "#f0e0bb", "#9d7c4c"];
    for (let y = 0; y < height; y += 4) {
      const t = y / height;
      ctx.fillStyle = palette[Math.floor(t * 34) % palette.length];
      ctx.globalAlpha = 0.16 + Math.abs(Math.sin(t * 60)) * 0.24;
      ctx.fillRect(0, y, width, 4 + Math.random() * 5);
    }
    ctx.globalAlpha = 1;
    this.paintFineNoise(ctx, width, height, 1200, 0.045);
  }

  private paintIceGiant(ctx: CanvasRenderingContext2D, width: number, height: number, light: string, dark: string, stormOpacity: number) {
    this.paintBaseGradient(ctx, width, height, dark, light, "#071633");
    for (let y = 0; y < height; y += 7) {
      const t = y / height;
      ctx.fillStyle = `rgba(210, 250, 255, ${0.055 + Math.sin(t * 32) * 0.025})`;
      ctx.fillRect(0, y + Math.sin(t * 40) * 5, width, 6);
    }
    ctx.fillStyle = `rgba(245, 250, 255, ${stormOpacity})`;
    ctx.beginPath();
    ctx.ellipse(width * 0.62, height * 0.48, width * 0.045, height * 0.018, -0.2, 0, Math.PI * 2);
    ctx.fill();
    this.paintFineNoise(ctx, width, height, 1000, 0.035);
  }

  private paintBaseGradient(ctx: CanvasRenderingContext2D, width: number, height: number, left: string, center: string, right: string) {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, left);
    gradient.addColorStop(0.46, center);
    gradient.addColorStop(1, right);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  private paintSwirls(ctx: CanvasRenderingContext2D, width: number, height: number, color: string, count: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, width / 620);
    for (let i = 0; i < count; i += 1) {
      const x = Math.random() * width;
      const y = Math.random() * height;
      const length = 45 + Math.random() * 190;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 7; j += 1) {
        ctx.quadraticCurveTo(
          x + (j + 0.3) * length * 0.16,
          y + Math.sin(j * 1.7 + i) * 18,
          x + (j + 1) * length * 0.16,
          y + Math.sin(j * 1.1 + i) * 10,
        );
      }
      ctx.stroke();
    }
  }

  private paintFineNoise(ctx: CanvasRenderingContext2D, width: number, height: number, count: number, alpha: number) {
    for (let i = 0; i < count; i += 1) {
      const shade = Math.random() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${Math.random() * alpha})`;
      ctx.fillRect(Math.random() * width, Math.random() * height, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }
}
