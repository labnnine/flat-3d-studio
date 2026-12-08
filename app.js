"use strict";

function showFatal(msg) {
  const el = document.getElementById("error-overlay");
  document.getElementById("error-msg").textContent = msg;
  el.hidden = false;
}

window.addEventListener("load", () => {
  if (typeof THREE === "undefined") {
    showFatal("無法載入內置 3D 引擎，請以 Chrome 或 Safari 開啟此 HTML。");
    return;
  }
  initStudio().catch((err) => {
    console.error(err);
    showFatal("初始化 3D Studio 時發生錯誤：" + (err && err.message ? err.message : String(err)));
  });
});

async function initStudio() {
  const [STACKS_DATA, UNIT_TEMPLATE, CATALOG_SRC] = await Promise.all([
    fetch("data/stacks.json").then(r => { if (!r.ok) throw new Error("stacks.json HTTP " + r.status); return r.json(); }),
    fetch("data/templates/t_2br_enclosed.json").then(r => { if (!r.ok) throw new Error("t_2br_enclosed.json HTTP " + r.status); return r.json(); }),
    fetch("data/catalog.json").then(r => { if (!r.ok) throw new Error("catalog.json HTTP " + r.status); return r.json(); })
  ]);
  const UNIT = UNIT_TEMPLATE;
  let TOWER_MASSING = null;
  const SITE_CONST = {
    latitudeDeg: 22.334,
    longitudeDeg: 114.203,
    timezoneHours: 8,
    bearingXDeg: 38.04,
    bearingZDeg: 128.04
  };
  const ELEV = {
    groundY: -82.5,
    transferPlateBottomY: -59.2,
    floor5Y: -56.7,
    floor23Y: 0.0,
    floor24Y: 3.15,
    floor32Y: 28.35,
    roofY: 31.85,
    parapetY: 33.1,
    upperRoofY: 38.1,
    topRoofY: 42.0
  };
  const STACK_BY_KEY = new Map(STACKS_DATA.stacks.map(s => [`${s.tower}_${s.unit}`, s]));
  const MIRROR_PIVOT_X = 5.20;
  function getActiveStack() {
    return STACK_BY_KEY.get(`${state.activeTower}_${state.activeUnit}`) || STACKS_DATA.stacks[0];
  }
  function getFloorY(floor = state.activeFloor) {
    return (Number(floor) - 23) * (STACKS_DATA.floorHeightM || 3.15);
  }
  function getCeilingHeight(floor = state.activeFloor) {
    return Number(floor) === 32 ? (STACKS_DATA.floor32CeilingM || 3.50) : (STACKS_DATA.floorHeightM || 3.15);
  }
  function getUnitStorageKey(tower = state.activeTower, floor = state.activeFloor, unit = state.activeUnit) {
    return `delight_studio_v2_T${tower}_${floor}_${unit}`;
  }
  function toDisplayX(x) {
    return getActiveStack().mirrorX < 0 ? (MIRROR_PIVOT_X - x) : x;
  }
  const toCanonicalX = toDisplayX;
  document.getElementById("spec-sha").textContent = (UNIT.specSha256 || "verified-plan-v1").slice(0, 16) + "…";
  const WALL_FULL_H = (UNIT.wallHeightMm || 3000) / 1000;
  const WALL_CUTAWAY_H = 1.15;
  const WALL_PLAN_H = 0.08;
  const EYE_HEIGHT = 1.65;

  // Coordinate mapping: Blender (x, y, z) -> Three.js Y-up (x, z, -y)
  // Plan datum: X right (0..7.175m), Z south toward balcony (0..7.38m), Y up (0..3.0m)
  const toThree = (p) => [p[0], p[2], -p[1]];

  // Room label & teleport definitions in Three.js (x, z) metres
  const ROOM_INFOS = [
    { id: "dining", label: "飯廳 DINING", sub: "2400 × 2400 mm", x: 1.20, z: 1.35, eye: [1.15, 0.85], look: [1.20, 4.50] },
    { id: "living", label: "客廳 LIVING", sub: "2400 × 2380 (全廳 5680)", x: 1.20, z: 4.50, eye: [1.14, 2.65], look: [1.30, 5.85] },
    { id: "kitchen", label: "廚房 KITCHEN", sub: "1600 × 2350 mm", x: -0.90, z: 2.48, eye: [-0.22, 1.72], look: [-1.45, 3.05] },
    { id: "bathroom", label: "浴室 TOILET", sub: "1550 × 2050 mm", x: 3.26, z: 1.30, eye: [2.90, 2.38], look: [3.55, 0.95] },
    { id: "bedroom_1", label: "睡房 1 BED 1", sub: "2100 × 2305 mm", x: 3.65, z: 4.52, eye: [3.10, 3.70], look: [4.20, 5.20] },
    { id: "master", label: "主人房 MAIN BED", sub: "2150/2810 × 3130 mm", x: 5.85, z: 3.35, eye: [4.15, 2.85], look: [6.40, 3.55] },
    { id: "balcony", label: "露台 BAL / U.P.", sub: "2219 × 1550 mm", x: 1.36, z: 6.58, eye: [1.55, 6.18], look: [0.25, 7.25] },
    { id: "entrance", label: "玄關", sub: "", x: 0.65, z: 0.40, eye: [0.60, 0.45], look: [1.30, 4.80], hideLabel: true }
  ];

  // Architectural 2D Plan dimension lines (x1, z1, x2, z2 in metres, verified mm label)
  const PLAN_DIM_LINES = [
    // Living & Dining (2400 W x 5680 L; East wall 2400 + 900 + 2380)
    { x1: 0.00, z1: -0.42, x2: 2.40, z2: -0.42, text: "2400" },
    { x1: 0.14, z1: 0.00,  x2: 0.14, z2: 5.68,  text: "5680" },
    { x1: 2.26, z1: 3.30,  x2: 2.26, z2: 5.68,  text: "2380", subtle: true },
    // Kitchen (1600 W x 2350 L)
    { x1: -1.70, z1: 0.98, x2: -0.10, z2: 0.98, text: "1600" },
    { x1: -2.14, z1: 1.30, x2: -2.14, z2: 3.65, text: "2350" },
    // Toilet / Bathroom (1550 W x 2050 L)
    { x1: 2.475, z1: -0.06, x2: 4.025, z2: -0.06, text: "1550" },
    { x1: 2.60,  z1: 0.275, x2: 2.60,  z2: 2.325, text: "2050" },
    // Bedroom 1 (2100 W x 2305 L)
    { x1: 2.60, z1: 6.06,  x2: 4.70, z2: 6.06,  text: "2100" },
    { x1: 2.74, z1: 3.375, x2: 2.74, z2: 5.68,  text: "2305" },
    // Main Bedroom (L-shape: 2810 N / 2150 S x 3130 E)
    { x1: 4.115, z1: 1.34, x2: 6.925, z2: 1.34, text: "2810" },
    { x1: 4.775, z1: 5.26, x2: 6.925, z2: 5.26, text: "2150" },
    { x1: 7.36,  z1: 1.80, x2: 7.36,  z2: 4.93, text: "3130" },
    // Balcony usable deck width (2219 W)
    { x1: 0.25, z1: 7.62, x2: 2.47, z2: 7.62, text: "2219", subtle: true }
  ];

  // State
  const state = {
    activeTower: STACKS_DATA.defaultSelection.tower,
    activeFloor: STACKS_DATA.defaultSelection.floor,
    activeUnit: STACKS_DATA.defaultSelection.unit,
    mode: "cutaway", // cutaway | full | walk | plan | tower
    mood: "day",     // day | evening
    sunAngleDeg: 140,
    showTower1: false,
    showTower2: false,
    showSurroundings: true,
    showTowerAbove: true,
    useRealSun: false,
    polarIncludeSurroundings: true,
    showShadowProxy: true,
    sunDoy: 355,     // Dec 21 Winter Solstice default
    sunMinutes: 600, // 10:00 HKT
    sunPlaying: false,
    polarObsKey: "living_balcony",
    snapMm: 50,
    showEnvelope: true,
    showInteriorDetails: true,
    showKitchenFixtures: true,
    showBathFixtures: true,
    showCeiling: false,
    showDoors: true,
    showClearances: true,
    showLabels: true,
    showGrid: true,
    measureMode: false,
    measurePoints: [],
    selectedId: null,
    activeCategory: "all",
    searchQuery: "",
    customCatalog: [],
    placed: [],
    nextUid: 1
  };

  // Camera state
  const camState = {
    target: new THREE.Vector3(2.55, 0.8, 3.15),
    yaw: 0.42,
    pitch: 0.72,
    distance: 11.2,
    orthoZoom: 1.0,
    orthoPanX: 2.55,
    orthoPanZ: 3.15,
    walkPos: new THREE.Vector3(1.18, EYE_HEIGHT, 2.95),
    walkYaw: Math.PI, // looking south toward balcony (+Z)
    walkPitch: -0.05
  };

  // DOM refs
  const viewport = document.getElementById("viewport");
  const webglCanvas = document.getElementById("webgl-canvas");
  const hudCanvas = document.getElementById("hud-canvas");
  const hudCtx = hudCanvas.getContext("2d");

  // Three.js Renderer & Scene
  const renderer = new THREE.WebGLRenderer({ canvas: webglCanvas, antialias: true, alpha: true });
  function updateRenderQuality() {
    const compact = mobileMedia.matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.4 : 2));
    renderer.shadowMap.enabled = !compact || state.useRealSun || state.mode === "tower";
  }
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef2ec);
  const unitInteriorRoot = new THREE.Group();
  scene.add(unitInteriorRoot);

  const perspCamera = new THREE.PerspectiveCamera(48, 1, 0.08, 3500);
  const orthoCamera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 400);
  let activeCamera = perspCamera;

  // Procedural Canvas Textures (matched to Modern HK Flat real interior photo)
  function makeTileTexture(baseHex, groutHex, tilesX, tilesY, variation) {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    const ctx = c.getContext("2d");
    ctx.fillStyle = groutHex;
    ctx.fillRect(0, 0, size, size);
    const stepX = size / tilesX;
    const stepY = size / tilesY;
    const base = new THREE.Color(baseHex);
    for (let i = 0; i < tilesX; i++) {
      for (let j = 0; j < tilesY; j++) {
        const delta = ((i * 7 + j * 13) % 5 - 2) * variation;
        const col = base.clone().offsetHSL(0, 0, delta);
        ctx.fillStyle = "#" + col.getHexString();
        ctx.fillRect(i * stepX + 1.5, j * stepY + 1.5, stepX - 3, stepY - 3);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function makeWoodGrainTexture(baseHex, grainHex) {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = grainHex;
    for (let x = 0; x < 128; x += 3) {
      ctx.globalAlpha = 0.08 + ((x * 19) % 10) * 0.015;
      ctx.fillRect(x, 0, 1.5, 256);
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Stone/concrete veined porcelain tile generator (matched to real Modern HK Flat handover photos)
  function makeStoneTileTexture(baseHex, groutHex, tilesX, tilesY, { veinAlpha = 0.12, cloudAlpha = 0.10, seedInit = 2301 } = {}) {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    const ctx = c.getContext("2d");
    ctx.fillStyle = groutHex;
    ctx.fillRect(0, 0, size, size);
    const stepX = size / tilesX;
    const stepY = size / tilesY;
    const base = new THREE.Color(baseHex);
    let seed = seedInit;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < tilesX; i++) {
      for (let j = 0; j < tilesY; j++) {
        const delta = ((i * 7 + j * 13) % 5 - 2) * 0.014;
        const col = base.clone().offsetHSL(0, 0, delta);
        const x0 = i * stepX + 1.5, y0 = j * stepY + 1.5;
        const tw = stepX - 3, th = stepY - 3;
        ctx.fillStyle = "#" + col.getHexString();
        ctx.fillRect(x0, y0, tw, th);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, y0, tw, th);
        ctx.clip();
        for (let k = 0; k < 20; k++) {
          const cx = x0 + rand() * tw, cy = y0 + rand() * th;
          const r = 18 + rand() * 62;
          const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
          const light = rand() > 0.45;
          g.addColorStop(0, light ? `rgba(225,230,232,${cloudAlpha})` : `rgba(55,60,64,${cloudAlpha * 0.85})`);
          g.addColorStop(1, "rgba(140,145,148,0)");
          ctx.fillStyle = g;
          ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        }
        ctx.strokeStyle = `rgba(228,232,234,${veinAlpha})`;
        ctx.lineWidth = 1.3;
        for (let v = 0; v < 4; v++) {
          ctx.beginPath();
          const vx = x0 + rand() * tw, vy = y0 + rand() * th;
          ctx.moveTo(vx, vy);
          ctx.quadraticCurveTo(vx + (rand() - 0.5) * 95, vy + (rand() - 0.5) * 95, vx + (rand() - 0.5) * 150, vy + (rand() - 0.5) * 115);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function makeLinearWallTileTexture(baseHex, groutHex, tilesX, tilesY) {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    const ctx = c.getContext("2d");
    ctx.fillStyle = groutHex;
    ctx.fillRect(0, 0, size, size);
    const stepX = size / tilesX, stepY = size / tilesY;
    const base = new THREE.Color(baseHex);
    for (let i = 0; i < tilesX; i++) {
      for (let j = 0; j < tilesY; j++) {
        const delta = ((i * 5 + j * 11) % 5 - 2) * 0.006;
        const col = base.clone().offsetHSL(0, 0, delta);
        const x0 = i * stepX + 1.5, y0 = j * stepY + 1.5;
        const tw = stepX - 3, th = stepY - 3;
        ctx.fillStyle = "#" + col.getHexString();
        ctx.fillRect(x0, y0, tw, th);
        // Subtle horizontal travertine striations matching real bathroom wall tiles
        for (let y = y0 + 4; y < y0 + th - 2; y += 6) {
          ctx.fillStyle = ((Math.round(y) + i * 7) % 3 === 0) ? "rgba(182,178,170,0.16)" : "rgba(255,255,252,0.12)";
          ctx.fillRect(x0, y, tw, 2);
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  // Living / Hallway / Bedrooms: 600x600mm medium cool-grey concrete/stone veined matte porcelain tiles (real album match)
  const livingTileTex = makeStoneTileTexture("#929799", "#7c8184", 2, 2, { veinAlpha: 0.13, cloudAlpha: 0.11, seedInit: 2301 });
  livingTileTex.repeat.set(0.833, 0.833);
  // Bathroom floor: dark charcoal-slate veined matte porcelain tiles (real album match)
  const bathFloorTex = makeStoneTileTexture("#52575a", "#3f4447", 2, 2, { veinAlpha: 0.14, cloudAlpha: 0.10, seedInit: 4107 });
  bathFloorTex.repeat.set(0.95, 0.95);
  // Kitchen floor: medium-dark cool slate grey porcelain tiles with crisp light-grey grout (matched to kitchen photo)
  const kitchenFloorTex = makeTileTexture("#666c6e", "#8e9496", 2, 2, 0.01);
  kitchenFloorTex.repeat.set(1.35, 1.35);
  // Bathroom walls: warm off-white horizontal travertine-veined rectangular ceramic wall tiles (real album match)
  const bathWallTileTex = makeLinearWallTileTexture("#e2e0da", "#bab8b0", 2, 4);
  bathWallTileTex.repeat.set(1.15, 2.0);
  // Kitchen backsplash walls: glossy large horizontal off-white ceramic tiles (matched to kitchen photo)
  const kitchenWallTileTex = makeTileTexture("#ecece8", "#c6c8c3", 2, 4, 0.004);
  kitchenWallTileTex.repeat.set(1.2, 2.0);
  // Balcony deck: warm beige-sand square ceramic tiles (matched to balcony photo)
  const balconyTileTex = makeTileTexture("#cbc1ac", "#9f9582", 4, 4, 0.009);
  balconyTileTex.repeat.set(1.8, 1.3);
  // Doors, doorframes & skirting: muted ash-taupe vertical wood grain (matched to both photos)
  const woodDoorTex = makeWoodGrainTexture("#8d7f72", "#685c50");

  // Materials
  const mats = {
    livingFloor: new THREE.MeshStandardMaterial({ map: livingTileTex, roughness: 0.54, metalness: 0.04 }),
    hallFloor: new THREE.MeshStandardMaterial({ map: livingTileTex, color: 0xf7f8f8, roughness: 0.54, metalness: 0.04 }),
    bathFloor: new THREE.MeshStandardMaterial({ map: bathFloorTex, roughness: 0.52, metalness: 0.05 }),
    kitchenFloor: new THREE.MeshStandardMaterial({ map: kitchenFloorTex, roughness: 0.58, metalness: 0.04 }),
    balconyFloor: new THREE.MeshStandardMaterial({ map: balconyTileTex, roughness: 0.82, metalness: 0.02 }),
    verifiedWall: new THREE.MeshStandardMaterial({ color: 0xf6f6f4, roughness: 0.86, metalness: 0.0 }),
    verifiedWallTop: new THREE.MeshStandardMaterial({ color: 0x3b4442, roughness: 0.8 }),
    provisionalWall: new THREE.MeshStandardMaterial({ color: 0xf3f3f0, roughness: 0.88, metalness: 0.0 }),
    bathWallTile: new THREE.MeshStandardMaterial({ map: bathWallTileTex, roughness: 0.42, metalness: 0.03 }),
    kitchenWallTile: new THREE.MeshStandardMaterial({ map: kitchenWallTileTex, roughness: 0.24, metalness: 0.05 }),
    kitCabUpper: new THREE.MeshStandardMaterial({ color: 0xc2b29d, roughness: 0.44, metalness: 0.05 }),
    kitCabLower: new THREE.MeshStandardMaterial({ color: 0x9f9280, roughness: 0.48, metalness: 0.05 }),
    kitToeKick: new THREE.MeshStandardMaterial({ color: 0x4b4238, roughness: 0.65 }),
    kitWorktop: new THREE.MeshStandardMaterial({ color: 0xf6f5f1, roughness: 0.28, metalness: 0.02 }),
    hobGlass: new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.12, metalness: 0.25 }),
    stainless: new THREE.MeshStandardMaterial({ color: 0xc5cacd, roughness: 0.26, metalness: 0.82 }),
    balconyCurb: new THREE.MeshStandardMaterial({ color: 0xbcb29d, roughness: 0.72 }),
    pebbles: new THREE.MeshStandardMaterial({ color: 0xd5d2c8, roughness: 0.92 }),
    acOutdoor: new THREE.MeshStandardMaterial({ color: 0xe6e4dc, roughness: 0.55, metalness: 0.12 }),
    balCeilingSlat: new THREE.MeshStandardMaterial({ color: 0xb9aa96, roughness: 0.55, metalness: 0.15 }),
    marbleThreshold: new THREE.MeshStandardMaterial({ color: 0xf2f1ec, roughness: 0.28, metalness: 0.04 }),
    darkColumn: new THREE.MeshStandardMaterial({ color: 0x4b4844, roughness: 0.72, metalness: 0.08 }),
    skirting: new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0x8d8072, roughness: 0.62, metalness: 0.04 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xfafaf8, roughness: 0.9, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xb7ded7, transparent: true, opacity: 0.30, roughness: 0.08, metalness: 0.12, side: THREE.DoubleSide }),
    frostedGlass: new THREE.MeshPhysicalMaterial({ color: 0xcad6d8, transparent: true, opacity: 0.66, roughness: 0.6, side: THREE.DoubleSide }),
    mirrorGlass: new THREE.MeshStandardMaterial({ color: 0xd9e1e3, roughness: 0.08, metalness: 0.88 }),
    frameAlum: new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.34, metalness: 0.68 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd8dcde, roughness: 0.18, metalness: 0.9 }),
    ceramicWhite: new THREE.MeshStandardMaterial({ color: 0xf9f9f7, roughness: 0.22, metalness: 0.03 }),
    stoneCounter: new THREE.MeshStandardMaterial({ color: 0x626567, roughness: 0.45, metalness: 0.06 }),
    vanityWood: new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0xc7b4a0, roughness: 0.56, metalness: 0.04 }),
    swingDoor: new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0xa29384, roughness: 0.58, metalness: 0.04 }),
    doorFrameWood: new THREE.MeshStandardMaterial({ map: woodDoorTex, color: 0x8f8173, roughness: 0.6, metalness: 0.04 }),
    doorHandle: new THREE.MeshStandardMaterial({ color: 0xd4d8db, roughness: 0.22, metalness: 0.88 }),
    sliderDoor: new THREE.MeshPhysicalMaterial({ color: 0xb4dbd3, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.16 }),
    sliderFrame: new THREE.MeshStandardMaterial({ color: 0x1f1d1b, roughness: 0.32, metalness: 0.68 }),
    acPlatform: new THREE.MeshStandardMaterial({ color: 0xc4c7c5, roughness: 0.9 })
  };

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0xcabca8, 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff4e0, 1.05);
  sunLight.castShadow = true;
  const isCompactShadow = window.matchMedia("(max-width: 900px), (max-width: 1024px) and (pointer: coarse)").matches;
  const shadowMapRes = Math.min(isCompactShadow ? 2048 : 4096, renderer.capabilities.maxTextureSize || 2048);
  sunLight.shadow.mapSize.set(shadowMapRes, shadowMapRes);
  sunLight.shadow.radius = 1.5;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 35;
  sunLight.shadow.camera.left = -9;
  sunLight.shadow.camera.right = 9;
  sunLight.shadow.camera.top = 9;
  sunLight.shadow.camera.bottom = -9;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const interiorLightsGroup = new THREE.Group();
  const roomLightCoords = [
    [1.2, 2.82, 1.6],
    [1.2, 2.82, 4.4],
    [-0.9, 2.82, 2.5],
    [3.25, 2.82, 1.3],
    [3.65, 2.82, 4.5],
    [5.8, 2.82, 3.3]
  ];
  const interiorPointLights = [];
  for (const [lx, ly, lz] of roomLightCoords) {
    const pt = new THREE.PointLight(0xffdfb0, 0.0, 7.5, 1.6);
    pt.position.set(lx, ly, lz);
    interiorLightsGroup.add(pt);
    interiorPointLights.push(pt);
  }
  unitInteriorRoot.add(interiorLightsGroup);

  scene.add(sunLight.target);

  // --- Kai Tak First-Principles Astronomical Solar Engine (22.334°N, 114.203°E, HKT UTC+8) ---
  function computeKaiTakSun(dayOfYear, hourHkt) {
    const lat = THREE.MathUtils.degToRad(SITE_CONST.latitudeDeg);
    const lng = SITE_CONST.longitudeDeg;
    const tz = SITE_CONST.timezoneHours;
    const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (hourHkt - 12) / 24);
    const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
      - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
    const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
      - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
      - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
    const tst = hourHkt * 60 + eqtime + 4 * lng - 60 * tz;
    const ha = THREE.MathUtils.degToRad(tst / 4 - 180);
    const cosZ = THREE.MathUtils.clamp(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha), -1, 1);
    const altRad = Math.PI / 2 - Math.acos(cosZ);
    const east = -Math.cos(decl) * Math.sin(ha);
    const north = Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(ha);
    const azRad = (Math.atan2(east, north) + 2 * Math.PI) % (2 * Math.PI);
    const azDeg = THREE.MathUtils.radToDeg(azRad);
    const altDeg = THREE.MathUtils.radToDeg(altRad);
    const phiX = THREE.MathUtils.degToRad(azDeg - SITE_CONST.bearingXDeg);
    const ca = Math.cos(altRad);
    return {
      azDeg,
      altDeg,
      isAboveHorizon: altDeg > 0.1,
      sunDirThree: [ca * Math.cos(phiX), Math.sin(altRad), ca * Math.sin(phiX)]
    };
  }

  function doyToMonthDay(doy) {
    const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let d = Math.max(1, Math.min(365, Math.round(doy)));
    let m = 0;
    while (m < 11 && d > days[m]) { d -= days[m]; m++; }
    return `${m + 1}/${d}`;
  }

  function formatMinutesHkt(mins) {
    const m = Math.round(mins);
    const hh = String(Math.floor(m / 60)).padStart(2, "0");
    const mm = String(m % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  // --- Exact 3D Prism Ray-Caster (Tower 1 + Tower 2 + Phase 1 + Kai Tak Surrounds) ---
  function makePrismSpec(id, source, polyXZ, yMin, yMax, meta = {}) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of polyXZ) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    return {
      id, source, polyXZ, yMin, yMax, minX, maxX, minZ, maxZ,
      name: meta.name || id,
      roofMpd: meta.roofMpd != null ? meta.roofMpd : (yMax + 88.5)
    };
  }

  function pointInPolyXZ(x, z, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], zi = poly[i][1];
      const xj = poly[j][0], zj = poly[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function scalePolyAbout(poly, center, s) {
    const cx = center[0], cz = center[1];
    return poly.map(([x, z]) => [cx + (x - cx) * s, cz + (z - cz) * s]);
  }

  const REMOTE_HIGH_PRISMS = [];
  const towerPrismsCache = new Map();
  let remotePrismsReady = false;

  function buildRemotePrismsIfNeeded() {
    if (remotePrismsReady || !TOWER_MASSING) return;
    REMOTE_HIGH_PRISMS.length = 0;
    for (const b of [...(TOWER_MASSING.estatePhase1 || []), ...(TOWER_MASSING.surroundings || [])]) {
      const y0 = b.baseMpd - 88.50;
      const roof = b.parapetMpd != null ? b.parapetMpd : b.roofMpd;
      const y1 = roof - 88.50;
      const srcType = b.raySource || (b.category === "estate_p1" ? "estate_p1" : "ext_public");
      REMOTE_HIGH_PRISMS.push(makePrismSpec(b.id, srcType, b.footprintXZ, y0, y1, {
        name: b.name,
        roofMpd: roof
      }));
      if (b.topRoofMpd && b.topRoofMpd > roof && b.centerXZ) {
        const cp = scalePolyAbout(b.footprintXZ, b.centerXZ, 0.45);
        REMOTE_HIGH_PRISMS.push(makePrismSpec(b.id + "_core", srcType, cp, y1, b.topRoofMpd - 88.50, {
          name: b.name + " 天台",
          roofMpd: b.topRoofMpd
        }));
      }
    }
    remotePrismsReady = true;
  }

  function getUnitRayPrisms(stack, floor) {
    if (!TOWER_MASSING) return null;
    buildRemotePrismsIfNeeded();
    const key = `${stack.tower}_${floor}`;
    if (towerPrismsCache.has(key)) return towerPrismsCache.get(key);
    const fY = getFloorY(floor);
    const cH = getCeilingHeight(floor);
    const slabAbove = fY + cH;
    const isT1 = stack.tower === 1;
    const own = isT1 ? TOWER_MASSING.tower1 : TOWER_MASSING.tower2;
    const other = isT1 ? TOWER_MASSING.tower2 : TOWER_MASSING.tower1;
    const otherNum = isT1 ? 2 : 1;
    const mainPrisms = [
      makePrismSpec(`own_above_${key}`, "own_above", own.fullXZ, slabAbove, ELEV.parapetY, {
        name: `第 ${stack.tower} 座樓上／鄰翼`,
        roofMpd: 121.6
      }),
      makePrismSpec(`own_core_${key}`, "own_wing", own.roofCoreXZ, ELEV.roofY, ELEV.topRoofY, {
        name: `第 ${stack.tower} 座天台機電房`,
        roofMpd: 130.5
      }),
      makePrismSpec(`other_body_${key}`, "other_tower", other.fullXZ, ELEV.floor5Y, ELEV.parapetY, {
        name: `第 ${otherNum} 座大樓`,
        roofMpd: 121.6
      }),
      makePrismSpec(`other_core_${key}`, "other_tower", other.roofCoreXZ, ELEV.roofY, ELEV.topRoofY, {
        name: `第 ${otherNum} 座天台`,
        roofMpd: 130.5
      })
    ];
    const sameFloorPrisms = [
      makePrismSpec(`own_same_${key}`, "own_wing", own.fullXZ, fY, slabAbove, {
        name: `第 ${stack.tower} 座同層鄰翼`,
        roofMpd: 88.5 + slabAbove
      })
    ];
    const pack = { mainPrisms, sameFloorPrisms, fY, cH, slabAbove };
    towerPrismsCache.set(key, pack);
    return pack;
  }

  function tracePrismListHit(origin, dir, prisms, bestHit, { skipOverhang = false, fY = 0, slabAbove = 3.15 } = {}) {
    const [ox, oy, oz] = origin;
    const [dx, dy, dz] = dir;
    if (dy <= 0.001) return bestHit;
    const horizLen = Math.hypot(dx, dz);
    for (const p of prisms) {
      const tLow = (p.yMin - oy) / dy;
      const tHigh = (p.yMax - oy) / dy;
      const tY0 = Math.max(0.02, Math.min(tLow, tHigh));
      const tY1 = Math.max(tLow, tHigh);
      if (tY1 < 0.02 || tY0 > tY1) continue;
      if (bestHit && tY0 >= bestHit.dist) continue;

      let tMinB = tY0, tMaxB = tY1;
      if (Math.abs(dx) < 1e-8) {
        if (ox < p.minX || ox > p.maxX) continue;
      } else {
        const tx1 = (p.minX - ox) / dx, tx2 = (p.maxX - ox) / dx;
        tMinB = Math.max(tMinB, Math.min(tx1, tx2));
        tMaxB = Math.min(tMaxB, Math.max(tx1, tx2));
      }
      if (Math.abs(dz) < 1e-8) {
        if (oz < p.minZ || oz > p.maxZ) continue;
      } else {
        const tz1 = (p.minZ - oz) / dz, tz2 = (p.maxZ - oz) / dz;
        tMinB = Math.max(tMinB, Math.min(tz1, tz2));
        tMaxB = Math.min(tMaxB, Math.max(tz1, tz2));
      }
      if (tMaxB < tMinB) continue;

      const ts = [];
      if (pointInPolyXZ(ox + tY0 * dx, oz + tY0 * dz, p.polyXZ)) ts.push(tY0);
      const poly = p.polyXZ;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const ax = poly[j][0], az = poly[j][1];
        const ex = poly[i][0] - ax, ez = poly[i][1] - az;
        const det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-9) continue;
        const rx = ax - ox, rz = az - oz;
        const t = (rx * ez - rz * ex) / det;
        const u = (rx * dz - rz * dx) / det;
        if (t > 0.02 && u >= -1e-4 && u <= 1 + 1e-4) ts.push(t);
      }
      if (ts.length < 2) continue;
      ts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < ts.length; k += 2) {
        const ta = Math.max(ts[k], tY0);
        const tb = Math.min(ts[k + 1], tY1);
        if (ta <= tb && tb > 0.02) {
          const hitT = ta > 0.02 ? ta : 0.02;
          let src = p.source;
          if (src === "own_above") {
            const isOverhang = (horizLen * ta < 0.25 || hitT < 3.8) && (oy + hitT * dy <= slabAbove + 0.35);
            if (skipOverhang && isOverhang) continue;
            src = isOverhang ? "own_overhang" : "own_wing";
          }
          if (!bestHit || hitT < bestHit.dist) {
            bestHit = { hit: true, dist: hitT, source: src, id: p.id, name: p.name, roofMpd: p.roofMpd };
          }
          break;
        }
      }
    }
    return bestHit;
  }

  function traceUnitRay(stack, floor, obsKey, dir, opts = {}) {
    if (!TOWER_MASSING) return { hit: false, dist: Infinity, source: "clear" };
    const st = stack || getActiveStack();
    const fl = floor != null ? floor : state.activeFloor;
    const obs = st.obsPoints[obsKey] || st.obsPoints.living_balcony;
    const pack = getUnitRayPrisms(st, fl);
    const [dx, dy, dz] = dir;
    if (dy <= 0.001) return { hit: false, dist: Infinity, source: "horizon" };

    const bearing = obs.facingBearingDeg ?? st.facingBearingDeg;
    const radN = THREE.MathUtils.degToRad(bearing - SITE_CONST.bearingXDeg);
    const nx = Math.cos(radN), nz = Math.sin(radN);
    if (opts.checkBackwall !== false && (dx * nx + dz * nz) <= 0.005) {
      return { hit: true, dist: 0, source: "backwall" };
    }
    const oy = pack.fY + 1.40;
    const originMain = [obs.xz[0], oy, obs.xz[1]];
    let bestHit = null;
    if (opts.onlyRemote) {
      bestHit = tracePrismListHit(originMain, dir, pack.mainPrisms.slice(2), bestHit, { fY: pack.fY, slabAbove: pack.slabAbove });
    } else {
      bestHit = tracePrismListHit(originMain, dir, pack.mainPrisms, bestHit, {
        skipOverhang: !!opts.skipOverhang,
        fY: pack.fY,
        slabAbove: pack.slabAbove
      });
      const sfXz = (obs.recessM > 0 && st.obsPoints.balcony_rail) ? st.obsPoints.balcony_rail.xz : obs.xz;
      bestHit = tracePrismListHit([sfXz[0], oy, sfXz[1]], dir, pack.sameFloorPrisms, bestHit, {
        fY: pack.fY,
        slabAbove: pack.slabAbove
      });
    }
    if (opts.includeSurroundings !== false && REMOTE_HIGH_PRISMS.length) {
      bestHit = tracePrismListHit(originMain, dir, REMOTE_HIGH_PRISMS, bestHit, { fY: pack.fY, slabAbove: pack.slabAbove });
    }
    return bestHit || { hit: false, dist: Infinity, source: "clear" };
  }

  function getObsDisplayPoint(st = getActiveStack(), obsKey = state.polarObsKey, fl = state.activeFloor) {
    const obs = st.obsPoints[obsKey] || st.obsPoints.living_balcony;
    return [obs.xz[0], getFloorY(fl) + 1.40, obs.xz[1]];
  }

  function makeTowerFacadeTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    // Crisp warm ivory architectural plaster so cast shadows read cleanly across facades
    ctx.fillStyle = "#f2ebdc";
    ctx.fillRect(0, 0, 512, 512);
    const floors = 4; // 4 x 3.15m = 12.60m per tile vertically
    const fh = 512 / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = f * fh;
      if (f % 2 === 1) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.025)";
        ctx.fillRect(0, y0, 512, fh);
      }
      // Ultra-subtle thin horizontal floor-slab seam (no dark window patches)
      ctx.fillStyle = "#ded5c5";
      ctx.fillRect(0, y0, 512, 5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  const towerFacadeTex = makeTowerFacadeTexture();
  const towerMats = {
    facade: new THREE.MeshStandardMaterial({
      map: towerFacadeTex, color: 0xffffff, roughness: 0.90, metalness: 0.0,
      side: THREE.FrontSide
    }),
    facadeT2: new THREE.MeshStandardMaterial({
      map: towerFacadeTex, color: 0xe8d7bf, roughness: 0.90, metalness: 0.0,
      side: THREE.FrontSide
    }),
    roof: new THREE.MeshStandardMaterial({ color: 0xb6afa3, roughness: 0.90, metalness: 0.0, side: THREE.FrontSide }),
    emCore: new THREE.MeshStandardMaterial({ color: 0x9e5638, roughness: 0.85, metalness: 0.0, side: THREE.FrontSide }),
    podium: new THREE.MeshStandardMaterial({ color: 0x8e96a0, roughness: 0.92, metalness: 0.0, side: THREE.FrontSide }),
    ground: new THREE.MeshStandardMaterial({ color: 0xbec7be, roughness: 0.96, metalness: 0.0 }),
    shadowProxy: new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide
    })
  };

  function extrudeFootprint(pointsXZ, yBottom, yTop, material, { castShadow = true, receiveShadow = true, isWallUV = true } = {}) {
    const shape = new THREE.Shape(pointsXZ.map(([x, z]) => new THREE.Vector2(x, -z)));
    const depth = Math.max(0.05, yTop - yBottom);
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, yBottom, 0);
    geo.computeVertexNormals();
    if (isWallUV && geo.attributes.uv && geo.attributes.normal) {
      const pos = geo.attributes.position;
      const norm = geo.attributes.normal;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
        if (Math.abs(ny) > 0.7) {
          uv.setXY(i, 0.05, 0.02); // solid concrete cap on roofs/slabs
        } else {
          const horiz = Math.abs(nx) > Math.abs(nz) ? vz : vx;
          uv.setXY(i, horiz / 14.0, vy / 12.60); // 4 * 3.15m per tile
        }
      }
      uv.needsUpdate = true;
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }

  const towersGroup = new THREE.Group();
  towersGroup.visible = false;
  const t1BelowGroup = new THREE.Group();
  const t1AboveGroup = new THREE.Group();
  const t1AboveBodyGroup = new THREE.Group();
  const t1RoofCoreGroup = new THREE.Group();
  t1AboveGroup.add(t1AboveBodyGroup, t1RoofCoreGroup);
  const t2BelowGroup = new THREE.Group();
  const t2AboveGroup = new THREE.Group();
  const t2AboveBodyGroup = new THREE.Group();
  const t2RoofCoreGroup = new THREE.Group();
  t2AboveGroup.add(t2AboveBodyGroup, t2RoofCoreGroup);
  const estatePhase1Group = new THREE.Group();
  const surroundingsGroup = new THREE.Group();
  const siteBaseGroup = new THREE.Group();
  const activeObsMarkerGroup = new THREE.Group();

  // Generic mirror-safe interior upper balcony slab + window lintel shadow proxy (attached to unitInteriorRoot)
  const unitOverhangProxyGroup = new THREE.Group();
  unitOverhangProxyGroup.add(extrudeFootprint(
    [[-0.35, 5.75], [2.85, 5.75], [2.85, 7.60], [-0.35, 7.60]],
    3.04, 3.30, towerMats.shadowProxy, { castShadow: true, receiveShadow: false, isWallUV: false }
  ));
  unitOverhangProxyGroup.add(extrudeFootprint(
    [[2.40, 4.95], [7.20, 4.95], [7.20, 6.20], [2.40, 6.20]],
    3.04, 3.30, towerMats.shadowProxy, { castShadow: true, receiveShadow: false, isWallUV: false }
  ));
  unitInteriorRoot.add(unitOverhangProxyGroup);

  // World macro shadow proxy group (only for cut floor macro continuity if needed)
  const shadowProxyGroup = new THREE.Group();
  scene.add(shadowProxyGroup);

  const towerEdgeMat = new THREE.LineBasicMaterial({ color: 0x2c3a47, transparent: true, opacity: 0.28 });
  function addTowerMeshWithEdges(group, mesh) {
    group.add(mesh);
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), towerEdgeMat));
    return mesh;
  }

  function makeNorthCompass(scale = 1) {
    const g = new THREE.Group();
    const northBearingRad = THREE.MathUtils.degToRad(-SITE_CONST.bearingXDeg);
    const nx = Math.cos(northBearingRad), nz = Math.sin(northBearingRad);
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 1.3 * scale);
    arrowShape.lineTo(-0.45 * scale, -0.7 * scale);
    arrowShape.lineTo(0, -0.35 * scale);
    arrowShape.lineTo(0.45 * scale, -0.7 * scale);
    arrowShape.closePath();
    const geo = new THREE.ExtrudeGeometry(arrowShape, { depth: 0.06 * scale, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x164e3f, roughness: 0.5 }));
    mesh.rotation.y = Math.atan2(-nx, -nz);
    g.add(mesh);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.45 * scale, 1.62 * scale, 32),
      new THREE.MeshBasicMaterial({ color: 0x164e3f, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02 * scale;
    g.add(ring);
    return g;
  }

  const p1StoneMat = new THREE.MeshStandardMaterial({ color: 0xdcc3a5, roughness: 0.90, metalness: 0.0, side: THREE.FrontSide });
  const p1PodMat = new THREE.MeshStandardMaterial({ color: 0x8d959f, roughness: 0.92, metalness: 0.0, side: THREE.FrontSide });
  const p1CoreMat = new THREE.MeshStandardMaterial({ color: 0x93553b, roughness: 0.85, metalness: 0.0, side: THREE.FrontSide });
  const extLineMat = new THREE.LineBasicMaterial({ color: 0x2c3a47, transparent: true, opacity: 0.36 });
  function addMassingBuildingMesh(group, b, bodyMat, coreMat) {
    const y0 = b.baseMpd - 88.50;
    const roof = b.parapetMpd != null ? b.parapetMpd : b.roofMpd;
    const y1 = roof - 88.50;
    const m = extrudeFootprint(b.footprintXZ, y0, y1, bodyMat, { castShadow: true, receiveShadow: true, isWallUV: false });
    group.add(m);
    const eGeo = new THREE.EdgesGeometry(m.geometry, 32);
    group.add(new THREE.LineSegments(eGeo, extLineMat));
    if (b.topRoofMpd && b.topRoofMpd > roof && b.centerXZ) {
      const cp = scalePolyAbout(b.footprintXZ, b.centerXZ, 0.45);
      const cm = extrudeFootprint(cp, y1, b.topRoofMpd - 88.50, coreMat || bodyMat, { castShadow: true, receiveShadow: true, isWallUV: false });
      group.add(cm);
    }
  }

  function clearGroupMeshes(group) {
    while (group.children.length) {
      const ch = group.children.pop();
      if (ch.geometry) ch.geometry.dispose();
    }
  }

  let lastBuiltSliceFloorKey = "";
  function updateActiveObsMarker() {
    clearGroupMeshes(activeObsMarkerGroup);
    if (!TOWER_MASSING) return;
    const st = getActiveStack();
    const fY = getFloorY(state.activeFloor);
    const obsBal = st.obsPoints.balcony_rail || st.obsPoints.living_balcony;
    const obsCur = st.obsPoints[state.polarObsKey] || obsBal;
    const bearing = obsCur.facingBearingDeg ?? st.facingBearingDeg;
    const rad = THREE.MathUtils.degToRad(bearing - SITE_CONST.bearingXDeg);
    const ox = obsCur.xz[0], oz = obsCur.xz[1];

    const ringGeo = new THREE.RingGeometry(0.65, 1.05, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xd97706, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(ox, fY + 0.12, oz);
    activeObsMarkerGroup.add(ring);

    const postGeo = new THREE.CylinderGeometry(0.18, 0.18, 2.2, 12);
    const post = new THREE.Mesh(postGeo, new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x92400e, emissiveIntensity: 0.45 }));
    post.position.set(ox, fY + 1.2, oz);
    activeObsMarkerGroup.add(post);

    const tipPts = [
      new THREE.Vector3(ox, fY + 1.4, oz),
      new THREE.Vector3(ox + Math.cos(rad) * 3.8, fY + 1.4, oz + Math.sin(rad) * 3.8)
    ];
    activeObsMarkerGroup.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(tipPts),
      new THREE.LineBasicMaterial({ color: 0xf59e0b })
    ));
  }

  function updateFloorSliceGeometry(force = false) {
    if (!TOWER_MASSING) return;
    const floorKey = `${state.activeTower}_${state.activeFloor}`;
    if (force || floorKey !== lastBuiltSliceFloorKey) {
      lastBuiltSliceFloorKey = floorKey;
      const fY = getFloorY(state.activeFloor);
      const cH = getCeilingHeight(state.activeFloor);
      const cutBot = fY - 0.16;
      const cutTop = Math.min(fY + cH - 0.09, ELEV.parapetY - 0.25);
      const t1Cut = state.activeTower === 1 ? cutBot : cutTop;
      const t2Cut = state.activeTower === 2 ? cutBot : cutTop;

      clearGroupMeshes(t1BelowGroup);
      clearGroupMeshes(t1AboveBodyGroup);
      clearGroupMeshes(t2BelowGroup);
      clearGroupMeshes(t2AboveBodyGroup);

      addTowerMeshWithEdges(t1BelowGroup, extrudeFootprint(TOWER_MASSING.tower1.fullXZ, ELEV.transferPlateBottomY, t1Cut, towerMats.facade));
      addTowerMeshWithEdges(t1AboveBodyGroup, extrudeFootprint(TOWER_MASSING.tower1.fullXZ, t1Cut, ELEV.parapetY, towerMats.facade));
      addTowerMeshWithEdges(t2BelowGroup, extrudeFootprint(TOWER_MASSING.tower2.fullXZ, ELEV.transferPlateBottomY, t2Cut, towerMats.facadeT2));
      addTowerMeshWithEdges(t2AboveBodyGroup, extrudeFootprint(TOWER_MASSING.tower2.fullXZ, t2Cut, ELEV.parapetY, towerMats.facadeT2));
    }
    updateActiveObsMarker();
  }

  let skylineBuilt = false;
  let skylinePromise = null;
  function buildSkylineSceneOnce() {
    if (skylineBuilt || !TOWER_MASSING) return;
    skylineBuilt = true;
    buildRemotePrismsIfNeeded();

    const t1CoreCenter = [
      TOWER_MASSING.tower1.roofCoreXZ.reduce((s, p) => s + p[0], 0) / 4,
      TOWER_MASSING.tower1.roofCoreXZ.reduce((s, p) => s + p[1], 0) / 4
    ];
    const t1InnerCore = TOWER_MASSING.tower1.roofCoreXZ.map(([x, z]) => [
      t1CoreCenter[0] + (x - t1CoreCenter[0]) * 0.62,
      t1CoreCenter[1] + (z - t1CoreCenter[1]) * 0.62
    ]);
    t1RoofCoreGroup.add(extrudeFootprint(TOWER_MASSING.tower1.roofCoreXZ, ELEV.roofY, ELEV.upperRoofY, towerMats.emCore, { isWallUV: false }));
    t1RoofCoreGroup.add(extrudeFootprint(t1InnerCore, ELEV.upperRoofY, ELEV.topRoofY, towerMats.emCore, { isWallUV: false }));

    const t2CoreCenter = [
      TOWER_MASSING.tower2.roofCoreXZ.reduce((s, p) => s + p[0], 0) / 4,
      TOWER_MASSING.tower2.roofCoreXZ.reduce((s, p) => s + p[1], 0) / 4
    ];
    const t2InnerCore = TOWER_MASSING.tower2.roofCoreXZ.map(([x, z]) => [
      t2CoreCenter[0] + (x - t2CoreCenter[0]) * 0.62,
      t2CoreCenter[1] + (z - t2CoreCenter[1]) * 0.62
    ]);
    t2RoofCoreGroup.add(extrudeFootprint(TOWER_MASSING.tower2.roofCoreXZ, ELEV.roofY, ELEV.upperRoofY, towerMats.emCore, { isWallUV: false }));
    t2RoofCoreGroup.add(extrudeFootprint(t2InnerCore, ELEV.upperRoofY, ELEV.topRoofY, towerMats.emCore, { isWallUV: false }));

    addTowerMeshWithEdges(siteBaseGroup, extrudeFootprint(TOWER_MASSING.podiumXZ, ELEV.groundY, ELEV.floor5Y, towerMats.podium, { isWallUV: false }));
    const siteGround = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), towerMats.ground);
    siteGround.rotation.x = -Math.PI / 2;
    siteGround.position.set(22, ELEV.groundY, 22);
    siteGround.receiveShadow = true;
    siteBaseGroup.add(siteGround);

    for (const r of [200, 500, 800]) {
      const ringGeo = new THREE.RingGeometry(r - 0.8, r + 0.8, 96);
      const ringMesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x6f7e74, side: THREE.DoubleSide, transparent: true, opacity: 0.42 }));
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(24, ELEV.groundY + 0.08, 22);
      siteBaseGroup.add(ringMesh);
    }
    for (const deg of [0, 90, 180, 270]) {
      const rad = THREE.MathUtils.degToRad(deg - SITE_CONST.bearingXDeg);
      const tickPts = [
        new THREE.Vector3(24 + Math.cos(rad) * 180, ELEV.groundY + 0.12, 22 + Math.sin(rad) * 180),
        new THREE.Vector3(24 + Math.cos(rad) * 840, ELEV.groundY + 0.12, 22 + Math.sin(rad) * 840)
      ];
      const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
      siteBaseGroup.add(new THREE.Line(tickGeo, new THREE.LineBasicMaterial({ color: deg === 0 ? 0x164e3f : 0x6f7e74, transparent: true, opacity: 0.45 })));
    }
    const podiumCompass = makeNorthCompass(3.2);
    podiumCompass.position.set(6, ELEV.floor5Y + 0.06, 36);
    siteBaseGroup.add(podiumCompass);

    for (const b of (TOWER_MASSING.estatePhase1 || [])) {
      addMassingBuildingMesh(estatePhase1Group, b, b.id === "p1_podium" ? p1PodMat : p1StoneMat, p1CoreMat);
    }
    const catMats = {
      commercial: new THREE.MeshStandardMaterial({ color: 0x8eaac4, roughness: 0.84, metalness: 0.05, side: THREE.FrontSide }),
      private_residential: new THREE.MeshStandardMaterial({ color: 0xc8beb0, roughness: 0.90, metalness: 0.0, side: THREE.FrontSide }),
      public_housing: new THREE.MeshStandardMaterial({ color: 0xb6c0c9, roughness: 0.92, metalness: 0.0, side: THREE.FrontSide }),
      gic: new THREE.MeshStandardMaterial({ color: 0x9ab09e, roughness: 0.92, metalness: 0.0, side: THREE.FrontSide })
    };
    for (const b of (TOWER_MASSING.surroundings || [])) {
      addMassingBuildingMesh(surroundingsGroup, b, catMats[b.category] || catMats.public_housing, null);
    }

    towersGroup.add(siteBaseGroup, t1BelowGroup, t1AboveGroup, t2BelowGroup, t2AboveGroup, estatePhase1Group, surroundingsGroup, activeObsMarkerGroup);
    updateFloorSliceGeometry(true);
  }

  scene.add(towersGroup);

  async function ensureSkylineLoaded() {
    if (TOWER_MASSING) {
      buildSkylineSceneOnce();
      return TOWER_MASSING;
    }
    if (!skylinePromise) {
      showToast("⏳ 正在載入啟德天際線 3D 模型...");
      skylinePromise = fetch("data/skyline_1e1.json")
        .then(r => {
          if (!r.ok) throw new Error("skyline_1e1.json HTTP " + r.status);
          return r.json();
        })
        .then(data => {
          TOWER_MASSING = data;
          buildSkylineSceneOnce();
          applyModeVisuals();
          updateLighting();
          return data;
        });
    }
    return skylinePromise;
  }

  // --- Polar Sun-Path Precomputation & Renderer ---
  const polarCache = new Map();
  const ALT_COS = new Float64Array(90);
  const ALT_SIN = new Float64Array(90);
  for (let ie = 0; ie < 90; ie++) {
    const r = THREE.MathUtils.degToRad(ie + 0.5);
    ALT_COS[ie] = Math.cos(r);
    ALT_SIN[ie] = Math.sin(r);
  }
  function getPolarGrid(obsKey = state.polarObsKey, includeExt = state.polarIncludeSurroundings, stackArg = null, floorArg = null) {
    const st = stackArg || getActiveStack();
    const fl = floorArg != null ? floorArg : state.activeFloor;
    const key = obsKey || "living_balcony";
    const cacheKey = `${st.id}_${fl}_${key}_${includeExt ? 1 : 0}`;
    if (polarCache.has(cacheKey)) return polarCache.get(cacheKey);
    const azSteps = 240;
    const altSteps = 90;
    const cells = new Uint8Array(azSteps * altSteps);
    if (!TOWER_MASSING) {
      return { azSteps, altSteps, cells, obsKey: key, includeExt, stackId: st.id, floor: fl, pending: true };
    }

    const obs = st.obsPoints[key] || st.obsPoints.living_balcony;
    const sfXz = (obs.recessM > 0 && st.obsPoints.balcony_rail) ? st.obsPoints.balcony_rail.xz : obs.xz;
    const [ox, oz] = obs.xz;
    const pack = getUnitRayPrisms(st, fl);
    const oy = pack.fY + 1.40;
    const slabAbove = pack.slabAbove;
    const bearing = obs.facingBearingDeg ?? st.facingBearingDeg;
    const radN = THREE.MathUtils.degToRad(bearing - SITE_CONST.bearingXDeg);
    const nx = Math.cos(radN), nz = Math.sin(radN);

    const srcCode = {
      clear: 0,
      backwall: 1,
      own_overhang: 2,
      own_wing: 3,
      other_tower: 4,
      estate_p1: 5,
      ext_public: 6,
      ext_gic: 6,
      ext_commercial: 7,
      ext_private: 7
    };
    const bx = SITE_CONST.bearingXDeg;
    const prismSpecs = [];
    for (const p of pack.mainPrisms) prismSpecs.push({ prism: p, ox, oz });
    for (const p of pack.sameFloorPrisms) prismSpecs.push({ prism: p, ox: sfXz[0], oz: sfXz[1] });
    if (includeExt && REMOTE_HIGH_PRISMS.length) {
      for (const p of REMOTE_HIGH_PRISMS) prismSpecs.push({ prism: p, ox, oz });
    }

    const ts = [];
    const azIntervals = [];
    for (let ia = 0; ia < azSteps; ia++) {
      const azDeg = ia * 1.5 + 0.75;
      const phiX = THREE.MathUtils.degToRad(azDeg - bx);
      const cx = Math.cos(phiX), cz = Math.sin(phiX);
      if (cx * nx + cz * nz <= 0.005) {
        cells.fill(1, ia * altSteps, (ia + 1) * altSteps);
        continue;
      }
      azIntervals.length = 0;
      for (let pi = 0; pi < prismSpecs.length; pi++) {
        const entry = prismSpecs[pi];
        const p = entry.prism;
        const px = entry.ox, pz = entry.oz;
        let sMinB = 0.02, sMaxB = 1800;
        if (Math.abs(cx) < 1e-9) {
          if (px < p.minX || px > p.maxX) continue;
        } else {
          const tx1 = (p.minX - px) / cx, tx2 = (p.maxX - px) / cx;
          sMinB = Math.max(sMinB, Math.min(tx1, tx2));
          sMaxB = Math.min(sMaxB, Math.max(tx1, tx2));
        }
        if (Math.abs(cz) < 1e-9) {
          if (pz < p.minZ || pz > p.maxZ) continue;
        } else {
          const tz1 = (p.minZ - pz) / cz, tz2 = (p.maxZ - pz) / cz;
          sMinB = Math.max(sMinB, Math.min(tz1, tz2));
          sMaxB = Math.min(sMaxB, Math.max(tz1, tz2));
        }
        if (sMaxB < sMinB) continue;

        ts.length = 0;
        if (pointInPolyXZ(px + 0.02 * cx, pz + 0.02 * cz, p.polyXZ)) ts.push(0.02);
        const poly = p.polyXZ;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const ax = poly[j][0], az = poly[j][1];
          const ex = poly[i][0] - ax, ez = poly[i][1] - az;
          const det = cx * ez - cz * ex;
          if (Math.abs(det) < 1e-10) continue;
          const rx = ax - px, rz = az - pz;
          const s = (rx * ez - rz * ex) / det;
          const u = (rx * cz - rz * cx) / det;
          if (s > 0.02 && u >= -1e-5 && u <= 1 + 1e-5) ts.push(s);
        }
        if (ts.length < 2) continue;
        ts.sort((a, b) => a - b);
        let prev = ts[0];
        const clean = [prev];
        for (let k = 1; k < ts.length; k++) {
          if (ts[k] - prev > 1e-4) { clean.push(ts[k]); prev = ts[k]; }
        }
        for (let k = 0; k + 1 < clean.length; k += 2) {
          azIntervals.push({ sa: clean[k], sb: clean[k + 1], yMin: p.yMin, yMax: p.yMax, source: p.source });
        }
      }

      const rowOff = ia * altSteps;
      for (let ie = 0; ie < altSteps; ie++) {
        const ca = ALT_COS[ie], sa = ALT_SIN[ie];
        if (ca * (cx * nx + cz * nz) <= 0.005) { cells[rowOff + ie] = 1; continue; }
        const secAlt = 1 / ca, invSa = 1 / sa;
        let bestDist = Infinity, bestCode = 0;
        for (let hi = 0; hi < azIntervals.length; hi++) {
          const h = azIntervals[hi];
          const ta = h.sa * secAlt, tb = h.sb * secAlt;
          if (tb < 0.02) continue;
          const tEnter = Math.max(ta, (h.yMin - oy) * invSa);
          const tExit = Math.min(tb, (h.yMax - oy) * invSa);
          if (tEnter <= tExit && tExit > 0.02) {
            const dist = tEnter > 0.02 ? tEnter : 0.02;
            if (dist < bestDist) {
              bestDist = dist;
              let src = h.source;
              if (src === "own_above") {
                src = (ta < 0.1 || dist < 3.8) && (oy + dist * sa <= slabAbove + 0.35) ? "own_overhang" : "own_wing";
              }
              bestCode = srcCode[src] || 3;
            }
          }
        }
        cells[rowOff + ie] = bestCode;
      }
    }
    const grid = { azSteps, altSteps, cells, obsKey: key, includeExt, stackId: st.id, floor: fl };
    polarCache.set(cacheKey, grid);
    return grid;
  }

  function computeDaySunHours(obsKey, doy, includeExt = state.polarIncludeSurroundings, st = getActiveStack(), fl = state.activeFloor) {
    if (!TOWER_MASSING) return 0;
    let litMins = 0;
    for (let m = 320; m <= 1180; m += 5) {
      const s = computeKaiTakSun(doy, m / 60);
      if (!s.isAboveHorizon) continue;
      const hit = traceUnitRay(st, fl, obsKey, s.sunDirThree, {
        includeSurroundings: includeExt,
        checkBackwall: true
      });
      if (!hit.hit) litMins += 5;
    }
    return litMins / 60;
  }

  const polarHoursCache = new Map();
  function getSummaryHours(obsKey, selDoy, includeExt = state.polarIncludeSurroundings, st = getActiveStack(), fl = state.activeFloor) {
    const k = `${st.id}_${fl}_${obsKey}_${selDoy}_${includeExt ? 1 : 0}`;
    if (polarHoursCache.has(k)) return polarHoursCache.get(k);
    const out = {
      sel: computeDaySunHours(obsKey, selDoy, includeExt, st, fl),
      jun: computeDaySunHours(obsKey, 172, includeExt, st, fl),
      eqx: computeDaySunHours(obsKey, 80, includeExt, st, fl),
      dec: computeDaySunHours(obsKey, 355, includeExt, st, fl)
    };
    if (TOWER_MASSING) polarHoursCache.set(k, out);
    return out;
  }

  const polarBgCache = new Map();
  function getPolarBgCanvas(obsKey, W, H, includeExt = state.polarIncludeSurroundings, st = getActiveStack(), fl = state.activeFloor) {
    const cacheKey = `${st.id}_${fl}_${obsKey}_${W}_${H}_${includeExt ? 1 : 0}`;
    if (TOWER_MASSING && polarBgCache.has(cacheKey)) return polarBgCache.get(cacheKey);
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const octx = off.getContext("2d");
    const cx = W / 2, cy = H / 2;
    const R = W * 0.42;
    const projR = (altDeg) => R * Math.tan(THREE.MathUtils.degToRad((90 - altDeg) * 0.5));
    const toXY = (azDeg, altDeg) => {
      const r = projR(altDeg);
      const a = THREE.MathUtils.degToRad(azDeg);
      return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    };

    octx.save();
    octx.beginPath();
    octx.arc(cx, cy, R, 0, Math.PI * 2);
    octx.fillStyle = "#e6f3fa";
    octx.fill();
    octx.clip();

    const grid = getPolarGrid(obsKey, includeExt, st, fl);
    const dAz = 2 * Math.PI / grid.azSteps;
    const colors = {
      1: "rgba(130, 140, 145, 0.36)",
      2: "rgba(75, 92, 102, 0.62)",
      3: "rgba(92, 104, 112, 0.72)",
      4: "rgba(196, 106, 58, 0.78)",
      5: "rgba(148, 128, 102, 0.80)",
      6: "rgba(56, 118, 178, 0.78)",
      7: "rgba(128, 78, 168, 0.78)"
    };
    for (let ia = 0; ia < grid.azSteps; ia++) {
      const a0 = ia * dAz - Math.PI / 2;
      const a1 = (ia + 1) * dAz - Math.PI / 2 + 0.003;
      for (let ie = 0; ie < grid.altSteps; ie++) {
        const code = grid.cells[ia * grid.altSteps + ie];
        if (!code) continue;
        const rOut = projR(ie);
        const rIn = projR(ie + 1);
        octx.beginPath();
        octx.arc(cx, cy, rOut, a0, a1, false);
        octx.arc(cx, cy, rIn, a1, a0, true);
        octx.closePath();
        octx.fillStyle = colors[code];
        octx.fill();
      }
    }

    octx.strokeStyle = "rgba(35, 55, 48, 0.20)";
    octx.lineWidth = 1.2;
    for (const alt of [15, 30, 45, 60, 75]) {
      octx.beginPath();
      octx.arc(cx, cy, projR(alt), 0, Math.PI * 2);
      octx.stroke();
    }
    for (let deg = 0; deg < 360; deg += 30) {
      const [px, py] = toXY(deg, 0);
      octx.beginPath();
      octx.moveTo(cx, cy);
      octx.lineTo(px, py);
      octx.stroke();
    }

    const obs = st.obsPoints[obsKey] || st.obsPoints.living_balcony;
    const bearing = obs.facingBearingDeg ?? st.facingBearingDeg;
    const [nx, ny] = toXY(bearing, 0);
    octx.save();
    octx.setLineDash([7, 5]);
    octx.strokeStyle = "#0f766e";
    octx.lineWidth = 2.4;
    octx.beginPath();
    octx.moveTo(cx, cy);
    octx.lineTo(nx, ny);
    octx.stroke();
    octx.restore();
    octx.restore();

    if (TOWER_MASSING) polarBgCache.set(cacheKey, off);
    return off;
  }

  function renderPolarChart() {
    const panel = document.getElementById("polar-panel");
    if (!panel || panel.hidden) return;
    const st = getActiveStack();
    const fl = state.activeFloor;
    const canvas = document.getElementById("polar-canvas");
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    const R = W * 0.42;

    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(getPolarBgCanvas(state.polarObsKey, W, H, state.polarIncludeSurroundings, st, fl), 0, 0);

    const projR = (altDeg) => R * Math.tan(THREE.MathUtils.degToRad((90 - altDeg) * 0.5));
    const toXY = (azDeg, altDeg) => {
      const r = projR(altDeg);
      const a = THREE.MathUtils.degToRad(azDeg);
      return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    };

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    function drawSunArc(doy, strokeColor, lineWidth, dashed = false) {
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let started = false;
      for (let m = 300; m <= 1200; m += 5) {
        const s = computeKaiTakSun(doy, m / 60);
        if (!s.isAboveHorizon) { started = false; continue; }
        const [px, py] = toXY(s.azDeg, s.altDeg);
        if (!started) { ctx.moveTo(px, py); started = true; }
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawSunArc(172, "#dc2626", 2.0, true);
    drawSunArc(80, "#2563eb", 2.0, true);
    drawSunArc(355, "#0284c7", 2.0, true);
    drawSunArc(state.sunDoy, "#d97706", 3.4, false);

    for (let h = 6; h <= 18; h += 2) {
      const s = computeKaiTakSun(state.sunDoy, h);
      if (!s.isAboveHorizon) continue;
      const [px, py] = toXY(s.azDeg, s.altDeg);
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = "#92400e";
      ctx.fill();
    }

    const curSun = computeKaiTakSun(state.sunDoy, state.sunMinutes / 60);
    if (curSun.isAboveHorizon) {
      const [sx, sy] = toXY(curSun.azDeg, curSun.altDeg);
      ctx.beginPath();
      ctx.arc(sx, sy, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(245, 158, 11, 0.35)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = "#f59e0b";
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = "#2c3d37";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.font = "bold 21px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#182621";
    for (const [deg, lbl] of [[0, "N 北"], [90, "E 東"], [180, "S 南"], [270, "W 西"]]) {
      const a = THREE.MathUtils.degToRad(deg);
      const lr = R + 22;
      ctx.fillText(lbl, cx + lr * Math.sin(a), cy - lr * Math.cos(a));
    }

    const statusEl = document.getElementById("polar-status");
    const noteEl = document.getElementById("polar-note");
    if (!TOWER_MASSING) {
      statusEl.textContent = "⏳ 正在載入天際線數據...";
      statusEl.classList.remove("blocked");
      return;
    }

    const obs = st.obsPoints[state.polarObsKey] || st.obsPoints.living_balcony;
    const hit = curSun.isAboveHorizon
      ? traceUnitRay(st, fl, state.polarObsKey, curSun.sunDirThree, {
          includeSurroundings: state.polarIncludeSurroundings,
          checkBackwall: true
        })
      : { hit: true, source: "horizon" };
    const extDetail = hit.name ? `${hit.name}${hit.roofMpd ? ` (${hit.roofMpd.toFixed(1)} mPD)` : ""}` : "周邊大廈";
    const otherNum = st.tower === 1 ? 2 : 1;
    const overLabel = fl >= 32 ? "天台頂板" : `${fl + 1}/F 露台頂板`;
    const msgMap = {
      clear: `☀️ 直射陽光照射中（方位 ${curSun.azDeg.toFixed(0)}° · 仰角 ${curSun.altDeg.toFixed(1)}°）`,
      horizon: "🌙 太陽位於地平線以下（無日照）",
      backwall: `🧱 太陽在單位背面（未直射${obs.label}朝向）`,
      own_overhang: `☂️ 陰影：現正被 ${overLabel} 遮擋`,
      own_wing: `🏢 陰影：現正被第 ${st.tower} 座相鄰翼遮擋`,
      other_tower: `🏢 陰影：現正被第 ${otherNum} 座大樓遮擋！`,
      estate_p1: `🏢 陰影：現正被同屋苑「${extDetail}」遮擋！`,
      ext_public: `🏢 陰影：現正被「${extDetail}」遮擋！`,
      ext_gic: `🏛 陰影：現正被「${extDetail}」遮擋！`,
      ext_commercial: `🏙 陰影：現正被「${extDetail}」遮擋！`,
      ext_private: `🏙 陰影：現正被「${extDetail}」遮擋！`
    };
    statusEl.textContent = `T${st.tower}·${fl}${st.unit}：${msgMap[hit.source] || `陰影：被 ${extDetail} 遮擋`}`;
    statusEl.classList.toggle("blocked", hit.hit);
    if (noteEl) {
      noteEl.textContent = state.polarIncludeSurroundings
        ? `已納入 1E1 第1期（樂真樓／樂啟樓）及 62 幢啟德周邊大廈｜T${st.tower} ${fl}/F ${st.unit} 室 (${(88.5 + getFloorY(fl)).toFixed(1)} mPD)。`
        : "【僅第1/2座對照模式】只計算樂啟軒第 1 座與第 2 座互相遮擋，未計第 1 期及啟德周邊大廈。";
    }

    const hrs = getSummaryHours(state.polarObsKey, state.sunDoy, state.polarIncludeSurroundings, st, fl);
    document.getElementById("hrs-sel").textContent = hrs.sel.toFixed(1) + "h";
    document.getElementById("hrs-jun").textContent = hrs.jun.toFixed(1) + "h";
    document.getElementById("hrs-eqx").textContent = hrs.eqx.toFixed(1) + "h";
    document.getElementById("hrs-dec").textContent = hrs.dec.toFixed(1) + "h";
  }

  let activeShadowMode = "close";
  function setSunShadowFrustum(mode) {
    if (mode === activeShadowMode) return;
    activeShadowMode = mode;
    if (mode === "skyline") {
      sunLight.shadow.camera.left = -660;
      sunLight.shadow.camera.right = 660;
      sunLight.shadow.camera.top = 660;
      sunLight.shadow.camera.bottom = -660;
      sunLight.shadow.camera.near = 20;
      sunLight.shadow.camera.far = 2200;
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.28;
    } else if (mode === "tower") {
      sunLight.shadow.camera.left = -185;
      sunLight.shadow.camera.right = 185;
      sunLight.shadow.camera.top = 185;
      sunLight.shadow.camera.bottom = -185;
      sunLight.shadow.camera.near = 10;
      sunLight.shadow.camera.far = 700;
      sunLight.shadow.bias = -0.0003;
      sunLight.shadow.normalBias = 0.10;
    } else {
      sunLight.shadow.camera.left = -16;
      sunLight.shadow.camera.right = 16;
      sunLight.shadow.camera.top = 16;
      sunLight.shadow.camera.bottom = -16;
      sunLight.shadow.camera.near = 1;
      sunLight.shadow.camera.far = 65;
      sunLight.shadow.bias = -0.0003;
      sunLight.shadow.normalBias = 0.015;
    }
    sunLight.shadow.camera.updateProjectionMatrix();
  }

  function updateSolarUIReadout(sun) {
    const doyEl = document.getElementById("sun-date-label");
    const timeEl = document.getElementById("sun-time-label");
    const md = doyToMonthDay(state.sunDoy);
    const special = { 172: " (夏至)", 80: " (春分)", 266: " (秋分)", 355: " (冬至)" }[state.sunDoy] || "";
    if (doyEl) doyEl.textContent = md + special;
    if (timeEl) {
      timeEl.textContent = sun.isAboveHorizon
        ? `${formatMinutesHkt(state.sunMinutes)} HKT · 方位 ${sun.azDeg.toFixed(0)}° 仰 ${sun.altDeg.toFixed(1)}°`
        : `${formatMinutesHkt(state.sunMinutes)} HKT · 日落/地平線下`;
    }
    for (const b of document.querySelectorAll("#sun-toolbar [data-doy]")) {
      b.classList.toggle("active", Number(b.dataset.doy) === state.sunDoy);
    }
  }

  function computeUnitLocalSunDir(sunDirThree, st = getActiveStack()) {
    const obsBal = st.obsPoints.living_balcony;
    const azOut = obsBal.facingBearingDeg ?? st.facingBearingDeg;
    const outRad = THREE.MathUtils.degToRad(azOut - SITE_CONST.bearingXDeg);
    const outX = Math.cos(outRad), outZ = Math.sin(outRad);
    const mXz = (st.obsPoints.master_bed && st.obsPoints.master_bed.xz) || [obsBal.xz[0] + outZ, obsBal.xz[1] - outX];
    const dxM = mXz[0] - obsBal.xz[0], dzM = mXz[1] - obsBal.xz[1];
    const candDot = (-outZ) * dxM + outX * dzM;
    const sideX = candDot >= 0 ? -outZ : outZ;
    const sideZ = candDot >= 0 ? outX : -outX;
    const [sx, sy, sz] = sunDirThree;
    const ux = (sx * sideX + sz * sideZ) * (st.mirrorX < 0 ? -1 : 1);
    const uz = sx * outX + sz * outZ;
    return [ux, sy, uz];
  }

  function updateLighting() {
    const useTowerShadows = state.showTower1 || state.showTower2 || state.mode === "tower" || camState.distance > 28;
    const manualField = document.getElementById("manual-sun-field");
    if (manualField) manualField.hidden = state.useRealSun;

    if (state.useRealSun) {
      const sun = computeKaiTakSun(state.sunDoy, state.sunMinutes / 60);
      updateSolarUIReadout(sun);
      const tier = camState.distance > 320 ? "skyline" : (camState.distance > 28 ? "tower" : "close");
      setSunShadowFrustum(tier);
      const st = getActiveStack();
      const fY = getFloorY(state.activeFloor);
      const inInterior = unitInteriorRoot.visible && tier === "close";
      const [lx, ly, lz] = inInterior ? computeUnitLocalSunDir(sun.sunDirThree, st) : sun.sunDirThree;
      const center = tier === "skyline" ? [25, -40, 85] : (tier === "tower" ? [25, fY - 12, 24] : [2.5, 0, 3.2]);
      const radius = tier === "skyline" ? 950 : (tier === "tower" ? 320 : 24);
      sunLight.position.set(center[0] + lx * radius, center[1] + Math.max(0.05, ly) * radius, center[2] + lz * radius);
      sunLight.target.position.set(center[0], center[1], center[2]);
      sunLight.target.updateMatrixWorld();

      if (!sun.isAboveHorizon || state.mood === "evening") {
        scene.background = new THREE.Color(0x1f282c);
        hemiLight.color.setHex(0x526478);
        hemiLight.groundColor.setHex(0x3a3228);
        hemiLight.intensity = 0.44;
        sunLight.color.setHex(0x7c97c4);
        sunLight.intensity = 0.14;
        renderer.toneMappingExposure = 1.10;
        for (const pt of interiorPointLights) pt.intensity = 0.85;
      } else {
        const lowMix = THREE.MathUtils.clamp(1 - sun.altDeg / 28, 0, 1);
        const isMacro = tier === "skyline" || tier === "tower";
        scene.background = new THREE.Color(isMacro ? 0xdce6f2 : 0xeef2ec).lerp(new THREE.Color(0xf0dec8), lowMix * 0.50);
        let directFactor = THREE.MathUtils.clamp(sun.altDeg / 6, 0.25, 1.0);
        if (tier === "close" && TOWER_MASSING) {
          const hit = traceUnitRay(st, state.activeFloor, state.polarObsKey, sun.sunDirThree, {
            skipOverhang: state.showShadowProxy,
            includeSurroundings: state.polarIncludeSurroundings,
            checkBackwall: true
          });
          if (hit.hit) directFactor = 0.0;
        }
        if (isMacro) {
          hemiLight.color.setHex(0x7aa0d0);
          hemiLight.groundColor.setHex(0x3a434f);
          hemiLight.intensity = 0.40 - lowMix * 0.08;
          sunLight.color.setHex(0xfff4dc).lerp(new THREE.Color(0xffae52), lowMix * 0.65);
          sunLight.intensity = (2.65 - lowMix * 0.50) * directFactor;
          renderer.toneMappingExposure = 1.02;
        } else {
          hemiLight.color.setHex(0xb9d0eb);
          hemiLight.groundColor.setHex(0x686e75);
          hemiLight.intensity = 0.50 - lowMix * 0.08;
          sunLight.color.setHex(0xfff4dc).lerp(new THREE.Color(0xffb45c), lowMix * 0.60);
          sunLight.intensity = (2.15 - lowMix * 0.35) * directFactor;
          renderer.toneMappingExposure = 1.04;
        }
        for (const pt of interiorPointLights) pt.intensity = state.mode === "walk" ? 0.25 : 0.0;
      }
      renderPolarChart();
      return;
    }

    // Legacy manual sun-angle fallback when chk-real-sun is off
    setSunShadowFrustum(camState.distance > 320 ? "skyline" : (useTowerShadows ? "tower" : "close"));
    const rad = THREE.MathUtils.degToRad(state.sunAngleDeg);
    const radius = useTowerShadows ? 140 : 14;
    const cx = useTowerShadows ? 22 : 2.5;
    const cz = useTowerShadows ? 22 : 3.2;
    sunLight.position.set(cx + Math.cos(rad) * radius, useTowerShadows ? 115 : 11.5, cz + Math.sin(rad) * radius);
    sunLight.target.position.set(cx, 0, cz);
    sunLight.target.updateMatrixWorld();

    if (state.mood === "day") {
      scene.background = new THREE.Color(0xeef2ec);
      hemiLight.color.setHex(0xf6f9ff);
      hemiLight.groundColor.setHex(0xcabca8);
      hemiLight.intensity = 0.85;
      sunLight.color.setHex(0xfff5e4);
      sunLight.intensity = 1.05;
      renderer.toneMappingExposure = 1.08;
      for (const pt of interiorPointLights) pt.intensity = state.mode === "walk" ? 0.25 : 0.0;
    } else {
      scene.background = new THREE.Color(0x1f282c);
      hemiLight.color.setHex(0x526478);
      hemiLight.groundColor.setHex(0x3a3228);
      hemiLight.intensity = 0.42;
      sunLight.color.setHex(0x7c97c4);
      sunLight.intensity = 0.22;
      renderer.toneMappingExposure = 1.12;
      for (const pt of interiorPointLights) pt.intensity = 0.85;
    }
  }

  // Ground reference grid
  const gridGroup = new THREE.Group();
  const gridHelper = new THREE.GridHelper(16, 32, 0x99aca3, 0xd4ddd7);
  gridHelper.position.set(2.5, -0.008, 3.0);
  gridGroup.add(gridHelper);
  scene.add(gridGroup);

  // Build exact verified geometry from UNIT
  function buildMeshFromSpec(rec, material, { castShadow = false, receiveShadow = true, usePlanUV = false } = {}) {
    const geo = new THREE.BufferGeometry();
    const positions = [];
    const uvs = [];
    for (const tri of rec.triangles) {
      for (const idx of tri) {
        const p = toThree(rec.points[idx]);
        positions.push(p[0], p[1], p[2]);
        if (usePlanUV) uvs.push(p[0], p[2]);
      }
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    if (usePlanUV) geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    return m;
  }

  // Floors
  const floorsGroup = new THREE.Group();
  for (const floor of UNIT.geometry.floor_reference) {
    const mat = floor.id.includes("bathroom")
      ? mats.bathFloor
      : floor.id === "kitchen"
        ? mats.kitchenFloor
        : floor.id === "circulation_reference"
          ? mats.hallFloor
          : mats.livingFloor;
    const mesh = buildMeshFromSpec(floor, mat, { receiveShadow: true, usePlanUV: true });
    mesh.userData.roomId = floor.id;
    floorsGroup.add(mesh);

    // Subtle verified border outline
    const linePts = [];
    for (const [a, b] of floor.edges) {
      const pa = toThree(floor.points[a]);
      const pb = toThree(floor.points[b]);
      linePts.push(pa[0], 0.003, pa[2], pb[0], 0.003, pb[2]);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(linePts, 3));
    floorsGroup.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8ea095, transparent: true, opacity: 0.6 })));
  }
  unitInteriorRoot.add(floorsGroup);

  // Verified 9 Wall Bands (stored with exact bounding boxes for collision detection!)
  const verifiedWallsGroup = new THREE.Group();
  const verifiedWallBoxes = []; // { id, minX, maxX, minZ, maxZ, isProvisional }
  const verifiedWallMeshes = [];

  for (const wall of UNIT.geometry.display_cutaway) {
    const xs = wall.points.map(p => p[0]);
    const zs = wall.points.map(p => -p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const w = maxX - minX, d = maxZ - minZ;
    verifiedWallBoxes.push({ id: wall.id, minX, maxX, minZ, maxZ, provisional: false });

    const boxGeo = new THREE.BoxGeometry(w, 1, d);
    boxGeo.translate(0, 0.5, 0); // pivot at bottom Y=0
    const materials = [
      mats.verifiedWall, mats.verifiedWall,
      mats.verifiedWallTop, mats.verifiedWall,
      mats.verifiedWall, mats.verifiedWall
    ];
    const m = new THREE.Mesh(boxGeo, materials);
    m.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.wallId = wall.id;
    verifiedWallsGroup.add(m);
    verifiedWallMeshes.push(m);

    // Subtle edge lines
    const edgeGeo = new THREE.EdgesGeometry(boxGeo);
    const edgeLine = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x2c4b41, transparent: true, opacity: 0.35 }));
    m.add(edgeLine);
  }
  unitInteriorRoot.add(verifiedWallsGroup);

  // Verified Outdoor & Opening Witness Dashed Lines (always preserved)
  const witnessGroup = new THREE.Group();
  function addDashedSpec(list, colorHex) {
    for (const rec of list) {
      const pts = [];
      for (const [a, b] of rec.edges) {
        const pa = toThree(rec.points[a]);
        const pb = toThree(rec.points[b]);
        pts.push(new THREE.Vector3(pa[0], 0.012, pa[2]), new THREE.Vector3(pb[0], 0.012, pb[2]));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const l = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: colorHex, dashSize: 0.12, gapSize: 0.07 }));
      l.computeLineDistances();
      witnessGroup.add(l);
    }
  }
  addDashedSpec(UNIT.geometry.outdoor_reference, 0x9b7540);
  addDashedSpec(UNIT.geometry.opening_witness, 0x3b7285);
  unitInteriorRoot.add(witnessGroup);

  // Provisional Architectural Envelope (for true "feeling inside the flat"!)
  const envelopeGroup = new THREE.Group();
  const provisionalWallBoxes = [];
  const envelopeScalable = []; // items that clip in cutaway mode

  function addProvWall(minX, maxX, minZ, maxZ, y0 = 0, y1 = WALL_FULL_H, { collide = true, isHeader = false } = {}) {
    const w = maxX - minX, d = maxZ - minZ, h = y1 - y0;
    if (w <= 0.001 || d <= 0.001 || h <= 0.001) return;
    if (collide && y0 < 1.8) {
      provisionalWallBoxes.push({ id: "prov_env", minX, maxX, minZ, maxZ, provisional: true });
    }
    const geo = new THREE.BoxGeometry(w, h, d);
    const materials = [
      mats.provisionalWall, mats.provisionalWall,
      mats.verifiedWallTop, mats.provisionalWall,
      mats.provisionalWall, mats.provisionalWall
    ];
    const m = new THREE.Mesh(geo, materials);
    m.position.set((minX + maxX) / 2, y0 + h / 2, (minZ + maxZ) / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    envelopeGroup.add(m);
    envelopeScalable.push({ mesh: m, y0, y1, isHeader });
  }

  function addWindowUnit(minX, maxX, minZ, maxZ, y0, y1, { frosted = false, mullions = 2 } = {}) {
    const w = maxX - minX, d = maxZ - minZ, h = y1 - y0;
    const isAlongX = w >= d;
    const group = new THREE.Group();
    const glassMat = frosted ? mats.frostedGlass : mats.glass;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(isAlongX ? w : 0.018, h, isAlongX ? 0.018 : d), glassMat);
    pane.position.set((minX + maxX) / 2, y0 + h / 2, (minZ + maxZ) / 2);
    group.add(pane);

    // Frame rails (top & bottom)
    const railH = 0.045;
    for (const ry of [y0 + railH / 2, y1 - railH / 2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(isAlongX ? w : Math.max(d, 0.05), railH, isAlongX ? Math.max(d, 0.05) : d), mats.frameAlum);
      rail.position.set((minX + maxX) / 2, ry, (minZ + maxZ) / 2);
      group.add(rail);
    }
    // Vertical mullions
    for (let i = 0; i <= mullions; i++) {
      const t = i / mullions;
      const mx = isAlongX ? minX + t * w : (minX + maxX) / 2;
      const mz = isAlongX ? (minZ + maxZ) / 2 : minZ + t * d;
      const mul = new THREE.Mesh(new THREE.BoxGeometry(0.036, h, 0.036), mats.frameAlum);
      mul.position.set(mx, y0 + h / 2, mz);
      group.add(mul);
    }
    envelopeGroup.add(group);
    envelopeScalable.push({ mesh: group, y0, y1, isWindow: true });
  }

  // 1. Dining North Entrance Wall (Z = -0.25..0.0) + sealed entrance boundary & NE corner
  addProvWall(-0.25, 0.08, -0.25, 0.0);
  addProvWall(0.08, 1.05, -0.25, 0.0, 2.12, WALL_FULL_H, { isHeader: true });
  addProvWall(1.05, 2.475, -0.25, 0.0);
  addProvWall(2.40, 2.475, 0.0, 0.275);
  provisionalWallBoxes.push({ id: "entrance_exterior_boundary", minX: 0.08, maxX: 1.05, minZ: -0.25, maxZ: 0.0, provisional: true });
  // 2. Dining West Wall & Kitchen-Living Partition
  addProvWall(-0.25, 0.0, 0.0, 1.30);
  addProvWall(-0.10, 0.0, 1.30, 1.37);
  addProvWall(-0.10, 0.0, 1.37, 2.08, 2.12, WALL_FULL_H, { isHeader: true });
  addProvWall(-0.10, 0.0, 2.08, 3.65);
  // 3. Kitchen North Wall (Pipe duct step)
  addProvWall(-0.75, 0.0, 1.10, 1.30);
  addProvWall(-1.95, -0.75, 1.20, 1.30);
  // 4. Kitchen South Exterior Wall + Dark-Framed Window w/ Exhaust Fan (matched to kitchen photo)
  addProvWall(-1.95, -1.55, 3.65, 3.80);
  addProvWall(-0.25, 0.0, 3.65, 3.80);
  addProvWall(-1.55, -0.25, 3.65, 3.80, 0, 1.05);
  addProvWall(-1.55, -0.25, 3.65, 3.80, 2.25, WALL_FULL_H, { isHeader: true });
  {
    const kw = new THREE.Group();
    const x0 = -1.55, x1 = -0.25, xMid = (x0 + x1) / 2, span = x1 - x0;
    const wz = 3.71, yBot = 1.05, yTransom = 1.84, yTop = 2.25;
    for (const [fy, fh] of [[yBot + 0.025, 0.05], [yTransom, 0.05], [yTop - 0.025, 0.05]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(span, fh, 0.075), mats.frameAlum);
      bar.position.set(xMid, fy, wz);
      kw.add(bar);
    }
    for (const fx of [x0 + 0.025, xMid, x1 - 0.025]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, yTop - yBot, 0.075), mats.frameAlum);
      post.position.set(fx, (yBot + yTop) / 2, wz);
      kw.add(post);
    }
    const kGlass = new THREE.Mesh(new THREE.BoxGeometry(span - 0.06, yTop - yBot - 0.06, 0.018), mats.glass);
    kGlass.position.set(xMid, (yBot + yTop) / 2, wz);
    kw.add(kGlass);
    // White square louvered exhaust fan (抽氣扇) at top-left transom above sink (X=-0.58)
    const kFan = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.065), mats.ceramicWhite);
    kFan.position.set(-0.58, (yTransom + yTop) / 2, wz - 0.03);
    kw.add(kFan);
    const kFanFace = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.21, 0.012), new THREE.MeshStandardMaterial({ color: 0xd9dbd7, roughness: 0.7 }));
    kFanFace.position.set(-0.58, (yTransom + yTop) / 2, wz - 0.066);
    kw.add(kFanFace);
    envelopeGroup.add(kw);
    envelopeScalable.push({ mesh: kw, y0: yBot, y1: yTop, isWindow: true });
  }
  // 5. Bathroom North, East (+ Frosted Window w/ Exhaust Fan per Sales Brochure at Z=0.42..1.00), and South Walls
  addProvWall(2.40, 4.19, 0.175, 0.275);
  addProvWall(4.025, 4.19, 0.275, 0.42);
  addProvWall(4.025, 4.19, 1.00, 1.80);
  addProvWall(4.025, 4.19, 0.42, 1.00, 0, 1.15);
  addProvWall(4.025, 4.19, 0.42, 1.00, 2.28, WALL_FULL_H, { isHeader: true });
  // Bathroom Window (Sales Brochure East wall Z=0.42..1.00; dark espresso-bronze frame, frosted pane + upper white exhaust fan)
  {
    const bw = new THREE.Group();
    const wx = 4.075, z0 = 0.42, z1 = 1.00, zMid = (z0 + z1) / 2, span = z1 - z0;
    const yBot = 1.15, yMid = 1.82, yTop = 2.28;
    for (const [fy, fh] of [[yBot + 0.025, 0.05], [yMid, 0.055], [yTop - 0.025, 0.05]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.075, fh, span), mats.frameAlum);
      bar.position.set(wx, fy, zMid);
      bw.add(bar);
    }
    for (const fz of [z0 + 0.025, z1 - 0.025]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, yTop - yBot, 0.05), mats.frameAlum);
      post.position.set(wx, (yBot + yTop) / 2, fz);
      bw.add(post);
    }
    const lowGlass = new THREE.Mesh(new THREE.BoxGeometry(0.018, yMid - yBot - 0.05, span - 0.08), mats.frostedGlass);
    lowGlass.position.set(wx, (yBot + yMid) / 2, zMid);
    bw.add(lowGlass);
    const upGlass = new THREE.Mesh(new THREE.BoxGeometry(0.018, yTop - yMid - 0.05, span - 0.08), mats.frostedGlass);
    upGlass.position.set(wx, (yMid + yTop) / 2, zMid);
    bw.add(upGlass);
    const fanBody = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.25, 0.25), mats.ceramicWhite);
    fanBody.position.set(wx - 0.025, (yMid + yTop) / 2, zMid);
    bw.add(fanBody);
    const fanGrille = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.20, 0.20), new THREE.MeshStandardMaterial({ color: 0xd9dbd7, roughness: 0.7 }));
    fanGrille.position.set(wx - 0.06, (yMid + yTop) / 2, zMid);
    bw.add(fanGrille);
    envelopeGroup.add(bw);
    envelopeScalable.push({ mesh: bw, y0: yBot, y1: yTop, isWindow: true });
  }
  addProvWall(2.40, 2.60, 2.325, 2.40);
  addProvWall(2.60, 3.26, 2.325, 2.40, 2.12, WALL_FULL_H, { isHeader: true });
  addProvWall(3.26, 4.115, 2.325, 2.40);
  // 6. Bedroom 1 North Partition
  addProvWall(2.60, 2.68, 3.30, 3.375);
  addProvWall(2.68, 3.38, 3.30, 3.375, 2.12, WALL_FULL_H, { isHeader: true });
  addProvWall(3.38, 4.775, 3.30, 3.375);
  // 7. Master Entry Pocket West Door Wall
  addProvWall(3.50, 3.57, 2.40, 2.52);
  addProvWall(3.50, 3.57, 2.52, 3.22, 2.12, WALL_FULL_H, { isHeader: true });
  addProvWall(3.50, 3.57, 3.22, 3.30);
  // 8. Living South Balcony Facade Wall + fixed glass solid collider
  addProvWall(-0.25, 0.43, 5.68, 5.83);
  addProvWall(0.43, 2.24, 5.68, 5.83, 2.12, WALL_FULL_H, { isHeader: true });
  addProvWall(2.24, 2.60, 5.68, 5.83);
  provisionalWallBoxes.push({ id: "balcony_fixed_glass", minX: 0.43, maxX: 1.42, minZ: 5.68, maxZ: 5.83, provisional: true });
  // 9. Bedroom 1 South Exterior Wall + Projecting Window (P.W. X=3.195..4.70)
  addProvWall(2.60, 3.195, 5.68, 5.83);
  addProvWall(4.70, 4.95, 4.93, 5.83);
  addProvWall(3.195, 4.70, 5.68, 5.83, 0, 0.55);
  addProvWall(3.195, 4.70, 5.68, 5.83, 2.25, WALL_FULL_H, { isHeader: true });
  addWindowUnit(3.195, 4.70, 5.73, 5.80, 0.55, 2.25, { mullions: 3 });
  // 10. Master Bedroom South Exterior Wall + Projecting Window (P.W. X=5.10..6.85)
  addProvWall(4.775, 5.10, 4.93, 5.08);
  addProvWall(6.85, 7.175, 4.93, 5.08);
  provisionalWallBoxes.push({ id: "master_ne_corner", minX: 6.925, maxX: 7.175, minZ: 1.65, maxZ: 1.80, provisional: true });
  addProvWall(5.10, 6.85, 4.93, 5.08, 0, 0.55);
  addProvWall(5.10, 6.85, 4.93, 5.08, 2.25, WALL_FULL_H, { isHeader: true });
  addWindowUnit(5.10, 6.85, 4.98, 5.05, 0.55, 2.25, { mullions: 3 });

  // 11. Balcony / U.P. Deck, Raised Curb, Drain, Pebbles, A/C Condenser Cages & Glass Balustrade (matched to balcony photo)
  const balDeck = new THREE.Mesh(new THREE.BoxGeometry(2.419, 0.08, 1.55), mats.balconyFloor);
  balDeck.position.set((0.15 + 2.569) / 2, -0.055, (5.83 + 7.38) / 2);
  balDeck.receiveShadow = true;
  envelopeGroup.add(balDeck);

  // Raised tiled perimeter curb (140mm high around front & sides under glass railing) + stainless drain grille
  const curbH = 0.14;
  const frontCurb = new THREE.Mesh(new THREE.BoxGeometry(2.42, curbH, 0.11), mats.balconyCurb);
  frontCurb.position.set((0.15 + 2.569) / 2, curbH / 2 - 0.015, 7.28);
  frontCurb.receiveShadow = true;
  envelopeGroup.add(frontCurb);
  for (const sx of [0.20, 2.52]) {
    const sideCurb = new THREE.Mesh(new THREE.BoxGeometry(0.11, curbH, 1.46), mats.balconyCurb);
    sideCurb.position.set(sx, curbH / 2 - 0.015, 6.58);
    sideCurb.receiveShadow = true;
    envelopeGroup.add(sideCurb);
  }
  const balDrain = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.005, 0.07), mats.stainless);
  balDrain.position.set(0.32, -0.012, 7.12);
  envelopeGroup.add(balDrain);
  // Decorative river-pebble drainage strip right outside front glass track
  const pebbleStrip = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.045, 0.08), mats.pebbles);
  pebbleStrip.position.set((0.15 + 2.569) / 2, curbH - 0.01, 7.36);
  envelopeGroup.add(pebbleStrip);

  // West & East A/C Platforms with real white Outdoor Condenser Units behind dark grid louver cages
  for (const [ax0, ax1, cageX] of [[-0.39, 0.15, 0.17], [2.569, 3.109, 2.55]]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(ax1 - ax0, 0.08, 1.25), mats.acPlatform);
    ac.position.set((ax0 + ax1) / 2, -0.06, (6.13 + 7.38) / 2);
    ac.receiveShadow = true;
    envelopeGroup.add(ac);
    // White Split A/C Outdoor Condenser Unit sitting on the platform
    const cond = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.58, 0.78), mats.acOutdoor);
    cond.position.set((ax0 + ax1) / 2, 0.34, 6.76);
    cond.castShadow = true;
    envelopeGroup.add(cond);
    const fanGrill = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 20), mats.darkColumn);
    fanGrill.rotation.z = Math.PI / 2;
    fanGrill.position.set(cageX < 1 ? ax1 - 0.09 : ax0 + 0.09, 0.36, 6.86);
    envelopeGroup.add(fanGrill);
    // Dark espresso-black grid louver cage (horizontal slats + vertical bars, matching balcony photo!)
    for (let ly = 0.16; ly <= 1.04; ly += 0.085) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 1.18), mats.frameAlum);
      slat.position.set(cageX, ly, 6.72);
      envelopeGroup.add(slat);
    }
    for (let lz = 6.20; lz <= 7.26; lz += 0.15) {
      const vbar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.94, 0.02), mats.frameAlum);
      vbar.position.set(cageX, 0.60, lz);
      envelopeGroup.add(vbar);
    }
  }

  // Balcony glass railing (front + sides, height 1.10m above curb) + perimeter wall colliders
  provisionalWallBoxes.push(
    { id: "bal_front_rail", minX: 0.14, maxX: 2.58, minZ: 7.23, maxZ: 7.40, provisional: true },
    { id: "bal_west_rail", minX: 0.12, maxX: 0.24, minZ: 5.83, maxZ: 7.38, provisional: true },
    { id: "bal_east_rail", minX: 2.48, maxX: 2.60, minZ: 5.83, maxZ: 7.38, provisional: true }
  );
  const railH = 1.12;
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.38, railH - curbH - 0.02, 0.02), mats.frostedGlass);
  frontGlass.position.set((0.15 + 2.569) / 2, (railH + curbH) / 2, 7.31);
  envelopeGroup.add(frontGlass);
  const frontTopBar = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.052, 0.06), mats.frameAlum);
  frontTopBar.position.set((0.15 + 2.569) / 2, railH, 7.31);
  envelopeGroup.add(frontTopBar);
  const frontBotBar = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.04, 0.05), mats.frameAlum);
  frontBotBar.position.set((0.15 + 2.569) / 2, curbH, 7.31);
  envelopeGroup.add(frontBotBar);
  for (const px of [0.17, 1.05, 1.85, 2.55]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.048, railH - curbH + 0.04, 0.048), mats.frameAlum);
    post.position.set(px, (railH + curbH) / 2, 7.31);
    envelopeGroup.add(post);
  }
  for (const sx of [0.17, 2.55]) {
    const sideTop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.052, 1.50), mats.frameAlum);
    sideTop.position.set(sx, railH, 6.58);
    envelopeGroup.add(sideTop);
  }
  // Slatted balcony overhead louver ceiling (at exact 2.86–2.90m; shown with ceiling or in Walk Inside mode)
  const balCeiling = new THREE.Group();
  const balCeilBase = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.05, 1.52), mats.darkColumn);
  balCeilBase.position.set((0.15 + 2.569) / 2, 2.90, 6.59);
  balCeiling.add(balCeilBase);
  for (let bz = 5.90; bz <= 7.28; bz += 0.09) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.035, 0.045), mats.balCeilingSlat);
    slat.position.set((0.15 + 2.569) / 2, 2.86, bz);
    balCeiling.add(slat);
  }
  balCeiling.visible = false;
  envelopeGroup.add(balCeiling);

  // Dark espresso-black aluminum outer perimeter frame around the living-to-balcony sliding doorway
  const balOuterFrame = new THREE.Group();
  const balTopFrame = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.06, 0.14), mats.sliderFrame);
  balTopFrame.position.set(1.335, 2.12, 5.755);
  balOuterFrame.add(balTopFrame);
  for (const bfx of [0.405, 2.265]) {
    const balSideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.15, 0.14), mats.sliderFrame);
    balSideFrame.position.set(bfx, 1.075, 5.755);
    balOuterFrame.add(balSideFrame);
  }
  envelopeGroup.add(balOuterFrame);
  envelopeScalable.push({ mesh: balOuterFrame, y0: 0, y1: 2.15, isWindow: true });

  unitInteriorRoot.add(envelopeGroup);

  // Kitchen Built-In Cabinets & Appliance Slots (Flat floorplan + real kitchen photo!)
  // Kitchen bounds: X = -1.70..-0.10, Z = 1.30..3.65 (1600 x 2350 mm)
  const kitchenFixturesGroup = new THREE.Group();
  const kitchenTallParts = [];
  function addKitPart(mesh, { tall = false, y0 = 0, y1 = WALL_FULL_H, clipToWall = false } = {}) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    kitchenFixturesGroup.add(mesh);
    if (tall) kitchenTallParts.push({ mesh, y0, y1, clipToWall });
    return mesh;
  }

  // 1. Glossy off-white horizontal ceramic wall-tile linings inside Kitchen
  const kitTileLinings = [
    [-1.698, -1.693, 1.305, 3.645, 0, WALL_FULL_H], // West wall (hob/hood/washer/fridge wall)
    [-1.695, -0.105, 3.643, 3.648, 0, 1.05],        // South wall below window
    [-1.695, -0.105, 1.302, 1.307, 0, WALL_FULL_H], // North wall (behind fridge)
    [-0.107, -0.102, 2.08, 3.645, 0, WALL_FULL_H]   // East partition wall
  ];
  for (const [x0, x1, z0, z1, y0, y1] of kitTileLinings) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mats.kitchenWallTile);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.receiveShadow = true;
    kitchenFixturesGroup.add(m);
    kitchenTallParts.push({ mesh: m, y0, y1, clipToWall: true });
  }

  // 2. South Leg Base Cabinet (under kitchen window: X = -1.69..-0.11, Z = 3.05..3.64, H = 0.85m)
  const kSouthKick = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.09, 0.54), mats.kitToeKick);
  kSouthKick.position.set(-0.90, 0.045, 3.36);
  addKitPart(kSouthKick);
  const kSouthBase = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.72, 0.58), mats.kitCabLower);
  kSouthBase.position.set(-0.90, 0.45, 3.35);
  addKitPart(kSouthBase);
  // White solid-surface south countertop
  const kSouthTop = new THREE.Mesh(new THREE.BoxGeometry(1.59, 0.04, 0.60), mats.kitWorktop);
  kSouthTop.position.set(-0.90, 0.83, 3.345);
  addKitPart(kSouthTop);
  // Undermount stainless steel sink + chrome swan-neck faucet (left side in photo: X = -0.66)
  const kSink = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.015, 0.38), mats.stainless);
  kSink.position.set(-0.62, 0.848, 3.34);
  kitchenFixturesGroup.add(kSink);
  const kSinkHole = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.32), mats.darkColumn);
  kSinkHole.position.set(-0.62, 0.852, 3.34);
  kitchenFixturesGroup.add(kSinkHole);
  const kTapStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.28, 12), mats.chrome);
  kTapStem.position.set(-0.62, 0.98, 3.55);
  addKitPart(kTapStem);
  const kTapSpout = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.16), mats.chrome);
  kTapSpout.position.set(-0.62, 1.11, 3.47);
  addKitPart(kTapSpout);

  // 3. West Leg Base Cabinet (under gas hob: X = -1.69..-1.10, Z = 2.57..3.05) + OPEN Under-Counter Washer Slot (Z = 1.955..2.565)
  const kWestKick = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.48), mats.kitToeKick);
  kWestKick.position.set(-1.41, 0.045, 2.81);
  addKitPart(kWestKick);
  const kWestBase = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 0.48), mats.kitCabLower);
  kWestBase.position.set(-1.40, 0.45, 2.81);
  addKitPart(kWestBase);
  // Continuous white solid-surface west countertop extending across washer slot (Z = 1.95..3.05)
  const kWestTop = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.04, 1.11), mats.kitWorktop);
  kWestTop.position.set(-1.395, 0.83, 2.50);
  addKitPart(kWestTop);
  // Built-in 2-Burner Black Tempered-Glass Gas Hob (雙頭煮食爐)
  const kHob = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.018, 0.72), mats.hobGlass);
  kHob.position.set(-1.39, 0.858, 2.82);
  addKitPart(kHob);
  for (const bz of [2.64, 3.00]) {
    const grate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.032, 16), mats.frameAlum);
    grate.position.set(-1.39, 0.88, bz);
    addKitPart(grate);
  }
  // Chrome horizontal utensil rail on backsplash
  const kRail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.05, 10), mats.chrome);
  kRail.rotation.x = Math.PI / 2;
  kRail.position.set(-1.675, 1.32, 2.58);
  kitchenFixturesGroup.add(kRail);

  // 4. North-West Tall Fridge Alcove Frame (雪櫃位高櫃框: Z = 1.305..1.93, open 625mm W x 1940mm H for 600mm Fridge!)
  const kFridgeSide = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.48, 0.025), mats.kitCabLower);
  kFridgeSide.position.set(-1.385, 1.24, 1.942);
  addKitPart(kFridgeSide, { tall: true, y0: 0, y1: 2.48, clipToWall: true });
  const kFridgeTopShelf = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.625), mats.kitCabUpper);
  kFridgeTopShelf.position.set(-1.385, 1.94, 1.618);
  addKitPart(kFridgeTopShelf, { tall: true, y0: 1.92, y1: 1.96 });
  const kFridgeTopCab = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.52, 0.625), mats.kitCabUpper);
  kFridgeTopCab.position.set(-1.39, 2.22, 1.618);
  addKitPart(kFridgeTopCab, { tall: true, y0: 1.96, y1: 2.48 });

  // 5. Champagne-Taupe Matte Upper Wall Cabinets + Telescopic Stainless Range Hood + Under-Cabinet LED Strip
  const kUpperCab = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.94, 1.69), mats.kitCabUpper);
  kUpperCab.position.set(-1.515, 2.01, 2.80);
  addKitPart(kUpperCab, { tall: true, y0: 1.54, y1: 2.48 });
  // Pull-out Stainless Range Hood (抽油煙機) directly above the gas hob
  const kHood = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.075, 0.72), mats.stainless);
  kHood.position.set(-1.46, 1.52, 2.82);
  addKitPart(kHood, { tall: true, y0: 1.48, y1: 1.56 });
  // Warm under-cabinet LED task strip
  const kLedStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.01, 1.60),
    new THREE.MeshBasicMaterial({ color: 0xfff3d4 })
  );
  kLedStrip.position.set(-1.58, 1.535, 2.80);
  addKitPart(kLedStrip, { tall: true, y0: 1.53, y1: 1.54 });

  unitInteriorRoot.add(kitchenFixturesGroup);

  // Bathroom Fixtures & Tile Linings (Flat floorplan layout + real Modern HK Flat photo palette)
  // Bath bounds: X = 2.475..4.025 (4.040 south of Z=1.80), Z = 0.275..2.325
  const bathFixturesGroup = new THREE.Group();
  const bathTallParts = []; // Parts above cutaway height hidden/clipped cleanly in cutaway & plan

  function addBathPart(mesh, { tall = false, y0 = 0, y1 = WALL_FULL_H, clipToWall = false } = {}) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bathFixturesGroup.add(mesh);
    if (tall) bathTallParts.push({ mesh, y0, y1, clipToWall });
    return mesh;
  }

  // 1. White marble doorway threshold strip + muted ash-taupe doorframe
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.014, 0.085), mats.marbleThreshold);
  threshold.position.set(2.925, 0.007, 2.362);
  addBathPart(threshold);

  for (const jx of [2.585, 3.265]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.12, 0.095), mats.doorFrameWood);
    jamb.position.set(jx, 1.06, 2.362);
    addBathPart(jamb, { tall: true, y0: 0, y1: 2.12, clipToWall: true });
  }
  const jambHead = new THREE.Mesh(new THREE.BoxGeometry(0.715, 0.04, 0.095), mats.doorFrameWood);
  jambHead.position.set(2.925, 2.12, 2.362);
  addBathPart(jambHead, { tall: true, y0: 2.10, y1: 2.14 });

  // 2. Inner bathroom horizontal rectangular ceramic wall-tile linings (thin 4mm faces, matching sales brochure window at Z=0.42..1.00)
  const tileLinings = [
    [2.478, 4.022, 0.276, 0.281, 0, WALL_FULL_H], // North wall (shower back wall)
    [2.476, 2.481, 0.281, 2.322, 0, WALL_FULL_H], // West wall
    [4.019, 4.024, 0.281, 0.42, 0, WALL_FULL_H],  // East wall north pier
    [4.019, 4.024, 0.42, 1.00, 0, 1.15],          // East wall below shower window
    [4.019, 4.024, 1.00, 1.80, 0, WALL_FULL_H],   // East wall behind toilet (solid tiled wall per sales brochure)
    [4.034, 4.039, 1.80, 2.322, 0, WALL_FULL_H],  // East wall behind vanity (15mm thinner wall)
    [3.265, 4.034, 2.319, 2.324, 0, WALL_FULL_H]  // South wall right of door
  ];
  for (const [x0, x1, z0, z1, y0, y1] of tileLinings) {
    const lm = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mats.bathWallTile);
    lm.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    lm.receiveShadow = true;
    bathFixturesGroup.add(lm);
    bathTallParts.push({ mesh: lm, y0, y1, clipToWall: true });
  }

  // Dark bronze/charcoal vertical structural trim column between shower and window/toilet (photo detail)
  const bathCol = new THREE.Mesh(new THREE.BoxGeometry(0.09, WALL_FULL_H, 0.09), mats.darkColumn);
  bathCol.position.set(3.98, WALL_FULL_H / 2, 1.06);
  bathFixturesGroup.add(bathCol);
  bathTallParts.push({ mesh: bathCol, y0: 0, y1: WALL_FULL_H, clipToWall: true });

  // 3. North-end Glass Shower Enclosure (Z = 0.28..1.05, X = 2.48..4.02)
  const shZ = 1.05;
  // Low stone shower curb + stainless floor drain
  const shCurb = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.032, 0.045), mats.frameAlum);
  shCurb.position.set(3.25, 0.016, shZ);
  addBathPart(shCurb);
  const shDrain = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.004, 0.12), mats.chrome);
  shDrain.position.set(3.25, 0.004, 0.65);
  bathFixturesGroup.add(shDrain);

  // Dark bronze top header track + side channels + tempered glass fixed & sliding panels
  const shH = 2.08;
  const shTopRail = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.048, 0.05), mats.frameAlum);
  shTopRail.position.set(3.25, shH, shZ);
  addBathPart(shTopRail, { tall: true, y0: shH - 0.024, y1: shH + 0.024 });
  for (const sx of [2.495, 4.005]) {
    const shSide = new THREE.Mesh(new THREE.BoxGeometry(0.032, shH, 0.042), mats.frameAlum);
    shSide.position.set(sx, shH / 2, shZ);
    addBathPart(shSide, { tall: true, y0: 0, y1: shH, clipToWall: true });
  }
  const shFixedGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, shH - 0.06, 0.012), mats.glass);
  shFixedGlass.position.set(3.62, shH / 2, shZ - 0.012);
  addBathPart(shFixedGlass, { tall: true, y0: 0.03, y1: shH - 0.03, clipToWall: true });
  const shSlideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.78, shH - 0.06, 0.012), mats.glass);
  shSlideGlass.position.set(2.89, shH / 2, shZ + 0.012);
  addBathPart(shSlideGlass, { tall: true, y0: 0.03, y1: shH - 0.03, clipToWall: true });
  // Vertical chrome/aluminum edge stiles & pull handle on glass door
  const shDoorStile = new THREE.Mesh(new THREE.BoxGeometry(0.022, shH - 0.06, 0.022), mats.chrome);
  shDoorStile.position.set(3.28, shH / 2, shZ + 0.012);
  addBathPart(shDoorStile, { tall: true, y0: 0.03, y1: shH - 0.03, clipToWall: true });
  const shHandle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.22, 0.055), mats.chrome);
  shHandle.position.set(3.22, 1.04, shZ + 0.02);
  addBathPart(shHandle);
  // Horizontal stainless towel rail across shower sliding glass door (matched to album bathroom photos)
  const shTowelBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.018, 0.045), mats.chrome);
  shTowelBar.position.set(2.90, 1.02, shZ + 0.036);
  addBathPart(shTowelBar);
  // Wall-mounted white rectangular water heater box inside north-east shower corner (matched to album bathroom photos)
  const shHeater = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.24), mats.ceramicWhite);
  shHeater.position.set(3.96, 1.72, 0.46);
  addBathPart(shHeater, { tall: true, y0: 1.50, y1: 1.94 });

  // Wall-mounted chrome shower slider rail, showerhead & mixer tap (mounted on North shower wall Z=0.28, clear of East window!)
  const shRail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.78, 12), mats.chrome);
  shRail.position.set(3.25, 1.56, 0.34);
  addBathPart(shRail, { tall: true, y0: 1.17, y1: 1.95 });
  const shHead = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.038, 0.04, 16), mats.chrome);
  shHead.rotation.x = Math.PI / 3;
  shHead.position.set(3.25, 1.84, 0.41);
  addBathPart(shHead, { tall: true, y0: 1.78, y1: 1.92 });
  const shMixer = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.09), mats.chrome);
  shMixer.position.set(3.25, 1.02, 0.33);
  addBathPart(shMixer);

  // 4. White Ceramic Toilet (座廁) per Sales Brochure: East wall middle (X = 4.02, Z = 1.38, facing West)
  // Dark grey low stone ledge behind cistern (photo outlook)
  const wcLedge = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.88, 0.64), mats.stoneCounter);
  wcLedge.position.set(3.978, 0.44, 1.38);
  addBathPart(wcLedge);
  const wcCistern = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.78, 0.37), mats.ceramicWhite);
  wcCistern.position.set(3.855, 0.39, 1.38);
  addBathPart(wcCistern);
  const wcFlush = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 16), mats.chrome);
  wcFlush.position.set(3.855, 0.785, 1.38);
  bathFixturesGroup.add(wcFlush);
  const wcPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.145, 0.39, 20), mats.ceramicWhite);
  wcPedestal.scale.set(1.38, 1, 1);
  wcPedestal.position.set(3.59, 0.195, 1.38);
  addBathPart(wcPedestal);
  const wcSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.04, 20), mats.ceramicWhite);
  wcSeat.scale.set(1.42, 1, 1);
  wcSeat.position.set(3.59, 0.41, 1.38);
  addBathPart(wcSeat);

  // 5. Vanity Basin Cabinet (洗手盆櫃) at South-East corner (X = 3.56..4.035, Z = 1.77..2.315, facing West)
  const vanBody = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.62, 0.54), mats.vanityWood);
  vanBody.position.set(3.805, 0.45, 2.04);
  addBathPart(vanBody);
  // Wide brushed champagne-bronze horizontal towel-bar handle (matched to album bathroom photos)
  const vanHandleMat = new THREE.MeshStandardMaterial({ color: 0x8e7c63, roughness: 0.32, metalness: 0.72 });
  const vanHandle = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.018, 0.42), vanHandleMat);
  vanHandle.position.set(3.562, 0.65, 2.04);
  bathFixturesGroup.add(vanHandle);
  const vanCounter = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.075, 0.55), mats.stoneCounter);
  vanCounter.position.set(3.795, 0.80, 2.04);
  addBathPart(vanCounter);
  const vanBasin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.40), mats.ceramicWhite);
  vanBasin.position.set(3.78, 0.835, 2.04);
  bathFixturesGroup.add(vanBasin);
  const vanTapBase = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.14, 12), mats.chrome);
  vanTapBase.position.set(3.97, 0.90, 2.04);
  addBathPart(vanTapBase);
  const vanTapSpout = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.022), mats.chrome);
  vanTapSpout.position.set(3.91, 0.95, 2.04);
  addBathPart(vanTapSpout);
  // Wall mirror cabinet above vanity
  const vanMirrorCab = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.86, 0.54), mats.vanityWood);
  vanMirrorCab.position.set(3.965, 1.56, 2.04);
  addBathPart(vanMirrorCab, { tall: true, y0: 1.13, y1: 1.99 });
  const vanMirrorFace = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.84, 0.52), mats.mirrorGlass);
  vanMirrorFace.position.set(3.896, 1.56, 2.04);
  addBathPart(vanMirrorFace, { tall: true, y0: 1.14, y1: 1.98 });
  // Warm under-mirror LED strip (matched to album bathroom photos)
  const vanMirrorLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.50), new THREE.MeshBasicMaterial({ color: 0xfff3d8 }));
  vanMirrorLed.position.set(3.94, 1.125, 2.04);
  addBathPart(vanMirrorLed, { tall: true, y0: 1.12, y1: 1.13 });

  unitInteriorRoot.add(bathFixturesGroup);

  // Demonstration Unit Interior Details (Provisional: skirting, doorframes, living bulkheads + A/C, sockets)
  const interiorFinishGroup = new THREE.Group();
  const interiorCeilingParts = []; // Bulkheads & high A/C shown in Full & Walk Inside modes
  const interiorFrameParts = [];   // Doorframe jambs clipped cleanly in Cutaway

  function addSkirting(x0, x1, z0, z1) {
    const h = 0.075;
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.012, x1 - x0), h, Math.max(0.012, z1 - z0)), mats.skirting);
    m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
    m.receiveShadow = true;
    interiorFinishGroup.add(m);
  }
  function addDoorFrame(cx, cz, width, alongX) {
    const jThick = 0.036, depth = 0.11, h = 2.12;
    const offsets = [-width / 2 - jThick / 2, width / 2 + jThick / 2];
    for (const off of offsets) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? jThick : depth, h, alongX ? depth : jThick),
        mats.doorFrameWood
      );
      m.position.set(alongX ? cx + off : cx, h / 2, alongX ? cz : cz + off);
      m.castShadow = true;
      interiorFinishGroup.add(m);
      interiorFrameParts.push({ mesh: m, y0: 0, y1: h });
    }
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? width + jThick * 2 : depth, 0.04, alongX ? depth : width + jThick * 2),
      mats.doorFrameWood
    );
    head.position.set(cx, h + 0.01, cz);
    interiorFinishGroup.add(head);
    interiorCeilingParts.push(head);
  }

  // Skirting boards (75mm muted taupe timber, matched to demo unit photo)
  addSkirting(0.0, 0.014, 0.0, 1.35);       // Dining west wall
  addSkirting(0.0, 0.014, 2.08, 5.68);      // Living west wall (right wall in demo photo)
  addSkirting(2.386, 2.40, 0.0, 2.38);      // Dining east wall (bath side)
  addSkirting(2.386, 2.40, 3.30, 5.68);     // Living east wall (left wall in demo photo)
  addSkirting(1.06, 2.40, 0.0, 0.014);      // Dining north wall
  addSkirting(2.60, 2.614, 3.38, 5.68);     // Bedroom 1 west wall
  addSkirting(4.686, 4.70, 3.38, 5.68);     // Bedroom 1 east wall
  addSkirting(3.40, 4.70, 3.375, 3.389);    // Bedroom 1 north wall
  addSkirting(2.60, 4.70, 5.666, 5.68);     // Bedroom 1 south wall
  addSkirting(4.115, 6.925, 1.80, 1.814);   // Master north wall
  addSkirting(6.911, 6.925, 1.80, 4.93);    // Master east wall
  addSkirting(4.775, 6.925, 4.916, 4.93);   // Master south wall
  addSkirting(4.775, 4.789, 3.30, 4.93);    // Master west lower wall

  // Muted taupe doorframes (Bedroom 1, Master Bedroom, Kitchen, Entrance)
  addDoorFrame(3.03, 3.338, 0.70, true);    // Bedroom 1 doorway (left in demo photo!)
  addDoorFrame(3.54, 2.87, 0.70, false);    // Master bedroom doorway
  addDoorFrame(-0.05, 1.72, 0.70, false);   // Kitchen doorway
  addDoorFrame(0.56, -0.125, 0.92, true);   // Main entrance doorway

  // Low white wall power sockets in living room (visible in demo photo)
  for (const [sx, sz] of [[0.008, 4.35], [0.008, 5.25], [2.392, 4.45]]) {
    const sock = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.085, 0.16), mats.ceramicWhite);
    sock.position.set(sx, 0.32, sz);
    interiorFinishGroup.add(sock);
  }

  // Living Room L-shaped Ceiling Bulkheads / A/C Drop Soffit (Full & Walk Inside modes, matched to demo photo)
  const bulkEast = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 3.36), mats.verifiedWall);
  bulkEast.position.set(2.24, 2.79, 4.00);
  bulkEast.castShadow = true;
  bulkEast.receiveShadow = true;
  interiorFinishGroup.add(bulkEast);
  interiorCeilingParts.push(bulkEast);

  // South balcony curtain-pelmet bulkhead above sliding glass door
  const bulkSouth = new THREE.Mesh(new THREE.BoxGeometry(2.40, 0.56, 0.34), mats.verifiedWall);
  bulkSouth.position.set(1.20, 2.72, 5.51);
  bulkSouth.castShadow = true;
  bulkSouth.receiveShadow = true;
  interiorFinishGroup.add(bulkSouth);
  interiorCeilingParts.push(bulkSouth);

  // Split A/C Indoor Unit mounted on East bulkhead above hallway (exact position in demo photo!)
  const demoAc = new THREE.Group();
  const acBody = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.29, 0.82), mats.ceramicWhite);
  acBody.castShadow = true;
  demoAc.add(acBody);
  const acLouver = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.74), new THREE.MeshStandardMaterial({ color: 0xd5d8d6, roughness: 0.45 }));
  acLouver.position.set(-0.102, -0.095, 0);
  demoAc.add(acLouver);
  demoAc.position.set(1.98, 2.74, 3.12);
  interiorFinishGroup.add(demoAc);
  interiorCeilingParts.push(demoAc);

  // Real linear dark-slatted ceiling A/C return air grilles (matched to album living room & hallway photos)
  const livReturnGrille = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 2.55), mats.darkColumn);
  livReturnGrille.position.set(0.16, WALL_FULL_H - 0.008, 3.35);
  interiorFinishGroup.add(livReturnGrille);
  interiorCeilingParts.push(livReturnGrille);
  const hallReturnGrille = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.015, 0.14), mats.darkColumn);
  hallReturnGrille.position.set(2.98, WALL_FULL_H - 0.008, 3.12);
  interiorFinishGroup.add(hallReturnGrille);
  interiorCeilingParts.push(hallReturnGrille);

  unitInteriorRoot.add(interiorFinishGroup);

  // Ceiling + recessed LED fixtures
  const ceilingGroup = new THREE.Group();
  for (const floor of UNIT.geometry.floor_reference) {
    const cm = buildMeshFromSpec(floor, mats.ceiling, { receiveShadow: false });
    cm.position.y = WALL_FULL_H;
    ceilingGroup.add(cm);
  }
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xfff5dc });
  for (const [lx, , lz] of roomLightCoords) {
    const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.015, 20), ledMat);
    fixture.position.set(lx, WALL_FULL_H - 0.008, lz);
    ceilingGroup.add(fixture);
  }
  ceilingGroup.visible = false;
  unitInteriorRoot.add(ceilingGroup);

  // Operable Doors (exact verified Blender meshes & poses)
  const doorsGroup = new THREE.Group();
  const doorClearanceGroup = new THREE.Group();
  const doorStates = UNIT.doors.map((d, idx) => {
    const isSlide = d.mechanism === "SLIDE";
    const pivot = new THREE.Group();
    const closedPos = toThree(d.closed.position);
    const openedPos = toThree(d.opened.position);
    pivot.position.set(closedPos[0], closedPos[1], closedPos[2]);
    pivot.rotation.y = d.closed.yaw;

    const leafMat = isSlide ? mats.sliderDoor : mats.swingDoor;
    const leafMesh = buildMeshFromSpec(d.leaf, leafMat, { castShadow: true, receiveShadow: true });
    pivot.add(leafMesh);

    // Door frame/handle detail
    const xs = d.leaf.points.map(p => p[0]);
    const leafW = Math.max(...xs) - Math.min(...xs);
    if (!isSlide) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.08), mats.doorHandle);
      handle.position.set(leafW - 0.09, 1.02, 0);
      pivot.add(handle);
    } else {
      // Thick dark espresso-black aluminum perimeter frame + silver handle on balcony sliding door (matched to demo photo)
      const frameT = 0.068, frameD = 0.048, doorH = 2.10;
      const topR = new THREE.Mesh(new THREE.BoxGeometry(leafW, frameT, frameD), mats.sliderFrame);
      topR.position.set(leafW / 2, doorH - frameT / 2, 0);
      const botR = new THREE.Mesh(new THREE.BoxGeometry(leafW, frameT, frameD), mats.sliderFrame);
      botR.position.set(leafW / 2, frameT / 2, 0);
      const leftS = new THREE.Mesh(new THREE.BoxGeometry(frameT, doorH, frameD), mats.sliderFrame);
      leftS.position.set(frameT / 2, doorH / 2, 0);
      const rightS = new THREE.Mesh(new THREE.BoxGeometry(frameT, doorH, frameD), mats.sliderFrame);
      rightS.position.set(leafW - frameT / 2, doorH / 2, 0);
      const slideHandle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.18, 0.065), mats.doorHandle);
      slideHandle.position.set(frameT + 0.02, 1.05, 0);
      pivot.add(topR, botR, leftS, rightS, slideHandle);
    }
    doorsGroup.add(pivot);

    let fixedMesh = null;
    if (d.fixedPanel) {
      fixedMesh = buildMeshFromSpec(d.fixedPanel, mats.sliderDoor, { castShadow: false });
      const fxs = d.fixedPanel.points.map(p => p[0]);
      const fzs = d.fixedPanel.points.map(p => -p[1]);
      const fx0 = Math.min(...fxs), fx1 = Math.max(...fxs), fw = fx1 - fx0;
      const fz = (Math.min(...fzs) + Math.max(...fzs)) / 2;
      const ft = 0.068, fd = 0.048, fh = 2.10;
      const fTop = new THREE.Mesh(new THREE.BoxGeometry(fw, ft, fd), mats.sliderFrame);
      fTop.position.set((fx0 + fx1) / 2, fh - ft / 2, fz);
      const fBot = new THREE.Mesh(new THREE.BoxGeometry(fw, ft, fd), mats.sliderFrame);
      fBot.position.set((fx0 + fx1) / 2, ft / 2, fz);
      const fL = new THREE.Mesh(new THREE.BoxGeometry(ft, fh, fd), mats.sliderFrame);
      fL.position.set(fx0 + ft / 2, fh / 2, fz);
      const fR = new THREE.Mesh(new THREE.BoxGeometry(ft, fh, fd), mats.sliderFrame);
      fR.position.set(fx1 - ft / 2, fh / 2, fz);
      const fMid = new THREE.Mesh(new THREE.BoxGeometry(0.055, fh, fd), mats.sliderFrame);
      fMid.position.set((fx0 + fx1) / 2, fh / 2, fz);
      fixedMesh.add(fTop, fBot, fL, fR, fMid);
      doorsGroup.add(fixedMesh);
    }

    // Swing arc clearance graphic on floor
    if (!isSlide) {
      let deltaYaw = (d.opened.yaw - d.closed.yaw + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
      const arcPts = [new THREE.Vector3(closedPos[0], 0.015, closedPos[2])];
      const steps = 20;
      for (let i = 0; i <= steps; i++) {
        const a = d.closed.yaw + deltaYaw * (i / steps);
        arcPts.push(new THREE.Vector3(
          closedPos[0] + Math.cos(a) * leafW,
          0.015,
          closedPos[2] - Math.sin(a) * leafW
        ));
      }
      arcPts.push(new THREE.Vector3(closedPos[0], 0.015, closedPos[2]));
      const ag = new THREE.BufferGeometry().setFromPoints(arcPts);
      const al = new THREE.Line(ag, new THREE.LineDashedMaterial({ color: 0xb86c32, dashSize: 0.07, gapSize: 0.05 }));
      al.computeLineDistances();
      doorClearanceGroup.add(al);
    }

    return {
      ...d,
      index: idx,
      pivot,
      closedPos,
      openedPos,
      target: 0,
      amount: 0
    };
  });
  unitInteriorRoot.add(doorsGroup);
  unitInteriorRoot.add(doorClearanceGroup);

  // Furniture & Electronics System
  const furnitureGroup = new THREE.Group();
  unitInteriorRoot.add(furnitureGroup);

  const selectionRingGroup = new THREE.Group();
  selectionRingGroup.visible = false;
  unitInteriorRoot.add(selectionRingGroup);

  const measureGroup = new THREE.Group();
  scene.add(measureGroup);

  function getAllCatalogItems() {
    return [...CATALOG_SRC.items, ...state.customCatalog];
  }
  function findCatalogItem(id) {
    return getAllCatalogItems().find(it => it.id === id);
  }

  const woodGrainTexCache = new Map();
  function getWoodGrainTex(baseHex, grainHex) {
    const key = `${baseHex}|${grainHex}`;
    if (!woodGrainTexCache.has(key)) {
      woodGrainTexCache.set(key, makeWoodGrainTexture(baseHex, grainHex));
    }
    return woodGrainTexCache.get(key);
  }

  function buildFurnitureGroup(catalogItem, placedRecord) {
    const root = new THREE.Group();
    root.userData.placedId = placedRecord.uid;
    const { w, d, h } = catalogItem.dimensionsMm;
    const wm = w / 1000, dm = d / 1000, hm = h / 1000;

    if (catalogItem.parts && catalogItem.parts.length) {
      for (const p of catalogItem.parts) {
        const pw = p.w / 1000, pd = p.d / 1000, ph = p.h / 1000;
        let geo;
        if (p.shape === "cylinder") {
          geo = new THREE.CylinderGeometry(pw / 2, pw / 2, ph, 20);
          if (pw > 0 && Math.abs(pd - pw) > 1e-4) geo.scale(1, 1, pd / pw);
        } else {
          geo = new THREE.BoxGeometry(pw, ph, pd);
        }
        const hasWood = Boolean(p.woodGrain);
        const isTransparent = typeof p.opacity === "number" && p.opacity < 0.99;
        const mat = new THREE.MeshStandardMaterial({
          color: hasWood ? "#ffffff" : (p.color || "#8fa095"),
          map: hasWood ? getWoodGrainTex(p.color || "#c8a575", p.woodGrain) : null,
          roughness: p.roughness ?? (isTransparent ? 0.08 : 0.65),
          metalness: p.metalness ?? (isTransparent ? 0.12 : 0.05),
          transparent: isTransparent,
          opacity: isTransparent ? p.opacity : 1.0,
          emissive: p.emissive ? new THREE.Color(p.emissive) : new THREE.Color(0x000000),
          emissiveIntensity: p.emissive ? 0.45 : 0
        });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(p.x / 1000, p.y / 1000, p.z / 1000);
        m.castShadow = !isTransparent;
        m.receiveShadow = true;
        m.userData.placedId = placedRecord.uid;
        root.add(m);
      }
    } else {
      const geo = new THREE.BoxGeometry(wm, hm, dm);
      geo.translate(0, hm / 2, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: catalogItem.color || "#84988c",
        roughness: 0.62,
        metalness: catalogItem.kind === "electronics" ? 0.35 : 0.05
      });
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.placedId = placedRecord.uid;
      root.add(m);
    }

    // Invisible click hitbox matching exact overall bounding box
    const hitGeo = new THREE.BoxGeometry(wm, Math.max(hm, 0.06), dm);
    hitGeo.translate(0, Math.max(hm, 0.06) / 2, 0);
    const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    hitMesh.userData.placedId = placedRecord.uid;
    hitMesh.userData.isHitbox = true;
    root.add(hitMesh);

    // Optional front clearance zone on floor
    if (catalogItem.clearanceFrontMm && catalogItem.clearanceFrontMm > 0) {
      const cf = catalogItem.clearanceFrontMm / 1000;
      const czGeo = new THREE.PlaneGeometry(wm, cf);
      czGeo.rotateX(-Math.PI / 2);
      const czMat = new THREE.MeshBasicMaterial({
        color: catalogItem.kind === "electronics" ? 0x2c7894 : 0xc07a32,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const czMesh = new THREE.Mesh(czGeo, czMat);
      czMesh.position.set(0, 0.012 - (placedRecord.elevationMm || 0) / 1000, dm / 2 + cf / 2);
      czMesh.userData.isClearance = true;
      czMesh.visible = state.showClearances;
      root.add(czMesh);
    }

    // Collision wireframe box (hidden unless colliding)
    const wireGeo = new THREE.EdgesGeometry(hitGeo);
    const wireLine = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0xd63031 }));
    wireLine.userData.isCollisionWire = true;
    wireLine.visible = false;
    root.add(wireLine);

    return root;
  }

  function syncPlacedMeshTransform(rec) {
    if (!rec.mesh) return;
    rec.mesh.position.set(rec.x, (rec.elevationMm || 0) / 1000, rec.z);
    rec.mesh.rotation.y = THREE.MathUtils.degToRad(rec.yawDeg || 0);
    // Keep clearance plane pinned to floor Y=0.012
    for (const child of rec.mesh.children) {
      if (child.userData.isClearance) {
        child.position.y = 0.012 - (rec.elevationMm || 0) / 1000;
        child.visible = state.showClearances;
      }
    }
  }

  // Oriented 2D box corners (in XZ) & Hard Wall Collision / Smooth Wall-Sliding Solver
  const FLAT_BOUNDS = { minX: -1.70, maxX: 6.925, minZ: 0.0, maxZ: 7.23 };
  const WALL_COLLISION_EPS = 0.0005;

  function getSolidWallBoxes() {
    const boxes = [...verifiedWallBoxes, ...provisionalWallBoxes];
    const balDoor = typeof doorStates !== "undefined" ? doorStates.find(d => d.id === "balcony") : null;
    if (!balDoor || balDoor.target < 0.5) {
      boxes.push({ id: "balcony_sliding_door_closed", minX: 1.42, maxX: 2.24, minZ: 5.68, maxZ: 5.83, provisional: true });
    }
    return boxes;
  }

  function segmentIntersectsAABB2D(x0, z0, x1, z1, wb, pad = 0.0005) {
    const minX = wb.minX + pad, maxX = wb.maxX - pad;
    const minZ = wb.minZ + pad, maxZ = wb.maxZ - pad;
    if (minX >= maxX || minZ >= maxZ) return false;
    let t0 = 0, t1 = 1;
    const dx = x1 - x0, dz = z1 - z0;
    const checks = [[-dx, x0 - minX], [dx, maxX - x0], [-dz, z0 - minZ], [dz, maxZ - z0]];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-12) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
      }
    }
    return t0 <= t1;
  }

  function segmentCrossesAnyWall(x0, z0, x1, z1) {
    for (const wb of getSolidWallBoxes()) {
      if (segmentIntersectsAABB2D(x0, z0, x1, z1, wb)) return true;
    }
    return false;
  }

  function getFootprintAt(cat, x, z, yawDeg, elevMm) {
    const hw = cat.dimensionsMm.w / 2000;
    const hd = cat.dimensionsMm.d / 2000;
    const y0 = (elevMm || 0) / 1000;
    const y1 = y0 + cat.dimensionsMm.h / 1000;
    const rad = THREE.MathUtils.degToRad(yawDeg || 0);
    const c = Math.cos(rad), s = Math.sin(rad);
    const local = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    const pts = local.map(([lx, lz]) => [
      x + lx * c + lz * s,
      z - lx * s + lz * c
    ]);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of pts) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    return { pts, minX, maxX, minZ, maxZ, y0, y1 };
  }

  function getItemFootprint(rec) {
    const cat = findCatalogItem(rec.catalogId);
    if (!cat) return null;
    return getFootprintAt(cat, rec.x, rec.z, rec.yawDeg, rec.elevationMm);
  }

  function satMTV2D(polyA, polyB, eps = WALL_COLLISION_EPS, refPt = null) {
    let bestPush = Infinity;
    let bestAx = 0, bestAz = 0;
    for (const poly of [polyA, polyB]) {
      for (let i = 0; i < poly.length; i++) {
        const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
        const nx = -(p2[1] - p1[1]), nz = p2[0] - p1[0];
        const len = Math.hypot(nx, nz);
        if (len < 1e-9) continue;
        const ax = nx / len, az = nz / len;
        let minA = Infinity, maxA = -Infinity;
        for (const p of polyA) { const v = p[0]*ax + p[1]*az; if (v < minA) minA = v; if (v > maxA) maxA = v; }
        let minB = Infinity, maxB = -Infinity;
        for (const p of polyB) { const v = p[0]*ax + p[1]*az; if (v < minB) minB = v; if (v > maxB) maxB = v; }
        const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
        if (overlap <= eps) return null;
        const refProj = refPt ? (refPt[0]*ax + refPt[1]*az) : ((minA + maxA) / 2);
        const sign = refProj >= ((minB + maxB) / 2) ? 1 : -1;
        const pushDist = refPt ? (sign > 0 ? (maxB - minA) : (maxA - minB)) : overlap;
        if (pushDist < bestPush) {
          bestPush = pushDist;
          bestAx = ax * sign;
          bestAz = az * sign;
        }
      }
    }
    return { dx: bestAx * bestPush, dz: bestAz * bestPush };
  }

  function satOverlap2D(polyA, polyB, eps = 0.004) {
    return satMTV2D(polyA, polyB, eps) !== null;
  }

  function collidesAnyWall(cat, x, z, yawDeg, elevMm) {
    const fp = getFootprintAt(cat, x, z, yawDeg, elevMm);
    if (fp.minX < FLAT_BOUNDS.minX - 0.002 || fp.maxX > FLAT_BOUNDS.maxX + 0.002 ||
        fp.minZ < FLAT_BOUNDS.minZ - 0.002 || fp.maxZ > FLAT_BOUNDS.maxZ + 0.002) {
      return true;
    }
    for (const wb of getSolidWallBoxes()) {
      if (fp.maxX <= wb.minX + WALL_COLLISION_EPS || fp.minX >= wb.maxX - WALL_COLLISION_EPS ||
          fp.maxZ <= wb.minZ + WALL_COLLISION_EPS || fp.minZ >= wb.maxZ - WALL_COLLISION_EPS) continue;
      const wPoly = [[wb.minX, wb.minZ], [wb.maxX, wb.minZ], [wb.maxX, wb.maxZ], [wb.minX, wb.maxZ]];
      if (satMTV2D(fp.pts, wPoly, WALL_COLLISION_EPS)) return true;
    }
    return false;
  }

  function pushOutOfWalls(cat, startX, startZ, yawDeg, elevMm, maxDist = 1.6, refPt = null) {
    let x = THREE.MathUtils.clamp(startX, FLAT_BOUNDS.minX, FLAT_BOUNDS.maxX);
    let z = THREE.MathUtils.clamp(startZ, FLAT_BOUNDS.minZ, FLAT_BOUNDS.maxZ);
    const eps = WALL_COLLISION_EPS;
    for (let iter = 0; iter < 24; iter++) {
      const fp = getFootprintAt(cat, x, z, yawDeg, elevMm);
      let moved = false;
      // Keep inside outer flat envelope first
      if (fp.minX < FLAT_BOUNDS.minX) { x += (FLAT_BOUNDS.minX - fp.minX) + 0.002; moved = true; }
      else if (fp.maxX > FLAT_BOUNDS.maxX) { x -= (fp.maxX - FLAT_BOUNDS.maxX) + 0.002; moved = true; }
      if (fp.minZ < FLAT_BOUNDS.minZ) { z += (FLAT_BOUNDS.minZ - fp.minZ) + 0.002; moved = true; }
      else if (fp.maxZ > FLAT_BOUNDS.maxZ) { z -= (fp.maxZ - FLAT_BOUNDS.maxZ) + 0.002; moved = true; }
      if (moved) continue;
      for (const wb of getSolidWallBoxes()) {
        if (fp.maxX <= wb.minX + eps || fp.minX >= wb.maxX - eps ||
            fp.maxZ <= wb.minZ + eps || fp.minZ >= wb.maxZ - eps) continue;
        const wPoly = [[wb.minX, wb.minZ], [wb.maxX, wb.minZ], [wb.maxX, wb.maxZ], [wb.minX, wb.maxZ]];
        const mtv = satMTV2D(fp.pts, wPoly, eps, refPt);
        if (mtv) {
          x = THREE.MathUtils.clamp(x + mtv.dx * 1.01 + Math.sign(mtv.dx) * 0.001, FLAT_BOUNDS.minX, FLAT_BOUNDS.maxX);
          z = THREE.MathUtils.clamp(z + mtv.dz * 1.01 + Math.sign(mtv.dz) * 0.001, FLAT_BOUNDS.minZ, FLAT_BOUNDS.maxZ);
          moved = true;
          break;
        }
      }
      if (!moved) {
        const dist = Math.hypot(x - startX, z - startZ);
        const crossed = refPt ? segmentCrossesAnyWall(refPt[0], refPt[1], x, z) : false;
        return (!collidesAnyWall(cat, x, z, yawDeg, elevMm) && dist <= maxDist && !crossed)
          ? { x, z, ok: true }
          : { x: startX, z: startZ, ok: false };
      }
    }
    const dist = Math.hypot(x - startX, z - startZ);
    const crossed = refPt ? segmentCrossesAnyWall(refPt[0], refPt[1], x, z) : false;
    return (!collidesAnyWall(cat, x, z, yawDeg, elevMm) && dist <= maxDist && !crossed)
      ? { x, z, ok: true }
      : { x: startX, z: startZ, ok: false };
  }

  function findSafeSpawnSpot(cat, startX, startZ, yawDeg, elevMm) {
    const cx0 = THREE.MathUtils.clamp(startX, FLAT_BOUNDS.minX, FLAT_BOUNDS.maxX);
    const cz0 = THREE.MathUtils.clamp(startZ, FLAT_BOUNDS.minZ, FLAT_BOUNDS.maxZ);
    if (!collidesAnyWall(cat, cx0, cz0, yawDeg, elevMm)) {
      return { x: cx0, z: cz0, yawDeg };
    }
    const p1 = pushOutOfWalls(cat, cx0, cz0, yawDeg, elevMm, 1.6, null);
    if (p1.ok) return { x: p1.x, z: p1.z, yawDeg };
    const altYaw = (yawDeg + 90) % 180;
    const p2 = pushOutOfWalls(cat, cx0, cz0, altYaw, elevMm, 1.6, null);
    if (p2.ok) return { x: p2.x, z: p2.z, yawDeg: altYaw };

    const anchors = [[cx0, cz0], [1.20, 4.30], [1.20, 1.40], [5.85, 3.35]];
    for (const [ax, az] of anchors) {
      for (const tryYaw of [yawDeg, altYaw]) {
        for (let r = 0.15; r <= 1.8; r += 0.18) {
          for (let a = 0; a < 12; a++) {
            const ang = (a / 12) * Math.PI * 2;
            const tx = THREE.MathUtils.clamp(ax + Math.cos(ang) * r, FLAT_BOUNDS.minX, FLAT_BOUNDS.maxX);
            const tz = THREE.MathUtils.clamp(az + Math.sin(ang) * r, FLAT_BOUNDS.minZ, FLAT_BOUNDS.maxZ);
            if (!collidesAnyWall(cat, tx, tz, tryYaw, elevMm)) {
              return { x: tx, z: tz, yawDeg: tryYaw };
            }
          }
        }
      }
    }
    return { x: cx0, z: cz0, yawDeg };
  }

  function resolveWallConstrainedMove(cat, fromX, fromZ, toX, toZ, yawDeg, elevMm) {
    let cx = fromX, cz = fromZ;
    const clampedToX = THREE.MathUtils.clamp(toX, FLAT_BOUNDS.minX, FLAT_BOUNDS.maxX);
    const clampedToZ = THREE.MathUtils.clamp(toZ, FLAT_BOUNDS.minZ, FLAT_BOUNDS.maxZ);
    if (collidesAnyWall(cat, cx, cz, yawDeg, elevMm)) {
      const fixed = pushOutOfWalls(cat, cx, cz, yawDeg, elevMm, 1.6, null);
      if (!fixed.ok) return { x: fromX, z: fromZ, blocked: true };
      cx = fixed.x; cz = fixed.z;
    }
    const totalDist = Math.hypot(clampedToX - cx, clampedToZ - cz);
    if (totalDist < 1e-6) return { x: cx, z: cz, blocked: false };

    const minDimM = Math.min(cat.dimensionsMm.w, cat.dimensionsMm.d) / 1000;
    const stepSize = Math.max(0.004, Math.min(0.015, minDimM * 0.35));
    const steps = Math.min(2500, Math.max(1, Math.ceil(totalDist / stepSize)));
    const stepX = (clampedToX - cx) / steps;
    const stepZ = (clampedToZ - cz) / steps;
    let blocked = false;

    const canStepTo = (tx, tz) =>
      !collidesAnyWall(cat, tx, tz, yawDeg, elevMm) &&
      !segmentCrossesAnyWall(cx, cz, tx, tz);

    for (let i = 0; i < steps; i++) {
      const nx = cx + stepX;
      const nz = cz + stepZ;
      if (canStepTo(nx, nz)) {
        cx = nx; cz = nz;
        continue;
      }
      blocked = true;
      let movedAxis = false;
      if (Math.abs(stepX) > 1e-6) {
        if (canStepTo(nx, cz)) {
          cx = nx; movedAxis = true;
        } else {
          let lo = 0, hi = 1;
          for (let b = 0; b < 7; b++) {
            const mid = (lo + hi) / 2;
            if (canStepTo(cx + stepX * mid, cz)) lo = mid;
            else hi = mid;
          }
          if (lo > 0.01) { cx += stepX * lo; movedAxis = true; }
        }
      }
      if (Math.abs(stepZ) > 1e-6) {
        if (canStepTo(cx, nz)) {
          cz = nz; movedAxis = true;
        } else {
          let lo = 0, hi = 1;
          for (let b = 0; b < 7; b++) {
            const mid = (lo + hi) / 2;
            if (canStepTo(cx, cz + stepZ * mid)) lo = mid;
            else hi = mid;
          }
          if (lo > 0.01) { cz += stepZ * lo; movedAxis = true; }
        }
      }
      if (!movedAxis) break;
    }
    if (collidesAnyWall(cat, cx, cz, yawDeg, elevMm)) {
      return { x: fromX, z: fromZ, blocked: true };
    }
    return { x: cx, z: cz, blocked };
  }

  function evaluateCollisions() {
    const wallBoxes = getSolidWallBoxes();

    const footprints = new Map();
    for (const rec of state.placed) {
      footprints.set(rec.uid, getItemFootprint(rec));
      rec.wallCollision = false;
      rec.itemCollision = false;
    }

    for (const rec of state.placed) {
      const fp = footprints.get(rec.uid);
      if (!fp) continue;
      if (fp.minX < FLAT_BOUNDS.minX - 0.002 || fp.maxX > FLAT_BOUNDS.maxX + 0.002 ||
          fp.minZ < FLAT_BOUNDS.minZ - 0.002 || fp.maxZ > FLAT_BOUNDS.maxZ + 0.002) {
        rec.wallCollision = true;
        continue;
      }
      for (const wb of wallBoxes) {
        const wPoly = [[wb.minX, wb.minZ], [wb.maxX, wb.minZ], [wb.maxX, wb.maxZ], [wb.minX, wb.maxZ]];
        if (satOverlap2D(fp.pts, wPoly, WALL_COLLISION_EPS)) {
          rec.wallCollision = true;
          break;
        }
      }
    }

    for (let i = 0; i < state.placed.length; i++) {
      for (let j = i + 1; j < state.placed.length; j++) {
        const a = state.placed[i], b = state.placed[j];
        const fa = footprints.get(a.uid), fb = footprints.get(b.uid);
        if (!fa || !fb) continue;
        // Check vertical overlap (5mm tolerance so stacking on console/desk is allowed!)
        if (fa.y1 <= fb.y0 + 0.005 || fb.y1 <= fa.y0 + 0.005) continue;
        if (satOverlap2D(fa.pts, fb.pts)) {
          a.itemCollision = true;
          b.itemCollision = true;
        }
      }
    }

    for (const rec of state.placed) {
      const bad = rec.wallCollision || rec.itemCollision;
      if (rec.mesh) {
        for (const c of rec.mesh.children) {
          if (c.userData.isCollisionWire) c.visible = bad;
        }
      }
    }
  }

  function computeNearestClearances(rec) {
    const fp = getItemFootprint(rec);
    if (!fp) return null;
    const walls = getSolidWallBoxes();
    let left = Infinity, right = Infinity, north = Infinity, south = Infinity;
    for (const wb of walls) {
      const zOverlap = fp.maxZ > wb.minZ + 0.02 && fp.minZ < wb.maxZ - 0.02;
      const xOverlap = fp.maxX > wb.minX + 0.02 && fp.minX < wb.maxX - 0.02;
      if (zOverlap) {
        if (wb.maxX <= fp.minX + 0.01) left = Math.min(left, fp.minX - wb.maxX);
        if (wb.minX >= fp.maxX - 0.01) right = Math.min(right, wb.minX - fp.maxX);
      }
      if (xOverlap) {
        if (wb.maxZ <= fp.minZ + 0.01) north = Math.min(north, fp.minZ - wb.maxZ);
        if (wb.minZ >= fp.maxZ - 0.01) south = Math.min(south, wb.minZ - fp.maxZ);
      }
    }
    const fmt = v => (v < 8 ? Math.max(0, Math.round(v * 1000)) + " mm" : "—");
    return { left: fmt(left), right: fmt(right), north: fmt(north), south: fmt(south) };
  }

  // =========================================================================
  // Smart Auto-Surface <-> Auto-Wallmount Placement Engine
  // =========================================================================
  function itemTagStr(cat) {
    return `${cat.id || ""} ${cat.name || ""} ${cat.model || ""}`;
  }
  function isTVItem(cat) {
    return cat.kind === "electronics" && /oled|qned|bravia|s95|s90|qn90|qn85|\btv\b|電視/i.test(itemTagStr(cat));
  }
  function isSoundbarItem(cat) {
    return /sonos-arc|sonos-beam|sonos-ray|soundbar|聲霸/i.test(itemTagStr(cat));
  }
  function isSpeakerItem(cat) {
    return /sonos-era|sonos-sub-mini|speaker|喇叭/i.test(itemTagStr(cat));
  }
  function isDesktopItem(cat) {
    return /mac-studio|studio-display|monitor|screen/i.test(itemTagStr(cat));
  }
  function isFloorOnlyAppliance(cat) {
    return /fridge|washer|styler|aerotower|sonos-sub-4|雪櫃|洗衣機|空氣|護理機/i.test(itemTagStr(cat));
  }
  function isWallMountable(cat) {
    if (!cat) return false;
    if (isTVItem(cat) || isSoundbarItem(cat) || isSpeakerItem(cat)) return true;
    if (cat.category === "wall") return true;
    if (!isDesktopItem(cat) && (cat.defaultElevationMm || 0) >= 850) return true;
    return false;
  }
  function isSurfacePlaceable(cat) {
    if (!cat) return false;
    if (isFloorOnlyAppliance(cat)) return false;
    if (isTVItem(cat) || isSoundbarItem(cat) || isSpeakerItem(cat) || isDesktopItem(cat)) return true;
    if (cat.kind === "electronics" && cat.dimensionsMm.h <= 950) return true;
    return false;
  }
  function isSupportSurface(cat, rec) {
    if (!cat || !rec) return false;
    const topMm = (rec.elevationMm || 0) + cat.dimensionsMm.h;
    if (topMm < 200 || topMm > 1550) return false;
    if (cat.kind === "electronics" || isTVItem(cat) || isSoundbarItem(cat) || isSpeakerItem(cat) || isDesktopItem(cat)) return false;
    const tag = itemTagStr(cat);
    if (/besta-tv|電視地櫃|電視櫃|tv bench|bedside|床頭櫃|vikhammer|malm-2/i.test(tag)) return true;
    if (/bed\b|bunk|underbed|sofa|chair|norraker-bench|stool|pax|billy|wardrobe|衣櫃|梳化|床|椅|長凳/i.test(tag)) return false;
    if (/besta|desk|alex|lagkapten|micke|trotten|table|lack|bedside|vikhammer|hemnes|malm-2|stall|bissa|trofast|eket|trones|櫃|檯|桌/i.test(tag)) {
      return true;
    }
    return false;
  }

  function pointInRotatedBox(px, pz, cx, cz, w, d, yawDeg, margin = 0.03) {
    const rad = THREE.MathUtils.degToRad(yawDeg || 0);
    const c = Math.cos(rad), s = Math.sin(rad);
    const dx = px - cx, dz = pz - cz;
    // Transform world delta into box local coords (inverse of R_y(yaw))
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    return Math.abs(lx) <= w / 2 + margin && Math.abs(lz) <= d / 2 + margin;
  }

  function findSupportSurfaceAt(rec, testX, testZ, searchRadius = 0) {
    let best = null;
    for (const other of state.placed) {
      if (other.uid === rec.uid) continue;
      const oCat = findCatalogItem(other.catalogId);
      if (!isSupportSurface(oCat, other)) continue;
      const ow = oCat.dimensionsMm.w / 1000;
      const od = oCat.dimensionsMm.d / 1000;
      const topMm = Math.round((other.elevationMm || 0) + oCat.dimensionsMm.h);
      const inside = pointInRotatedBox(testX, testZ, other.x, other.z, ow, od, other.yawDeg, 0.035 + searchRadius);
      if (!inside) continue;
      const dist = Math.hypot(testX - other.x, testZ - other.z);
      const score = (searchRadius > 0 ? -dist * 1000 : 0) + topMm * 0.1;
      if (!best || (searchRadius === 0 ? topMm > best.topMm : score > best.score)) {
        best = { rec: other, cat: oCat, topMm, dist, score };
      }
    }
    return best;
  }

  function findNearestWallInfo(cat, x, z, yawDeg) {
    const fp = getFootprintAt(cat, x, z, yawDeg, 0);
    const walls = getSolidWallBoxes();
    const halfD = cat.dimensionsMm.d / 2000;
    let best = null;
    for (const wb of walls) {
      const zOverlap = fp.maxZ > wb.minZ + 0.02 && fp.minZ < wb.maxZ - 0.02;
      const xOverlap = fp.maxX > wb.minX + 0.02 && fp.minX < wb.maxX - 0.02;
      if (zOverlap) {
        if (wb.maxX <= fp.minX + 0.05) {
          const dist = Math.max(0, fp.minX - wb.maxX);
          if (!best || dist < best.dist) {
            best = { dist, snapX: wb.maxX + halfD + 0.004, snapZ: z, yawDeg: 90, nx: 1, nz: 0 };
          }
        }
        if (wb.minX >= fp.maxX - 0.05) {
          const dist = Math.max(0, wb.minX - fp.maxX);
          if (!best || dist < best.dist) {
            best = { dist, snapX: wb.minX - halfD - 0.004, snapZ: z, yawDeg: -90, nx: -1, nz: 0 };
          }
        }
      }
      if (xOverlap) {
        if (wb.maxZ <= fp.minZ + 0.05) {
          const dist = Math.max(0, fp.minZ - wb.maxZ);
          if (!best || dist < best.dist) {
            best = { dist, snapX: x, snapZ: wb.maxZ + halfD + 0.004, yawDeg: 0, nx: 0, nz: 1 };
          }
        }
        if (wb.minZ >= fp.maxZ - 0.05) {
          const dist = Math.max(0, wb.minZ - fp.maxZ);
          if (!best || dist < best.dist) {
            best = { dist, snapX: x, snapZ: wb.minZ - halfD - 0.004, yawDeg: 180, nx: 0, nz: -1 };
          }
        }
      }
    }
    return best;
  }

  function getSmartWallMountMm(rec, cat, x, z, supportBelow) {
    const maxZ = Math.max(0, Math.round(WALL_FULL_H * 1000 - cat.dimensionsMm.h));
    if (isSoundbarItem(cat)) {
      // Check if a wall-mounted TV is right above this spot -> tuck neatly 100mm below TV!
      let tvAbove = null;
      for (const other of state.placed) {
        if (other.uid === rec.uid) continue;
        const oCat = findCatalogItem(other.catalogId);
        if (!oCat || !isTVItem(oCat)) continue;
        if ((other.elevationMm || 0) >= 620 && Math.hypot(other.x - x, other.z - z) < 0.75) {
          tvAbove = other;
          break;
        }
      }
      const floorMin = supportBelow ? supportBelow.topMm + 110 : 560;
      if (tvAbove) {
        const belowTv = Math.round(tvAbove.elevationMm - cat.dimensionsMm.h - 100);
        return Math.min(maxZ, Math.max(floorMin, belowTv));
      }
      return Math.min(maxZ, supportBelow ? supportBelow.topMm + 180 : 750);
    }
    if (isTVItem(cat)) {
      const target = supportBelow ? Math.max(supportBelow.topMm + 220, 920) : (cat.defaultElevationMm || 950);
      return Math.min(maxZ, Math.round(target));
    }
    if (isSpeakerItem(cat)) return Math.min(maxZ, 1150);
    if (cat.category === "wall") return Math.min(maxZ, cat.defaultElevationMm || 1450);
    return Math.min(maxZ, cat.defaultElevationMm || 950);
  }

  function getMountStatus(rec, cat) {
    if (!rec || !cat) return { mode: "floor", support: null, wall: null };
    const elev = Math.round(rec.elevationMm || 0);
    const support = findSupportSurfaceAt(rec, rec.x, rec.z, 0);
    const wall = findNearestWallInfo(cat, rec.x, rec.z, rec.yawDeg);
    if (support && Math.abs(elev - support.topMm) <= 25) {
      return { mode: "surface", support, wall };
    }
    if (elev >= 150 && wall && wall.dist <= 0.085) {
      return { mode: "wall", support, wall };
    }
    if (elev <= 15) {
      return { mode: "floor", support, wall };
    }
    return { mode: isWallMountable(cat) ? "wall" : "custom", support, wall };
  }

  function applyAutoPlacementDuringDrag(rec, cat, rawX, rawZ, altKey) {
    if (altKey) return;
    const canSurface = isSurfacePlaceable(cat);
    const canWall = isWallMountable(cat);
    if (!canSurface && !canWall) return;

    const support = findSupportSurfaceAt(rec, rec.x, rec.z, 0);
    const wallAtActual = findNearestWallInfo(cat, rec.x, rec.z, rec.yawDeg);
    // Measure distance from raw intended position (post-wall-clamp) so pulling off wall breaks free smoothly
    const rawWall = findNearestWallInfo(cat, rawX, rawZ, rec.yawDeg);
    const WALL_ENGAGE_M = 0.032;
    const WALL_RELEASE_M = 0.072;
    const curState = rec._dragMountState || getMountStatus(rec, cat).mode;

    if (canWall && canSurface) {
      // 1. Push flush into a wall -> auto-switch UP to Wall-Mount!
      if (wallAtActual && wallAtActual.dist <= WALL_ENGAGE_M && curState !== "wall") {
        const refPt = [rec.x, rec.z];
        let sx = wallAtActual.snapX, sz = wallAtActual.snapZ, syaw = wallAtActual.yawDeg;
        if (collidesAnyWall(cat, sx, sz, syaw, rec.elevationMm) || segmentCrossesAnyWall(rec.x, rec.z, sx, sz)) {
          const p = pushOutOfWalls(cat, sx, sz, syaw, rec.elevationMm, 0.8, refPt);
          if (p.ok) { sx = p.x; sz = p.z; }
          else { sx = rec.x; sz = rec.z; syaw = rec.yawDeg; }
        }
        if (!collidesAnyWall(cat, sx, sz, syaw, rec.elevationMm) && !segmentCrossesAnyWall(rec.x, rec.z, sx, sz)) {
          rec.x = sx;
          rec.z = sz;
          rec.yawDeg = syaw;
        }
        rec.elevationMm = getSmartWallMountMm(rec, cat, sx, sz, support);
        rec._dragMountState = "wall";
        showToast(`🧱 已自動切換為掛牆 (Z ${rec.elevationMm} mm)`);
        return;
      }

      // 2. Currently Wall-Mounted: stay cleanly glued along the wall until pulled forward >= 72mm!
      if (curState === "wall") {
        if (rawWall && rawWall.dist < WALL_RELEASE_M) {
          if (wallAtActual && !collidesAnyWall(cat, wallAtActual.snapX, wallAtActual.snapZ, wallAtActual.yawDeg, rec.elevationMm) && !segmentCrossesAnyWall(rec.x, rec.z, wallAtActual.snapX, wallAtActual.snapZ)) {
            rec.x = wallAtActual.snapX;
            rec.z = wallAtActual.snapZ;
            rec.yawDeg = wallAtActual.yawDeg;
          }
          return;
        }
        // Pulled off wall! Check if over a cabinet/table surface -> drop straight onto cabinet!
        if (support) {
          rec.elevationMm = support.topMm;
          rec._dragMountState = "surface";
          showToast(`📺 已自動放上櫃面 (${support.rec.label || support.cat.name} · ${support.topMm} mm)`);
          return;
        }
        // Pulled off wall over open floor -> drop to floor
        rec.elevationMm = 0;
        rec._dragMountState = "floor";
        showToast("⬇️ 已離開牆面放落地面 (0 mm)");
        return;
      }

      // 3. Currently on Surface or Floor: automatically land on any cabinet/table dragged over!
      if (support) {
        if (rec.elevationMm !== support.topMm || curState !== "surface") {
          rec.elevationMm = support.topMm;
          rec._dragMountState = "surface";
          showToast(`📺 已自動放上櫃面 (${support.rec.label || support.cat.name} · ${support.topMm} mm)`);
        }
        return;
      }

      // 4. Not over a cabinet and not flush to a wall -> drop to floor
      if (rec.elevationMm !== 0 || curState !== "floor") {
        rec.elevationMm = 0;
        rec._dragMountState = "floor";
      }
      return;
    }

    if (canSurface && !canWall) {
      // Desktop items (Mac Studio, Studio Display 27"): auto-land on desk/cabinet surface, drop to floor if dragged off
      if (support) {
        if (rec.elevationMm !== support.topMm || curState !== "surface") {
          rec.elevationMm = support.topMm;
          rec._dragMountState = "surface";
          showToast(`🖥️ 已放上檯/櫃面 (${support.rec.label || support.cat.name} · ${support.topMm} mm)`);
        }
      } else if (rec.elevationMm !== 0) {
        rec.elevationMm = 0;
        rec._dragMountState = "floor";
      }
      return;
    }

    if (canWall && !canSurface) {
      // Pure wall-mount cabinets/shelves: gently align back to wall when close
      if (wallAtActual && wallAtActual.dist <= 0.055) {
        if (!collidesAnyWall(cat, wallAtActual.snapX, wallAtActual.snapZ, wallAtActual.yawDeg, rec.elevationMm) && !segmentCrossesAnyWall(rec.x, rec.z, wallAtActual.snapX, wallAtActual.snapZ)) {
          rec.x = wallAtActual.snapX;
          rec.z = wallAtActual.snapZ;
          rec.yawDeg = wallAtActual.yawDeg;
        }
      }
    }
  }

  function toggleMountModeForSelected() {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec || rec.locked) return;
    const cat = findCatalogItem(rec.catalogId);
    if (!cat) return;
    const status = getMountStatus(rec, cat);

    // Currently Wall-Mounted (or elevated) -> Switch to Cabinet / Desk Surface!
    if (status.mode === "wall" || status.mode === "custom") {
      const support = findSupportSurfaceAt(rec, rec.x, rec.z, 0) || findSupportSurfaceAt(rec, rec.x, rec.z, 0.9);
      if (support) {
        // Place cleanly on the cabinet surface, nudged forward from wall so it stays in surface mode
        let tx = rec.x, tz = rec.z, tyaw = support.rec.yawDeg;
        const wall = findNearestWallInfo(cat, support.rec.x, support.rec.z, tyaw);
        if (wall) {
          // Center depth-wise on the cabinet (guaranteed clear of wall >= 90mm if cabinet is >= 250mm deep)
          if (Math.abs(wall.nx) > 0.5) {
            tx = support.rec.x;
            // Clamp Z within support length
            const halfSpan = Math.max(0.05, (support.cat.dimensionsMm.w - cat.dimensionsMm.w) / 2000);
            if (Math.abs(tz - support.rec.z) > halfSpan + 0.15) tz = support.rec.z;
          } else {
            tz = support.rec.z;
            const halfSpan = Math.max(0.05, (support.cat.dimensionsMm.w - cat.dimensionsMm.w) / 2000);
            if (Math.abs(tx - support.rec.x) > halfSpan + 0.15) tx = support.rec.x;
          }
        } else {
          tx = support.rec.x; tz = support.rec.z;
        }
        if (collidesAnyWall(cat, tx, tz, tyaw, support.topMm) || segmentCrossesAnyWall(rec.x, rec.z, tx, tz)) {
          const p = pushOutOfWalls(cat, tx, tz, tyaw, support.topMm, 1.0, [rec.x, rec.z]);
          if (p.ok) { tx = p.x; tz = p.z; }
          else { tx = rec.x; tz = rec.z; tyaw = rec.yawDeg; }
        }
        if (collidesAnyWall(cat, tx, tz, tyaw, support.topMm)) {
          showToast("⚠ 該位置貼牆太近，未能切換落櫃面");
          return;
        }
        rec.x = tx;
        rec.z = tz;
        rec.yawDeg = tyaw;
        rec.elevationMm = support.topMm;
        rec._dragMountState = "surface";
        syncPlacedMeshTransform(rec);
        evaluateCollisions();
        updateSelectionRing();
        renderPlacedUI();
        saveToLocalStorage();
        showToast(`📺 已放落櫃面 (${support.rec.label || support.cat.name} · Z ${support.topMm} mm)`);
        return;
      }
      // No cabinet nearby -> drop to floor
      rec.elevationMm = 0;
      rec._dragMountState = "floor";
      syncPlacedMeshTransform(rec);
      evaluateCollisions();
      updateSelectionRing();
      renderPlacedUI();
      saveToLocalStorage();
      showToast("⬇️ 附近未見櫃面，已放落地面 (Z 0 mm)");
      return;
    }

    // Currently on Cabinet Surface or Floor -> Switch to Wall-Mount!
    if (isWallMountable(cat)) {
      const wall = findNearestWallInfo(cat, rec.x, rec.z, rec.yawDeg);
      if (!wall || wall.dist > 3.5) {
        showToast("⚠ 附近搵唔到可掛牆嘅牆身");
        return;
      }
      const support = findSupportSurfaceAt(rec, rec.x, rec.z, 0.25);
      let tx = wall.snapX, tz = wall.snapZ, tyaw = wall.yawDeg;
      const targetElev = getSmartWallMountMm(rec, cat, tx, tz, support);
      if (collidesAnyWall(cat, tx, tz, tyaw, targetElev) || segmentCrossesAnyWall(rec.x, rec.z, tx, tz)) {
        const p = pushOutOfWalls(cat, tx, tz, tyaw, targetElev, 1.2, [rec.x, rec.z]);
        if (!p.ok) { showToast("⚠ 該牆面寬度唔夠掛牆"); return; }
        tx = p.x; tz = p.z;
      }
      rec.x = tx;
      rec.z = tz;
      rec.yawDeg = tyaw;
      rec.elevationMm = targetElev;
      rec._dragMountState = "wall";
      syncPlacedMeshTransform(rec);
      evaluateCollisions();
      updateSelectionRing();
      renderPlacedUI();
      saveToLocalStorage();
      showToast(`🧱 已轉為掛牆模式 (背貼牆 · Z ${targetElev} mm)`);
    }
  }

  function toggleVariantForSelected() {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec || rec.locked) return;
    const oldCat = findCatalogItem(rec.catalogId);
    if (!oldCat || !oldCat.variantToggle) return;
    const vt = oldCat.variantToggle;
    const newCat = findCatalogItem(vt.targetId);
    if (!newCat) return;

    const rad = THREE.MathUtils.degToRad(rec.yawDeg || 0);
    const deltaHalfD = (newCat.dimensionsMm.d - oldCat.dimensionsMm.d) / 2000;
    let nx = rec.x + Math.sin(rad) * deltaHalfD;
    let nz = rec.z + Math.cos(rad) * deltaHalfD;

    if (collidesAnyWall(newCat, nx, nz, rec.yawDeg, rec.elevationMm) || segmentCrossesAnyWall(rec.x, rec.z, nx, nz)) {
      const p = pushOutOfWalls(newCat, nx, nz, rec.yawDeg, rec.elevationMm, 1.25, [rec.x, rec.z]);
      if (!p.ok) {
        showToast("⚠ 空間唔夠切換形態，請先移開少少再試");
        return;
      }
      nx = p.x;
      nz = p.z;
    }

    if (rec.mesh) furnitureGroup.remove(rec.mesh);
    rec.catalogId = newCat.id;
    rec.x = nx;
    rec.z = nz;
    rec.mesh = buildFurnitureGroup(newCat, rec);
    furnitureGroup.add(rec.mesh);
    syncPlacedMeshTransform(rec);
    evaluateCollisions();
    updateSelectionRing();
    renderPlacedUI();
    saveToLocalStorage();
    showToast(vt.toast || "已切換形態");
  }

  function updateMountToggleButtons(rec, cat) {
    const hudBtn = document.getElementById("hud-toggle-mount");
    const inspBtn = document.getElementById("btn-toggle-mount");
    const hudVarBtn = document.getElementById("hud-toggle-variant");
    const inspVarBtn = document.getElementById("btn-toggle-variant");
    const nameEl = document.getElementById("hud-selected-name");
    if (!rec || !cat) {
      if (hudBtn) hudBtn.hidden = true;
      if (inspBtn) inspBtn.hidden = true;
      if (hudVarBtn) hudVarBtn.hidden = true;
      if (inspVarBtn) inspVarBtn.hidden = true;
      return;
    }
    const vt = cat.variantToggle || null;
    if (hudVarBtn) {
      hudVarBtn.hidden = !vt;
      if (vt) hudVarBtn.textContent = vt.btnLabel;
    }
    if (inspVarBtn) {
      inspVarBtn.hidden = !vt;
      if (vt) inspVarBtn.textContent = vt.btnLabel;
    }

    const showToggle = isWallMountable(cat) && isSurfacePlaceable(cat);
    const status = getMountStatus(rec, cat);
    const badge = vt && vt.badge
      ? (" · " + vt.badge)
      : (status.mode === "wall" ? " · 🧱掛牆" : (status.mode === "surface" ? " · 📺櫃面" : ""));
    if (nameEl) nameEl.textContent = (rec.label || cat.name) + badge;

    if (!showToggle) {
      if (hudBtn) hudBtn.hidden = true;
      if (inspBtn) inspBtn.hidden = true;
      return;
    }
    const isWall = status.mode === "wall" || status.mode === "custom";
    const label = isWall ? "📺 放落櫃面" : "🧱 轉為掛牆";
    if (hudBtn) { hudBtn.hidden = false; hudBtn.textContent = label; }
    if (inspBtn) { inspBtn.hidden = false; inspBtn.textContent = label; }
  }

  function updateSelectionRing() {
    while (selectionRingGroup.children.length) selectionRingGroup.remove(selectionRingGroup.children[0]);
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) {
      selectionRingGroup.visible = false;
      document.getElementById("quick-obj-bar").hidden = true;
      updateMountToggleButtons(null, null);
      return;
    }
    const cat = findCatalogItem(rec.catalogId);
    if (!cat) return;
    const wm = cat.dimensionsMm.w / 1000 + 0.06;
    const dm = cat.dimensionsMm.d / 1000 + 0.06;
    const color = (rec.wallCollision || rec.itemCollision) ? 0xd63031 : 0x1a5647;

    const ringPts = [
      new THREE.Vector3(-wm / 2, 0.02, -dm / 2),
      new THREE.Vector3(wm / 2, 0.02, -dm / 2),
      new THREE.Vector3(wm / 2, 0.02, dm / 2),
      new THREE.Vector3(-wm / 2, 0.02, dm / 2),
      new THREE.Vector3(-wm / 2, 0.02, -dm / 2)
    ];
    selectionRingGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts), new THREE.LineBasicMaterial({ color })));

    // Front-direction arrow (+Z in local item space)
    const arrowPts = [
      new THREE.Vector3(0, 0.025, dm / 2),
      new THREE.Vector3(0, 0.025, dm / 2 + 0.18),
      new THREE.Vector3(-0.06, 0.025, dm / 2 + 0.11),
      new THREE.Vector3(0, 0.025, dm / 2 + 0.18),
      new THREE.Vector3(0.06, 0.025, dm / 2 + 0.11)
    ];
    selectionRingGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arrowPts), new THREE.LineBasicMaterial({ color })));

    selectionRingGroup.position.set(rec.x, (rec.elevationMm || 0) / 1000, rec.z);
    selectionRingGroup.rotation.y = THREE.MathUtils.degToRad(rec.yawDeg || 0);
    selectionRingGroup.visible = true;

    document.getElementById("quick-obj-bar").hidden = false;
    updateMountToggleButtons(rec, cat);
  }

  function addPlacedItem(catalogId, overrides = {}, restore = false) {
    const cat = findCatalogItem(catalogId);
    if (!cat) return null;
    const roomAnchor = ROOM_INFOS.find(r => r.id === (overrides.room || cat.defaultRoom)) || ROOM_INFOS[1];
    const uid = "obj_" + (state.nextUid++);
    const rec = {
      uid,
      catalogId,
      label: overrides.label || cat.name,
      x: overrides.x ?? roomAnchor.x,
      z: overrides.z ?? roomAnchor.z,
      elevationMm: overrides.elevationMm ?? (cat.defaultElevationMm || 0),
      yawDeg: overrides.yawDeg ?? 0,
      locked: !!overrides.locked,
      mesh: null
    };
    if (collidesAnyWall(cat, rec.x, rec.z, rec.yawDeg, rec.elevationMm)) {
      const safe = findSafeSpawnSpot(cat, rec.x, rec.z, rec.yawDeg, rec.elevationMm);
      rec.x = safe.x;
      rec.z = safe.z;
      rec.yawDeg = safe.yawDeg;
    }
    rec.mesh = buildFurnitureGroup(cat, rec);
    furnitureGroup.add(rec.mesh);
    syncPlacedMeshTransform(rec);
    state.placed.push(rec);
    if (!restore) {
      evaluateCollisions();
      saveToLocalStorage();
    }
    return rec;
  }

  function removePlacedItem(uid) {
    const idx = state.placed.findIndex(r => r.uid === uid);
    if (idx === -1) return;
    const [rec] = state.placed.splice(idx, 1);
    if (rec.mesh) furnitureGroup.remove(rec.mesh);
    if (state.selectedId === uid) state.selectedId = null;
    refreshMobile();
    evaluateCollisions();
    updateSelectionRing();
    renderPlacedUI();
    saveToLocalStorage();
  }

  function clearAllPlaced() {
    for (const rec of state.placed) {
      if (rec.mesh) furnitureGroup.remove(rec.mesh);
    }
    state.placed = [];
    state.selectedId = null;
    refreshMobile();
    evaluateCollisions();
    updateSelectionRing();
    renderPlacedUI();
    saveToLocalStorage();
  }

  function selectItem(uid, switchTab = false) {
    if (uid !== state.selectedId) finishMobileMove();
    state.selectedId = uid;
    evaluateCollisions();
    updateSelectionRing();
    renderPlacedUI();
    updateHelpChip();
    if (switchTab && uid) activateTab("inspector");
    refreshMobile();
  }

  // Persistence
  function syncUnitSelectorUI() {
    const selTower = document.getElementById("sel-tower");
    const selFloor = document.getElementById("sel-floor");
    const selUnit = document.getElementById("sel-unit");
    const metaPill = document.getElementById("unit-meta-pill");
    if (selTower) selTower.value = String(state.activeTower);
    if (selFloor) selFloor.value = String(state.activeFloor);
    if (selUnit) {
      const wantTower = Number(state.activeTower);
      const towerStacks = STACKS_DATA.stacks.filter(s => s.tower === wantTower);
      selUnit.innerHTML = "";
      for (const s of towerStacks) {
        const opt = document.createElement("option");
        opt.value = s.unit;
        const badge = s.templateStatus === "verified" ? " ✓" : "";
        opt.textContent = `${s.unit} · ${s.layoutType}${badge}`;
        selUnit.appendChild(opt);
      }
      selUnit.value = state.activeUnit;
    }
    const st = getActiveStack();
    if (metaPill) {
      const mpd = (88.5 + getFloorY(state.activeFloor)).toFixed(1);
      const isVerified = st.templateStatus === "verified";
      metaPill.textContent = `${st.facingLabel.split(" ")[0]} ${st.facingBearingDeg.toFixed(0)}° · ${isVerified ? "精準2BR" : "預覽"} · ${mpd}m`;
      metaPill.classList.toggle("pending", !isVerified);
    }
    const obsSel = document.getElementById("polar-obs-point");
    if (obsSel) {
      for (const opt of obsSel.options) {
        const o = st.obsPoints[opt.value];
        if (o && o.label) opt.textContent = o.label;
      }
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function saveToLocalStorage() {
    try {
      const key = getUnitStorageKey();
      const payload = {
        unitKey: `${state.activeTower}-${state.activeFloor}-${state.activeUnit}`,
        customCatalog: state.customCatalog,
        nextUid: state.nextUid,
        placed: state.placed.map(r => ({
          catalogId: r.catalogId,
          label: r.label,
          x: r.x,
          z: r.z,
          elevationMm: r.elevationMm,
          yawDeg: r.yawDeg,
          locked: r.locked
        }))
      };
      localStorage.setItem(key, JSON.stringify(payload));
    } catch (_) {}
  }

  function restoreLayoutFromData(data) {
    if (!data || !Array.isArray(data.placed)) return 0;
    const customList = Array.isArray(data.customCatalog) ? data.customCatalog : [];
    const customIds = new Set(customList.map(it => it && it.id).filter(Boolean));
    for (const c of customList) {
      if (c && c.id && !state.customCatalog.some(x => x.id === c.id)) state.customCatalog.push(c);
    }
    const ids = new Set(CATALOG_SRC.items.map(item => item.id));
    for (const item of state.placed) {
      if (item.mesh) furnitureGroup.remove(item.mesh);
    }
    state.placed = [];
    state.selectedId = null;
    const placed = data.placed.filter(item => item && (ids.has(item.catalogId) || customIds.has(item.catalogId)));
    for (const item of placed) addPlacedItem(item.catalogId, item, true);
    state.nextUid = Math.max(data.nextUid || 1, state.placed.length + 1);
    renderCatalogUI();
    renderPlacedUI();
    evaluateCollisions();
    updateSelectionRing();
    return placed.length;
  }
  const restoreLayout = restoreLayoutFromData;

  function loadFromLocalStorage() {
    for (const item of state.placed) {
      if (item.mesh) furnitureGroup.remove(item.mesh);
    }
    state.placed = [];
    state.selectedId = null;
    try {
      const raw = localStorage.getItem(getUnitStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        restoreLayoutFromData(parsed);
        return;
      }
    } catch (_) {}
    renderPlacedUI();
    evaluateCollisions();
    updateSelectionRing();
  }

  function applyUnitMirrorTransform() {
    const st = getActiveStack();
    unitInteriorRoot.scale.x = st.mirrorX < 0 ? -1 : 1;
    unitInteriorRoot.position.x = st.mirrorX < 0 ? MIRROR_PIVOT_X : 0;
    unitInteriorRoot.updateMatrixWorld(true);
  }

  async function setUnit(tower, floor, unit, { resetSliceCamera = false } = {}) {
    saveToLocalStorage();
    const targetTower = Number(tower) === 2 ? 2 : 1;
    const targetFloor = THREE.MathUtils.clamp(Math.round(Number(floor) || 18), 5, 32);
    const towerStacks = STACKS_DATA.stacks.filter(s => s.tower === targetTower);
    let st = STACK_BY_KEY.get(`${targetTower}_${unit}`);
    if (!st) {
      st = towerStacks.find(s => s.templateStatus === "verified") || towerStacks[0];
    }
    state.activeTower = st.tower;
    state.activeFloor = targetFloor;
    state.activeUnit = st.unit;

    syncUnitSelectorUI();
    applyUnitMirrorTransform();
    loadFromLocalStorage();
    updateFloorSliceGeometry(true);
    applyModeVisuals();
    refreshMobile();

    if (state.mode === "tower" || state.useRealSun) {
      await ensureSkylineLoaded();
      if (resetSliceCamera) applyTowerCameraPreset("slice");
      else updateLighting();
    } else {
      updateLighting();
    }
  }

  function syncTowerCheckboxes() {
    const pairs = [
      ["chk-tower1", state.showTower1],
      ["chk-tower2", state.showTower2],
      ["chk-surroundings", state.showSurroundings],
      ["chk-tower-above", state.showTowerAbove],
      ["chk-real-sun", state.useRealSun],
      ["chk-polar-surroundings", state.polarIncludeSurroundings],
      ["chk-polar-ext-inline", state.polarIncludeSurroundings],
      ["chk-shadow-proxy", state.showShadowProxy]
    ];
    for (const [id, val] of pairs) {
      const el = document.getElementById(id);
      if (el) el.checked = !!val;
    }
  }

  async function applyTowerCameraPreset(preset) {
    await ensureSkylineLoaded();
    const st = getActiveStack();
    const fY = getFloorY(state.activeFloor);
    if (preset === "skyline") {
      state.mode = "tower";
      state.useRealSun = true;
      state.showTower1 = true;
      state.showTower2 = true;
      state.showTowerAbove = true;
      state.showSurroundings = true;
      camState.target.set(55, fY - 10, 95);
      camState.yaw = -0.68;
      camState.pitch = 0.34;
      camState.distance = 520;
    } else if (preset === "towers") {
      state.mode = "tower";
      state.useRealSun = true;
      state.showTower1 = true;
      state.showTower2 = true;
      state.showTowerAbove = true;
      camState.target.set(24, fY - 4, 24);
      camState.yaw = -0.90;
      camState.pitch = 0.25;
      camState.distance = 256;
    } else if (preset === "slice") {
      state.mode = "tower";
      state.useRealSun = true;
      state.showTower1 = true;
      state.showTower2 = true;
      state.showTowerAbove = false;
      const obsBal = st.obsPoints.balcony_rail || st.obsPoints.living_balcony;
      const bearing = obsBal.facingBearingDeg ?? st.facingBearingDeg;
      const rad = THREE.MathUtils.degToRad(bearing - SITE_CONST.bearingXDeg);
      camState.target.set(obsBal.xz[0] - Math.cos(rad) * 3.5, fY + 1.2, obsBal.xz[1] - Math.sin(rad) * 3.5);
      camState.yaw = Math.atan2(Math.cos(rad), Math.sin(rad)) + 0.35;
      camState.pitch = 0.72;
      camState.distance = 76;
    } else if (preset === "unit_interior") {
      state.mode = "cutaway";
      state.useRealSun = true;
      state.showTower1 = false;
      state.showTower2 = false;
      state.showTowerAbove = false;
      camState.target.set(2.55, 0.8, 3.15);
      camState.yaw = 0.42;
      camState.pitch = 0.72;
      camState.distance = 11.2;
    }
    syncTowerCheckboxes();
    for (const b of document.querySelectorAll(".mode-bar [data-mode]")) {
      b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
    }
    for (const b of document.querySelectorAll("#sun-toolbar [data-cam-preset]")) {
      b.classList.toggle("active", b.dataset.camPreset === preset);
    }
    applyModeVisuals();
    updateCameraTransform();
    updateHelpChip();
    refreshMobile();
  }

  function applyModeVisuals() {
    const isFullHeight = state.mode === "full" || state.mode === "walk" || state.mode === "tower";
    const wallH = state.mode === "cutaway" ? WALL_CUTAWAY_H : state.mode === "plan" ? WALL_PLAN_H : WALL_FULL_H;
    for (const m of verifiedWallMeshes) {
      m.scale.y = wallH;
    }
    envelopeGroup.visible = state.showEnvelope;
    interiorFinishGroup.visible = state.showInteriorDetails;
    for (const part of interiorCeilingParts) {
      part.visible = isFullHeight;
    }
    for (const item of interiorFrameParts) {
      if (isFullHeight) {
        item.mesh.visible = true;
        item.mesh.scale.y = 1;
        item.mesh.position.y = (item.y0 + item.y1) / 2;
      } else {
        item.mesh.visible = state.mode === "cutaway";
        const clipped = Math.min(item.y1, wallH);
        item.mesh.scale.y = clipped / (item.y1 - item.y0);
        item.mesh.position.y = clipped / 2;
      }
    }
    bathFixturesGroup.visible = state.showBathFixtures;
    kitchenFixturesGroup.visible = state.showKitchenFixtures;
    for (const item of kitchenTallParts) {
      if (isFullHeight) {
        item.mesh.visible = true;
        if (item.clipToWall) {
          item.mesh.scale.y = 1;
          item.mesh.position.y = (item.y0 + item.y1) / 2;
        }
      } else if (item.clipToWall) {
        if (item.y0 >= wallH) {
          item.mesh.visible = false;
        } else {
          item.mesh.visible = true;
          const clippedTop = Math.min(item.y1, wallH);
          const origH = item.y1 - item.y0;
          const newH = Math.max(0.02, clippedTop - item.y0);
          item.mesh.scale.y = newH / origH;
          item.mesh.position.y = item.y0 + newH / 2;
        }
      } else {
        item.mesh.visible = state.mode === "cutaway" && item.y0 < wallH;
      }
    }
    for (const item of bathTallParts) {
      if (isFullHeight) {
        item.mesh.visible = true;
        if (item.clipToWall) {
          item.mesh.scale.y = 1;
          item.mesh.position.y = (item.y0 + item.y1) / 2;
        }
      } else if (item.clipToWall) {
        if (item.y0 >= wallH) {
          item.mesh.visible = false;
        } else {
          item.mesh.visible = true;
          const clippedTop = Math.min(item.y1, wallH);
          const origH = item.y1 - item.y0;
          const newH = Math.max(0.02, clippedTop - item.y0);
          item.mesh.scale.y = newH / origH;
          item.mesh.position.y = item.y0 + newH / 2;
        }
      } else {
        item.mesh.visible = state.mode === "cutaway" && item.y0 < wallH;
      }
    }
    ceilingGroup.visible = state.showCeiling && state.mode !== "plan" && state.mode !== "cutaway";
    doorsGroup.visible = state.showDoors;
    doorClearanceGroup.visible = state.showDoors && state.showClearances && state.mode !== "walk" && state.mode !== "tower";
    gridGroup.visible = state.showGrid && state.mode !== "tower";

    const macroTowerMode = state.mode === "tower" || state.showTower1 || state.showTower2;
    unitInteriorRoot.visible = !macroTowerMode;
    towersGroup.visible = macroTowerMode;

    const showSurroundingMeshes = macroTowerMode && state.showSurroundings && state.mode !== "plan";
    siteBaseGroup.visible = macroTowerMode && state.mode !== "plan";
    t1BelowGroup.visible = state.showTower1;
    t1AboveGroup.visible = state.showTower1 && state.showTowerAbove;
    t2BelowGroup.visible = state.showTower2;
    t2AboveGroup.visible = state.showTower2 && state.showTowerAbove;
    estatePhase1Group.visible = showSurroundingMeshes;
    surroundingsGroup.visible = showSurroundingMeshes;
    activeObsMarkerGroup.visible = macroTowerMode && state.mode === "tower";

    const proxyAllowed = state.useRealSun && state.showShadowProxy && state.mode !== "plan" && unitInteriorRoot.visible;
    unitOverhangProxyGroup.visible = proxyAllowed;

    const showSunUI = state.mode === "tower" || state.useRealSun;
    document.getElementById("sun-toolbar").hidden = !showSunUI;
    document.getElementById("polar-panel").hidden = !showSunUI;

    const st = getActiveStack();
    const stNotice = document.getElementById("stage-b-notice");
    if (stNotice) {
      const showNotice = st.templateStatus !== "verified" && unitInteriorRoot.visible;
      stNotice.hidden = !showNotice;
      if (showNotice) {
        stNotice.textContent = `⚠️ Stage B 待補精準戶型（T${st.tower} ${st.unit} 室屬「${st.layoutType}」；240×90 天際日照與「${st.facingLabel}」為實測精準，室內間隔暫以 2BR 梗廚樣板顯示）`;
      }
    }

    syncTowerCheckboxes();
    updateLighting();
  }

  function updateHelpChip() {
    const chip = document.getElementById("help-chip");
    if (state.measureMode) {
      chip.textContent = "量度模式：點按兩處地面測量淨距離 (mm) · 再按一下「📏 量度距離」或 Esc 退出";
      return;
    }
    const sel = state.placed.find(r => r.uid === state.selectedId);
    if (sel) {
      chip.textContent = `已選「${sel.label}」· 直接拖曳移動 · R / Shift+R 旋轉 90° · 方向鍵微調 · Esc 取消`;
      return;
    }
    const st = getActiveStack();
    const msg = {
      cutaway: `T${st.tower}·${state.activeFloor}${st.unit} (${st.facingLabel}) · 拖曳空白處旋轉 · 滾輪縮放 · 點選傢俬擺位`,
      full: "全高牆身模式 · 拖曳旋轉查看吊櫃、燈槽、天花與冷氣位置 · R 旋轉",
      walk: "第一身行街模式 · WASD / 方向鍵步行 · 拖曳畫面環顧四周 · 左下方按鈕可瞬移至各房間",
      plan: "2D 正交尺寸圖 · 拖曳平移 · 滾輪縮放 · 點選傢俬可於 2D 直接拖曳對齊牆角",
      tower: `啟德天際線全高日照（T${st.tower}·${state.activeFloor}${st.unit}）· 拖曳旋轉 · 上方切換切面／天際線／日期時間`
    };
    chip.textContent = msg[state.mode];
  }

  function setMode(newMode) {
    state.mode = newMode;
    for (const b of document.querySelectorAll(".mode-bar [data-mode]")) {
      b.setAttribute("aria-pressed", String(b.dataset.mode === newMode));
    }
    document.getElementById("teleport-bar").hidden = newMode !== "walk";
    if (newMode === "plan") {
      camState.orthoPanX = 2.55;
      camState.orthoPanZ = 3.15;
      camState.orthoZoom = 1.0;
    } else if (newMode === "walk") {
      camState.walkPos.set(toDisplayX(1.18), EYE_HEIGHT, 2.95);
      camState.walkYaw = Math.PI;
      camState.walkPitch = -0.05;
    } else if (newMode === "tower") {
      state.showTower1 = true;
      state.showTower2 = true;
      state.useRealSun = true;
      state.showTowerAbove = true;
      ensureSkylineLoaded().then(() => {
        const fY = getFloorY(state.activeFloor);
        camState.target.set(24, fY - 4, 24);
        camState.yaw = -0.90;
        camState.pitch = 0.25;
        camState.distance = 256;
        for (const b of document.querySelectorAll("#sun-toolbar [data-cam-preset]")) {
          b.classList.toggle("active", b.dataset.camPreset === "towers");
        }
        applyModeVisuals();
        updateCameraTransform();
      });
    } else {
      state.showTower1 = false;
      state.showTower2 = false;
      if (camState.distance > 28) {
        camState.target.set(2.55, 0.8, 3.15);
        camState.yaw = 0.42;
        camState.pitch = 0.72;
        camState.distance = 11.2;
      }
    }
    updateRenderQuality();
    applyModeVisuals();
    updateCameraTransform();
    updateHelpChip();
    refreshMobile();
  }

  function updateCameraTransform() {
    const w = viewport.clientWidth || 1;
    const h = viewport.clientHeight || 1;
    const aspect = w / h;

    if (state.mode === "plan") {
      activeCamera = orthoCamera;
      const baseSpan = 10.6 / camState.orthoZoom;
      const halfH = baseSpan * 0.5;
      const halfW = halfH * aspect;
      orthoCamera.left = -halfW;
      orthoCamera.right = halfW;
      orthoCamera.top = halfH;
      orthoCamera.bottom = -halfH;
      orthoCamera.position.set(camState.orthoPanX, 25, camState.orthoPanZ);
      orthoCamera.up.set(0, 0, -1);
      orthoCamera.lookAt(camState.orthoPanX, 0, camState.orthoPanZ);
      orthoCamera.updateProjectionMatrix();
      return;
    }

    activeCamera = perspCamera;
    if (state.mode === "walk") {
      perspCamera.fov = 62;
      perspCamera.aspect = aspect;
      perspCamera.near = 0.08;
      perspCamera.position.copy(camState.walkPos);
      const lookDir = new THREE.Vector3(
        Math.sin(camState.walkYaw) * Math.cos(camState.walkPitch),
        Math.sin(camState.walkPitch),
        Math.cos(camState.walkYaw) * Math.cos(camState.walkPitch)
      );
      perspCamera.up.set(0, 1, 0);
      perspCamera.lookAt(camState.walkPos.clone().add(lookDir));
      perspCamera.updateProjectionMatrix();
    } else {
      perspCamera.fov = 44;
      perspCamera.aspect = aspect;
      perspCamera.near = camState.distance > 35 ? Math.min(2.5, camState.distance * 0.012) : 0.08;
      const cp = Math.cos(camState.pitch), sp = Math.sin(camState.pitch);
      const cy = Math.cos(camState.yaw), sy = Math.sin(camState.yaw);
      const distance = camState.distance * (mobileMedia.matches ? Math.max(1, 0.82 / aspect) : 1);
      perspCamera.position.set(
        camState.target.x + distance * cp * sy,
        camState.target.y + distance * sp,
        camState.target.z + distance * cp * cy
      );
      perspCamera.up.set(0, 1, 0);
      perspCamera.lookAt(camState.target);
      perspCamera.updateProjectionMatrix();
      const desiredShadowMode = camState.distance > 320 ? "skyline" : (camState.distance > 28 ? "tower" : "close");
      if (state.useRealSun && desiredShadowMode !== activeShadowMode) {
        updateLighting();
      }
    }
  }

  // Raycasting & Direct Object Dragging + Measure Tool
  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function getPointerNDC(event) {
    const rect = webglCanvas.getBoundingClientRect();
    return new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
  }

  function raycastFloor(event, yLevel = 0) {
    raycaster.setFromCamera(getPointerNDC(event), activeCamera);
    floorPlane.constant = -yLevel;
    const hit = new THREE.Vector3();
    return raycaster.ray.intersectPlane(floorPlane, hit) ? hit : null;
  }
  function raycastInteriorFloor(event, yLevel = 0) {
    const hit = raycastFloor(event, yLevel);
    if (!hit) return null;
    hit.x = toCanonicalX(hit.x);
    return hit;
  }

  function raycastPlacedObject(event) {
    raycaster.setFromCamera(getPointerNDC(event), activeCamera);
    const hits = raycaster.intersectObjects(furnitureGroup.children, true);
    for (const h of hits) {
      if (h.object.userData.isClearance || h.object.userData.isCollisionWire || h.object.isLine) continue;
      let obj = h.object;
      while (obj && !obj.userData.placedId) obj = obj.parent;
      if (obj && obj.userData.placedId) return obj.userData.placedId;
    }
    return null;
  }

  function snapVal(valM, altFree) {
    if (altFree || !state.snapMm) return valM;
    const step = state.snapMm / 1000;
    return Math.round(valM / step) * step;
  }

  // Measure tool visual update
  function updateMeasureVisuals() {
    while (measureGroup.children.length) measureGroup.remove(measureGroup.children[0]);
    const pts = state.measurePoints;
    if (!pts.length) return;
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xd9480f });
    for (const p of pts) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 16), dotMat);
      m.position.set(p.x, 0.04, p.z);
      measureGroup.add(m);
    }
    if (pts.length === 2) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(pts[0].x, 0.04, pts[0].z),
        new THREE.Vector3(pts[1].x, 0.04, pts[1].z)
      ]);
      measureGroup.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xd9480f })));
    }
  }

  // Pointer interaction state
  let pointerDown = false;
  let dragMode = null; // "orbit" | "pan" | "walk-look" | "object"
  let dragTargetRec = null;
  let dragPlaneY = 0;
  let dragOffset = new THREE.Vector3();
  let lastPointer = { x: 0, y: 0 };
  let downPos = { x: 0, y: 0 };
  let movedEnough = false;

  webglCanvas.addEventListener("pointerdown", (e) => {
    if (mobilePointer(e) || (e.button !== 0 && e.button !== 1 && e.button !== 2)) return;
    webglCanvas.setPointerCapture(e.pointerId);
    pointerDown = true;
    movedEnough = false;
    lastPointer = { x: e.clientX, y: e.clientY };
    downPos = { x: e.clientX, y: e.clientY };

    if (state.measureMode && e.button === 0) {
      const pt = raycastFloor(e, 0);
      if (pt) {
        if (state.measurePoints.length >= 2) state.measurePoints = [];
        state.measurePoints.push(pt);
        updateMeasureVisuals();
        if (state.measurePoints.length === 2) {
          const dMm = Math.round(state.measurePoints[0].distanceTo(state.measurePoints[1]) * 1000);
          showToast("量度距離：" + dMm + " mm");
        }
      }
      pointerDown = false;
      return;
    }

    // Check object hit (except in walk mode unless clicking directly)
    if (e.button === 0 && !e.shiftKey) {
      const hitId = raycastPlacedObject(e);
      if (hitId) {
        const rec = state.placed.find(r => r.uid === hitId);
        selectItem(hitId, false);
        if (rec && !rec.locked && state.mode !== "walk") {
          dragPlaneY = (rec.elevationMm || 0) / 1000;
          const hitPt = raycastInteriorFloor(e, dragPlaneY);
          if (hitPt) {
            const cat = findCatalogItem(rec.catalogId);
            rec._dragMountState = cat ? getMountStatus(rec, cat).mode : "floor";
            dragMode = "object";
            dragTargetRec = rec;
            dragOffset.set(rec.x - hitPt.x, 0, rec.z - hitPt.z);
            webglCanvas.classList.add("dragging-obj");
            return;
          }
        }
        return;
      }
    }

    if (state.mode === "walk") {
      dragMode = "walk-look";
    } else if (state.mode === "plan" || e.shiftKey || e.button === 1 || e.button === 2) {
      dragMode = "pan";
    } else {
      dragMode = "orbit";
    }
  });

  webglCanvas.addEventListener("pointermove", (e) => {
    if (mobilePointer(e)) return;
    if (!pointerDown || !dragMode) {
      if (!state.measureMode && state.mode !== "walk") {
        webglCanvas.style.cursor = raycastPlacedObject(e) ? "pointer" : "";
      } else {
        webglCanvas.style.cursor = "";
      }
      return;
    }
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 12) movedEnough = true;

    if (dragMode === "object" && dragTargetRec) {
      const hitPt = raycastInteriorFloor(e, dragPlaneY);
      if (hitPt) {
        const cat = findCatalogItem(dragTargetRec.catalogId);
        const wantX = THREE.MathUtils.clamp(snapVal(hitPt.x + dragOffset.x, e.altKey), FLAT_BOUNDS.minX, FLAT_BOUNDS.maxX);
        const wantZ = THREE.MathUtils.clamp(snapVal(hitPt.z + dragOffset.z, e.altKey), FLAT_BOUNDS.minZ, FLAT_BOUNDS.maxZ);
        if (cat) {
          const res = resolveWallConstrainedMove(
            cat, dragTargetRec.x, dragTargetRec.z, wantX, wantZ,
            dragTargetRec.yawDeg, dragTargetRec.elevationMm
          );
          dragTargetRec.x = res.x;
          dragTargetRec.z = res.z;
          applyAutoPlacementDuringDrag(dragTargetRec, cat, res.x, res.z, e.altKey);
        } else {
          dragTargetRec.x = wantX;
          dragTargetRec.z = wantZ;
        }
        syncPlacedMeshTransform(dragTargetRec);
        evaluateCollisions();
        updateSelectionRing();
        syncSelectedInputsOnly();
      }
    } else if (dragMode === "orbit") {
      camState.yaw -= dx * 0.0075;
      const minPitch = (state.showTower1 || state.showTower2 || state.mode === "tower") ? -0.35 : 0.08;
      camState.pitch = THREE.MathUtils.clamp(camState.pitch + dy * 0.0065, minPitch, Math.PI / 2 - 0.04);
      updateCameraTransform();
    } else if (dragMode === "pan") {
      if (state.mode === "plan") {
        const frustumH = 9.8 / camState.orthoZoom;
        const mPerPx = frustumH / (viewport.clientHeight || 600);
        camState.orthoPanX -= dx * mPerPx;
        camState.orthoPanZ -= dy * mPerPx;
      } else {
        const speed = camState.distance * 0.0014;
        const cy = Math.cos(camState.yaw), sy = Math.sin(camState.yaw);
        camState.target.x += (-dx * cy - dy * sy) * speed;
        camState.target.z += (dx * sy - dy * cy) * speed;
      }
      updateCameraTransform();
    } else if (dragMode === "walk-look") {
      camState.walkYaw -= dx * 0.0045;
      camState.walkPitch = THREE.MathUtils.clamp(camState.walkPitch - dy * 0.004, -1.1, 1.1);
      updateCameraTransform();
    }
  });

  function finishPointer(e) {
    if (mobilePointer(e)) return;
    if (dragMode === "object") {
      webglCanvas.classList.remove("dragging-obj");
      saveToLocalStorage();
      renderPlacedUI();
    } else if (!movedEnough && e.type === "pointerup" && !state.measureMode) {
      // Left-click empty space OR quick right-click anywhere -> deselect!
      if (e.button === 2 || (e.button === 0 && !raycastPlacedObject(e))) {
        if (state.selectedId) selectItem(null, false);
      }
    }
    pointerDown = false;
    dragMode = null;
    dragTargetRec = null;
  }
  webglCanvas.addEventListener("pointerup", finishPointer);
  webglCanvas.addEventListener("pointercancel", finishPointer);
  webglCanvas.addEventListener("contextmenu", e => e.preventDefault());

  webglCanvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = Math.exp(THREE.MathUtils.clamp(e.deltaY * 0.0012, -0.4, 0.4));
    const hasTowers = state.showTower1 || state.showTower2 || state.mode === "tower" || (state.showSurroundings && state.useRealSun);
    if (state.mode === "plan") {
      camState.orthoZoom = THREE.MathUtils.clamp(camState.orthoZoom / factor, hasTowers ? 0.06 : 0.45, 5.5);
    } else if (state.mode === "walk") {
      const step = -Math.sign(e.deltaY) * 0.25;
      camState.walkPos.x += Math.sin(camState.walkYaw) * step;
      camState.walkPos.z += Math.cos(camState.walkYaw) * step;
    } else {
      camState.distance = THREE.MathUtils.clamp(camState.distance * factor, 2.2, hasTowers ? 820 : 28);
    }
    updateCameraTransform();
  }, { passive: false });

  // Keyboard shortcuts & WASD walking
  const keysHeld = new Set();
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === "escape") {
      if (mobileMedia.matches && mobileApp.dataset.mobilePanel) {
        showMobilePanel(null);
        return;
      }
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (state.measureMode) toggleMeasureMode(false);
      else if (state.selectedId) { selectItem(null, false); showToast("已取消選取"); }
      return;
    }
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    keysHeld.add(k);

    if (k === "r" && state.selectedId) {
      e.preventDefault();
      rotateSelected(e.shiftKey ? 15 : 90);
    } else if (k === "d" && state.selectedId) {
      e.preventDefault();
      duplicateSelected();
    } else if ((k === "delete" || k === "backspace") && state.selectedId) {
      e.preventDefault();
      removePlacedItem(state.selectedId);
    } else if (k === "m") {
      toggleMeasureMode();
    } else if (e.key === "Home") {
      resetCamera();
    }
  });
  window.addEventListener("keyup", (e) => keysHeld.delete(e.key.toLowerCase()));

  function applyRotationConstrained(rec, targetDeg) {
    const cat = findCatalogItem(rec.catalogId);
    if (!cat) { rec.yawDeg = targetDeg; return true; }
    if (!collidesAnyWall(cat, rec.x, rec.z, targetDeg, rec.elevationMm)) {
      rec.yawDeg = targetDeg;
      return true;
    }
    const maxPush = Math.max(cat.dimensionsMm.w, cat.dimensionsMm.d) / 1000;
    const pushed = pushOutOfWalls(cat, rec.x, rec.z, targetDeg, rec.elevationMm, maxPush, [rec.x, rec.z]);
    if (pushed.ok) {
      rec.x = pushed.x;
      rec.z = pushed.z;
      rec.yawDeg = targetDeg;
      return true;
    }
    showToast("⚠ 空間不足，旋轉後會撞牆");
    return false;
  }

  function rotateSelected(deltaDeg) {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec || rec.locked) return;
    let next = ((rec.yawDeg || 0) + deltaDeg + 180) % 360 - 180;
    if (next <= -180) next += 360;
    if (!applyRotationConstrained(rec, Math.round(next))) return;
    syncPlacedMeshTransform(rec);
    evaluateCollisions();
    updateSelectionRing();
    renderPlacedUI();
    saveToLocalStorage();
  }

  function duplicateSelected() {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) return;
    const cat = findCatalogItem(rec.catalogId);
    let nx = rec.x, nz = rec.z;
    if (cat) {
      for (const [ox, oz] of [[0.25, 0.25], [-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25], [0, 0.3], [0, -0.3]]) {
        const res = resolveWallConstrainedMove(cat, rec.x, rec.z, rec.x + ox, rec.z + oz, rec.yawDeg, rec.elevationMm);
        if (Math.hypot(res.x - rec.x, res.z - rec.z) > 0.08) { nx = res.x; nz = res.z; break; }
      }
    }
    const copy = addPlacedItem(rec.catalogId, {
      label: rec.label,
      x: nx,
      z: nz,
      elevationMm: rec.elevationMm,
      yawDeg: rec.yawDeg
    });
    if (copy) {
      selectItem(copy.uid, false);
      showToast("已複製：" + copy.label);
    }
  }

  function resetCamera() {
    if (state.mode === "tower") {
      applyTowerCameraPreset("towers");
      return;
    }
    camState.target.set(2.55, 0.8, 3.15);
    camState.yaw = 0.42;
    camState.pitch = 0.72;
    camState.distance = 11.2;
    camState.orthoZoom = 1.0;
    camState.orthoPanX = 2.55;
    camState.orthoPanZ = 3.15;
    camState.walkPos.set(toDisplayX(1.18), EYE_HEIGHT, 2.95);
    camState.walkYaw = Math.PI;
    camState.walkPitch = -0.05;
    updateCameraTransform();
  }

  function teleportToRoom(roomId) {
    const rm = ROOM_INFOS.find(r => r.id === roomId);
    if (!rm) return;
    if (state.mode !== "walk") setMode("walk");
    const ex = toDisplayX(rm.eye[0]), ez = rm.eye[1];
    const lx = toDisplayX(rm.look[0]), lz = rm.look[1];
    camState.walkPos.set(ex, EYE_HEIGHT, ez);
    camState.walkYaw = Math.atan2(lx - ex, lz - ez);
    camState.walkPitch = -0.06;
    updateCameraTransform();
    showToast("已進入：" + rm.label);
  }

  // 2D Overlay HUD (Room labels, Door numbers, Measure line text)
  function drawHUD() {
    const w = viewport.clientWidth || 1;
    const h = viewport.clientHeight || 1;
    hudCtx.clearRect(0, 0, w, h);
    hudCtx.lineJoin = "round";

    function projectToScreen(x, y, z) {
      const v = new THREE.Vector3(x, y, z).project(activeCamera);
      if (v.z > 1) return null;
      return [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h];
    }

    // Architectural W x L dimension lines in 2D Plan mode
    if (state.showLabels && state.mode === "plan") {
      hudCtx.textAlign = "center";
      hudCtx.textBaseline = "middle";
      for (const dim of PLAN_DIM_LINES) {
        const a = projectToScreen(toDisplayX(dim.x1), 0.06, dim.z1);
        const b = projectToScreen(toDisplayX(dim.x2), 0.06, dim.z2);
        if (!a || !b) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const pxLen = Math.hypot(dx, dy);
        if (pxLen < 24) continue;
        const nx = -dy / pxLen, ny = dx / pxLen;
        const tick = 4.5;

        // Dimension line + end ticks
        hudCtx.strokeStyle = dim.subtle ? "rgba(42, 92, 78, 0.55)" : "rgba(24, 82, 66, 0.82)";
        hudCtx.lineWidth = dim.subtle ? 1.0 : 1.25;
        hudCtx.beginPath();
        hudCtx.moveTo(a[0], a[1]);
        hudCtx.lineTo(b[0], b[1]);
        hudCtx.moveTo(a[0] - nx * tick, a[1] - ny * tick);
        hudCtx.lineTo(a[0] + nx * tick, a[1] + ny * tick);
        hudCtx.moveTo(b[0] - nx * tick, b[1] - ny * tick);
        hudCtx.lineTo(b[0] + nx * tick, b[1] + ny * tick);
        hudCtx.stroke();

        // Crisp pill callout in center of dimension line
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        hudCtx.font = "700 10.5px -apple-system, BlinkMacSystemFont, monospace";
        const tw = hudCtx.measureText(dim.text).width + 8;
        const th = 15;
        hudCtx.fillStyle = "rgba(248, 250, 247, 0.92)";
        hudCtx.beginPath();
        if (hudCtx.roundRect) hudCtx.roundRect(mx - tw / 2, my - th / 2, tw, th, 4);
        else hudCtx.rect(mx - tw / 2, my - th / 2, tw, th);
        hudCtx.fill();
        hudCtx.strokeStyle = dim.subtle ? "rgba(42, 92, 78, 0.35)" : "rgba(24, 82, 66, 0.55)";
        hudCtx.lineWidth = 0.9;
        hudCtx.stroke();
        hudCtx.fillStyle = dim.subtle ? "#3e6257" : "#124235";
        hudCtx.fillText(dim.text, mx, my + 0.5);
      }
    }

    if (state.showLabels && state.mode !== "walk") {
      hudCtx.textAlign = "center";
      hudCtx.textBaseline = "middle";
      if ((state.mode === "plan" || camState.distance <= 24) && unitInteriorRoot.visible) {
        for (const rm of ROOM_INFOS) {
          if (rm.hideLabel) continue;
          const pt = projectToScreen(toDisplayX(rm.x), 0.05, rm.z);
          if (!pt) continue;
          hudCtx.font = "700 12px -apple-system, BlinkMacSystemFont, 'PingFang HK', sans-serif";
          hudCtx.lineWidth = 3.5;
          hudCtx.strokeStyle = "rgba(250, 251, 247, 0.90)";
          hudCtx.strokeText(rm.label, pt[0], pt[1]);
          hudCtx.fillStyle = "#1a3c32";
          hudCtx.fillText(rm.label, pt[0], pt[1]);
          if (rm.sub) {
            hudCtx.font = "600 10px -apple-system, sans-serif";
            hudCtx.strokeText(rm.sub, pt[0], pt[1] + 14);
            hudCtx.fillStyle = "#3f5b52";
            hudCtx.fillText(rm.sub, pt[0], pt[1] + 14);
          }
        }
      } else if (state.mode !== "plan" && TOWER_MASSING && (state.showTower1 || state.showTower2 || state.showSurroundings)) {
        const towerBadges = [];
        const stHud = getActiveStack();
        const fYHud = getFloorY(state.activeFloor);
        if (state.showTower1) {
          towerBadges.push({ x: 10.8, y: state.showTowerAbove ? 44.5 : fYHud + 6.5, z: 4.8, text: "🏢 第 1 座 Tower 1", style: "tower" });
        }
        if (state.showTower2) {
          towerBadges.push({ x: 39.1, y: state.showTowerAbove ? 44.5 : fYHud + 6.5, z: 43.6, text: "🏢 第 2 座 Tower 2", style: "tower" });
        }
        if (state.mode === "tower" && ((stHud.tower === 1 && state.showTower1) || (stHud.tower === 2 && state.showTower2))) {
          const curObs = stHud.obsPoints[state.polarObsKey] || stHud.obsPoints.living_balcony;
          const mpdStr = (88.5 + fYHud).toFixed(1);
          towerBadges.push({
            x: curObs.xz[0],
            y: fYHud + 2.8,
            z: curObs.xz[1],
            text: `📍 T${stHud.tower}·${state.activeFloor}${stHud.unit} (${mpdStr} mPD)`,
            style: "emerald"
          });
        }
        if (state.showSurroundings && estatePhase1Group.visible && camState.distance >= 90) {
          for (const b of [...(TOWER_MASSING.estatePhase1 || []), ...(TOWER_MASSING.surroundings || [])]) {
            if (!b.isLandmarkLabel || !b.centerXZ) continue;
            const yTop = (b.topRoofMpd || b.roofMpd) - 88.50 + 8;
            towerBadges.push({
              x: b.centerXZ[0], y: yTop, z: b.centerXZ[1],
              text: `${b.name} (${Math.round(b.topRoofMpd || b.roofMpd)}mPD)`,
              style: b.category === "estate_p1" ? "p1" : "landmark"
            });
          }
        }
        const vpRect = hudCanvas.getBoundingClientRect();
        const blockedRects = [];
        for (const uiId of ["polar-panel", "sun-toolbar"]) {
          const uel = document.getElementById(uiId);
          if (uel && !uel.hidden) {
            const ur = uel.getBoundingClientRect();
            blockedRects.push([ur.left - vpRect.left - 6, ur.top - vpRect.top - 6, ur.right - vpRect.left + 6, ur.bottom - vpRect.top + 6]);
          }
        }
        const cw = vpRect.width || 800, ch = vpRect.height || 600;
        for (const b of towerBadges) {
          const pt = projectToScreen(b.x, b.y, b.z);
          if (!pt) continue;
          const isSubtle = b.style === "landmark" || b.style === "p1";
          hudCtx.font = isSubtle
            ? "650 10.5px -apple-system, BlinkMacSystemFont, 'PingFang HK', sans-serif"
            : "700 11.5px -apple-system, BlinkMacSystemFont, 'PingFang HK', sans-serif";
          const tw = hudCtx.measureText(b.text).width + (isSubtle ? 12 : 14);
          const th = isSubtle ? 19 : 22;
          const x0 = pt[0] - tw / 2, y0 = pt[1] - th / 2, x1 = pt[0] + tw / 2, y1 = pt[1] + th / 2;
          if (x0 < 8 || x1 > cw - 8 || y0 < 8 || y1 > ch - 8) continue;
          let collides = false;
          for (const [rx0, ry0, rx1, ry1] of blockedRects) {
            if (x0 < rx1 && x1 > rx0 && y0 < ry1 && y1 > ry0) { collides = true; break; }
          }
          if (collides) continue;
          blockedRects.push([x0 - 4, y0 - 4, x1 + 4, y1 + 4]);
          hudCtx.fillStyle = b.style === "emerald"
            ? "rgba(16, 125, 92, 0.92)"
            : b.style === "p1"
              ? "rgba(248, 243, 232, 0.92)"
              : b.style === "landmark"
                ? "rgba(245, 247, 250, 0.88)"
                : "rgba(251, 252, 249, 0.92)";
          hudCtx.beginPath();
          if (hudCtx.roundRect) hudCtx.roundRect(x0, y0, tw, th, 7);
          else hudCtx.rect(x0, y0, tw, th);
          hudCtx.fill();
          hudCtx.strokeStyle = b.style === "emerald"
            ? "rgba(255, 255, 255, 0.90)"
            : b.style === "p1"
              ? "rgba(148, 128, 102, 0.55)"
              : "rgba(26, 60, 50, 0.35)";
          hudCtx.lineWidth = isSubtle ? 1.0 : 1.2;
          hudCtx.stroke();
          hudCtx.fillStyle = b.style === "emerald" ? "#ffffff" : "#182c25";
          hudCtx.fillText(b.text, pt[0], pt[1] + 0.5);
        }
      }
    }

    // Door index badges in 2D Plan
    if (state.showDoors && state.mode === "plan") {
      for (const d of doorStates) {
        const pt = projectToScreen(toDisplayX(d.closedPos[0]), 0.1, d.closedPos[2]);
        if (!pt) continue;
        hudCtx.beginPath();
        hudCtx.arc(pt[0], pt[1], 9, 0, Math.PI * 2);
        hudCtx.fillStyle = d.mechanism === "SLIDE" ? "#265a6e" : "#824c1e";
        hudCtx.fill();
        hudCtx.lineWidth = 1.5;
        hudCtx.strokeStyle = "#ffffff";
        hudCtx.stroke();
        hudCtx.font = "700 10px -apple-system, sans-serif";
        hudCtx.fillStyle = "#ffffff";
        hudCtx.textAlign = "center";
        hudCtx.textBaseline = "middle";
        hudCtx.fillText(String(d.index + 1), pt[0], pt[1] + 0.5);
      }
    }

    // Measurement callout
    if (state.measurePoints.length === 2) {
      const [p1, p2] = state.measurePoints;
      const mid = projectToScreen((p1.x + p2.x) / 2, 0.08, (p1.z + p2.z) / 2);
      if (mid) {
        const dist = Math.round(p1.distanceTo(p2) * 1000);
        const dx = Math.round(Math.abs(p2.x - p1.x) * 1000);
        const dz = Math.round(Math.abs(p2.z - p1.z) * 1000);
        const text = `${dist} mm (ΔX ${dx}, ΔY ${dz})`;
        hudCtx.font = "700 11.5px -apple-system, sans-serif";
        const tw = hudCtx.measureText(text).width + 14;
        hudCtx.fillStyle = "rgba(217, 72, 15, 0.94)";
        hudCtx.beginPath();
        hudCtx.roundRect ? hudCtx.roundRect(mid[0] - tw / 2, mid[1] - 13, tw, 24, 6) : hudCtx.rect(mid[0] - tw / 2, mid[1] - 13, tw, 24);
        hudCtx.fill();
        hudCtx.fillStyle = "#fff";
        hudCtx.textAlign = "center";
        hudCtx.textBaseline = "middle";
        hudCtx.fillText(text, mid[0], mid[1] - 1);
      }
    }
  }

  // Sidebar UI Rendering
  function activateTab(tabName) {
    for (const b of document.querySelectorAll(".tabs button")) {
      b.setAttribute("aria-selected", String(b.dataset.tab === tabName));
    }
    for (const p of document.querySelectorAll(".tab-pane")) {
      p.hidden = p.dataset.pane !== tabName;
    }
  }

  function renderCatalogUI() {
    const list = document.getElementById("catalog-list");
    list.innerHTML = "";
    const q = state.searchQuery.trim().toLowerCase();
    const items = getAllCatalogItems().filter(it => {
      if (state.activeCategory === "picks" && !it.isUserModel) return false;
      else if (state.activeCategory !== "all" && state.activeCategory !== "picks" && it.category !== state.activeCategory) return false;
      if (q && !(it.name + " " + (it.brand || "") + " " + (it.model || "") + " " + (it.notes || "")).toLowerCase().includes(q)) return false;
      return true;
    });
    if (!items.length) {
      list.innerHTML = `<p style="color:var(--muted);font-size:12px;text-align:center;padding:16px 0;">搵唔到符合條件嘅物件。</p>`;
      return;
    }
    for (const it of items) {
      const card = document.createElement("div");
      card.className = "cat-card";
      if (it.isUserModel) card.style.borderColor = "#93b8aa";
      const d = it.dimensionsMm;
      const safeUrl = it.url && /^https?:\/\//i.test(it.url) ? it.url : "";
      card.innerHTML = `
        <div class="cat-info">
          <div class="cat-title">${escapeHtml(it.name)}</div>
          <div class="cat-sub">${escapeHtml(it.brand || "")} ${it.model ? "· " + escapeHtml(it.model) : ""}${safeUrl ? ` · <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:none;font-weight:650;">產品頁 ↗</a>` : ""}</div>
          <div class="cat-tags">
            ${it.isUserModel ? '<span class="tag" style="background:#fef3d6;color:#8a5a00;">⭐ 精選型號</span>' : ""}
            ${it.mount === "wall" ? '<span class="tag" style="background:#e9e6f6;color:#463585;">🧱 掛牆</span>' : ""}
            <span class="tag">${d.w}×${d.d}×${d.h} mm</span>
            ${it.kind === "electronics" ? '<span class="tag elec">電器</span>' : ""}
            ${it.defaultElevationMm ? `<span class="tag elev">Z ${it.defaultElevationMm}mm</span>` : ""}
          </div>
        </div>
      `;
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn sm primary";
      addBtn.textContent = "+ 加入";
      addBtn.addEventListener("click", () => {
        const placed = addPlacedItem(it.id);
        if (placed) {
          selectItem(placed.uid, false);
          if (mobileMedia.matches) {
            if (state.mode === "walk") setMode("plan");
            showMobilePanel(null);
            showToast("已放入：" + it.name);
          } else {
            showToast("已放入：" + it.name + "（可直接拖拉或按 R 旋轉）");
          }
        }
      });
      card.appendChild(addBtn);
      list.appendChild(card);
    }
  }

  function syncSelectedInputsOnly() {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) return;
    document.getElementById("sel-x").value = Math.round(rec.x * 1000);
    document.getElementById("sel-y").value = Math.round(rec.z * 1000);
    document.getElementById("sel-z").value = Math.round(rec.elevationMm || 0);
    document.getElementById("sel-rot").value = rec.yawDeg || 0;
    document.getElementById("sel-rot-val").textContent = (rec.yawDeg || 0) + "°";

    const banner = document.getElementById("sel-collision-banner");
    if (rec.wallCollision) {
      banner.className = "status-banner danger";
      banner.textContent = "⚠ 與牆身重疊！請微調位置或旋轉角度。";
    } else if (rec.itemCollision) {
      banner.className = "status-banner warn";
      banner.textContent = "⚠ 與其他已放物件重疊（如要疊放請調整離地高度 Z）。";
    } else {
      banner.className = "status-banner ok";
      banner.textContent = "圖上未見與已核實牆段或其他物件重疊。實際擺位須覆尺。";
    }

    const cl = computeNearestClearances(rec);
    if (cl) {
      document.getElementById("sel-clearances").innerHTML =
        `<strong>圖上距離（已核實牆段）</strong><br>未核實牆段、完成面及門窗仍須覆尺。<br>左 ${cl.left} · 右 ${cl.right} · 上(北) ${cl.north} · 下(南) ${cl.south}`;
    }
  }

  function renderPlacedUI() {
    document.getElementById("placed-count").textContent = String(state.placed.length);
    const list = document.getElementById("placed-list");
    list.innerHTML = "";
    if (!state.placed.length) {
      list.innerHTML = `<p style="font-size:12px;color:var(--muted);margin:4px 0;">暫時未放任何傢俬或電器。可去「傢俬電器庫」點選加入，或者按「✨ 載入示範擺位」。</p>`;
    } else {
      for (const rec of state.placed) {
        const cat = findCatalogItem(rec.catalogId);
        const row = document.createElement("div");
        row.className = "placed-row" + (rec.uid === state.selectedId ? " selected" : "") + ((rec.wallCollision || rec.itemCollision) ? " colliding" : "");
        row.innerHTML = `
          <div style="min-width:0;flex:1;">
            <div class="placed-name">${escapeHtml(rec.label || (cat && cat.name) || rec.catalogId)}${rec.locked ? " 🔒" : ""}</div>
            <div class="placed-meta">X ${Math.round(rec.x * 1000)} · Y ${Math.round(rec.z * 1000)} · Z ${Math.round(rec.elevationMm || 0)} mm</div>
          </div>
          ${rec.locked ? "" : `<button type="button" class="btn sm danger placed-del-btn" title="刪除" aria-label="刪除 ${escapeHtml(rec.label || (cat && cat.name) || rec.catalogId)}">🗑️</button>`}
        `;
        const delBtn = row.querySelector(".placed-del-btn");
        if (delBtn) {
          delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const label = rec.label || (cat && cat.name) || rec.catalogId;
            removePlacedItem(rec.uid);
            showToast("🗑️ 已刪除：" + label);
          });
        }
        row.addEventListener("click", () => selectItem(rec.uid === state.selectedId ? null : rec.uid, false));
        list.appendChild(row);
      }
    }

    const panel = document.getElementById("selected-panel");
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) {
      panel.hidden = true;
      return;
    }
    const cat = findCatalogItem(rec.catalogId);
    panel.hidden = false;
    document.getElementById("sel-header").textContent = cat ? cat.name : rec.label;
    document.getElementById("sel-dims-badge").textContent = cat ? `${cat.dimensionsMm.w}×${cat.dimensionsMm.d}×${cat.dimensionsMm.h} mm` : "";
    document.getElementById("sel-label").value = rec.label || "";
    document.getElementById("sel-lock").checked = !!rec.locked;
    syncSelectedInputsOnly();
  }

  function renderDoorUI() {
    const grid = document.getElementById("door-grid");
    grid.innerHTML = "";
    for (const d of doorStates) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "door-btn";
      btn.setAttribute("aria-pressed", "false");
      btn.innerHTML = `
        <span style="display:flex;align-items:center;gap:8px;">
          <span class="door-num ${d.mechanism === "SLIDE" ? "slide" : ""}">${d.index + 1}</span>
          <span>${escapeHtml(d.name)}</span>
        </span>
        <span class="door-state-txt" style="font-size:11px;color:var(--muted);">關上</span>
      `;
      d.uiBtn = btn;
      d.uiTxt = btn.querySelector(".door-state-txt");
      btn.addEventListener("click", () => {
        setDoorOpen(d, d.target === 0);
      });
      grid.appendChild(btn);
    }
  }

  function setDoorOpen(door, open) {
    door.target = open ? 1 : 0;
    if (door.uiBtn) door.uiBtn.setAttribute("aria-pressed", String(open));
    if (door.uiTxt) door.uiTxt.textContent = open ? "打開" : "關上";
  }

  function toggleMeasureMode(forceVal) {
    state.measureMode = forceVal !== undefined ? forceVal : !state.measureMode;
    document.getElementById("btn-measure").classList.toggle("active", state.measureMode);
    webglCanvas.classList.toggle("measuring", state.measureMode);
    refreshMobile();
    if (!state.measureMode) {
      state.measurePoints = [];
      updateMeasureVisuals();
    } else {
      showToast("量尺模式：喺地面點選兩點量度精確距離 (mm)");
    }
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  // Bind UI Events
  for (const btn of document.querySelectorAll(".mode-bar button")) {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  }
  for (const btn of document.querySelectorAll(".tabs button")) {
    btn.addEventListener("click", () => activateTab(btn.dataset.tab));
  }
  for (const btn of document.querySelectorAll("#snap-bar button")) {
    btn.addEventListener("click", () => {
      state.snapMm = Number(btn.dataset.snap);
      for (const b of document.querySelectorAll("#snap-bar button")) b.classList.toggle("active", b === btn);
    });
  }
  for (const btn of document.querySelectorAll("#teleport-bar button")) {
    btn.addEventListener("click", () => teleportToRoom(btn.dataset.room));
  }

  document.getElementById("btn-measure").addEventListener("click", () => toggleMeasureMode());
  document.getElementById("btn-mood").addEventListener("click", (e) => {
    state.mood = state.mood === "day" ? "evening" : "day";
    e.currentTarget.textContent = state.mood === "day" ? "☀️ 日間" : "🌙 夜晚";
    updateLighting();
  });
  document.getElementById("btn-reset").addEventListener("click", resetCamera);
  document.getElementById("btn-zoom-in").addEventListener("click", () => {
    if (state.mode === "plan") camState.orthoZoom = Math.min(5.5, camState.orthoZoom * 1.2);
    else camState.distance = Math.max(2.2, camState.distance / 1.2);
    updateCameraTransform();
  });
  document.getElementById("btn-zoom-out").addEventListener("click", () => {
    const hasTowers = state.showTower1 || state.showTower2 || state.mode === "tower" || (state.showSurroundings && state.useRealSun);
    const minOrtho = hasTowers ? 0.06 : 0.45;
    const maxDist = hasTowers ? 820 : 28;
    if (state.mode === "plan") camState.orthoZoom = Math.max(minOrtho, camState.orthoZoom / 1.2);
    else camState.distance = Math.min(maxDist, camState.distance * 1.2);
    updateCameraTransform();
  });

  // Quick HUD selection buttons
  document.getElementById("hud-rot-ccw").addEventListener("click", () => rotateSelected(-90));
  document.getElementById("hud-rot-cw").addEventListener("click", () => rotateSelected(90));
  document.getElementById("hud-inspect").addEventListener("click", () => activateTab("inspector"));
  document.getElementById("hud-dup").addEventListener("click", duplicateSelected);
  document.getElementById("hud-del").addEventListener("click", () => state.selectedId && removePlacedItem(state.selectedId));
  document.getElementById("hud-deselect").addEventListener("click", () => { selectItem(null, false); showToast("已取消選取"); });
  document.getElementById("btn-sel-deselect").addEventListener("click", () => { selectItem(null, false); showToast("已取消選取"); });

  // Library search & categories
  document.getElementById("lib-search").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderCatalogUI();
  });
  for (const btn of document.querySelectorAll("#cat-chips button")) {
    btn.addEventListener("click", () => {
      state.activeCategory = btn.dataset.cat;
      for (const b of document.querySelectorAll("#cat-chips button")) b.classList.toggle("active", b === btn);
      renderCatalogUI();
    });
  }

  // Demo Staging
  document.getElementById("btn-demo-staging").addEventListener("click", () => {
    clearAllPlaced();
    for (const s of CATALOG_SRC.demoStaging) addPlacedItem(s.catalogId, s);
    renderPlacedUI();
    showToast("已載入示範擺位！試下撳「🚶 第一身 Walk Inside」入去感受空間！");
  });

  // Custom object creator
  const customBox = document.getElementById("custom-creator");
  document.getElementById("btn-toggle-custom").addEventListener("click", () => { customBox.hidden = !customBox.hidden; });
  document.getElementById("btn-cancel-custom").addEventListener("click", () => { customBox.hidden = true; });
  document.getElementById("btn-create-custom").addEventListener("click", () => {
    const name = document.getElementById("cust-name").value.trim() || "自訂物件 Custom";
    const kind = document.getElementById("cust-kind").value;
    const color = document.getElementById("cust-color").value;
    const w = Math.max(50, Number(document.getElementById("cust-w").value) || 600);
    const d = Math.max(20, Number(document.getElementById("cust-d").value) || 400);
    const h = Math.max(20, Number(document.getElementById("cust-h").value) || 700);
    const elev = Math.max(0, Number(document.getElementById("cust-z").value) || 0);
    const clear = Math.max(0, Number(document.getElementById("cust-clear").value) || 0);
    const newItem = {
      id: "custom-" + Date.now(),
      name,
      brand: "Custom",
      model: `${w}×${d}×${h}`,
      category: kind === "electronics" ? "electronics" : "living",
      kind,
      dimensionsMm: { w, d, h },
      defaultElevationMm: elev,
      clearanceFrontMm: clear,
      defaultRoom: "living",
      color
    };
    state.customCatalog.push(newItem);
    const rec = addPlacedItem(newItem.id, { label: name });
    renderCatalogUI();
    if (rec) selectItem(rec.uid, false);
    customBox.hidden = true;
    showToast("已建立並放入：" + name);
  });

  // Inspector bindings
  document.getElementById("sel-label").addEventListener("input", (e) => {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) return;
    rec.label = e.target.value;
    document.getElementById("hud-selected-name").textContent = rec.label;
    saveToLocalStorage();
  });
  for (const [id, key, scale] of [["sel-x", "x", 1000], ["sel-y", "z", 1000], ["sel-z", "elevationMm", 1]]) {
    document.getElementById(id).addEventListener("change", (e) => {
      const rec = state.placed.find(r => r.uid === state.selectedId);
      if (!rec) return;
      const val = Number(e.target.value) / scale;
      if (key === "elevationMm") {
        const cat = findCatalogItem(rec.catalogId);
        const maxZ = cat ? Math.max(0, Math.round(WALL_FULL_H * 1000 - cat.dimensionsMm.h)) : 2800;
        rec.elevationMm = THREE.MathUtils.clamp(Math.round(val), 0, maxZ);
      } else {
        const cat = findCatalogItem(rec.catalogId);
        const wantX = key === "x" ? val : rec.x;
        const wantZ = key === "z" ? val : rec.z;
        if (cat) {
          const res = resolveWallConstrainedMove(cat, rec.x, rec.z, wantX, wantZ, rec.yawDeg, rec.elevationMm);
          rec.x = res.x;
          rec.z = res.z;
          if (res.blocked) showToast("⚠ 已停喺牆邊，物件唔可以穿過牆身");
        } else {
          rec[key] = val;
        }
      }
      syncPlacedMeshTransform(rec);
      evaluateCollisions();
      updateSelectionRing();
      renderPlacedUI();
      saveToLocalStorage();
    });
  }
  document.getElementById("sel-rot").addEventListener("input", (e) => {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) return;
    if (!applyRotationConstrained(rec, Number(e.target.value))) {
      e.target.value = rec.yawDeg || 0;
      return;
    }
    syncPlacedMeshTransform(rec);
    evaluateCollisions();
    updateSelectionRing();
    syncSelectedInputsOnly();
    saveToLocalStorage();
  });
  document.getElementById("sel-move-room").addEventListener("change", (e) => {
    const roomId = e.target.value;
    e.target.value = "";
    if (!roomId) return;
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec || rec.locked) return;
    const rm = ROOM_INFOS.find(r => r.id === roomId);
    const cat = findCatalogItem(rec.catalogId);
    if (!rm || !cat) return;
    let tx = rm.x, tz = rm.z, yaw = rec.yawDeg || 0;
    let ok = !collidesAnyWall(cat, tx, tz, yaw, rec.elevationMm);
    if (!ok) {
      const p1 = pushOutOfWalls(cat, tx, tz, yaw, rec.elevationMm, 1.8, [rm.x, rm.z]);
      if (p1.ok) { tx = p1.x; tz = p1.z; ok = true; }
      else {
        const p2 = pushOutOfWalls(cat, tx, tz, (yaw + 90) % 180, rec.elevationMm, 1.8, [rm.x, rm.z]);
        if (p2.ok) { tx = p2.x; tz = p2.z; yaw = (yaw + 90) % 180; ok = true; }
      }
    }
    if (!ok) {
      showToast("⚠ 呢個房間放唔落呢件物件");
      return;
    }
    rec.x = tx; rec.z = tz; rec.yawDeg = yaw;
    syncPlacedMeshTransform(rec);
    evaluateCollisions();
    updateSelectionRing();
    renderPlacedUI();
    saveToLocalStorage();
    showToast("已移至：" + rm.label);
  });
  document.getElementById("btn-rot-m90").addEventListener("click", () => rotateSelected(-90));
  document.getElementById("btn-rot-p15").addEventListener("click", () => rotateSelected(15));
  document.getElementById("btn-rot-p90").addEventListener("click", () => rotateSelected(90));

  // Quick Z elevation presets
  for (const btn of document.querySelectorAll("#z-preset-chips button")) {
    btn.addEventListener("click", () => {
      const rec = state.placed.find(r => r.uid === state.selectedId);
      if (!rec || rec.locked) return;
      const cat = findCatalogItem(rec.catalogId);
      const maxZ = cat ? Math.max(0, Math.round(WALL_FULL_H * 1000 - cat.dimensionsMm.h)) : 2800;
      rec.elevationMm = Math.min(maxZ, Number(btn.dataset.z));
      syncPlacedMeshTransform(rec);
      evaluateCollisions();
      updateSelectionRing();
      renderPlacedUI();
      saveToLocalStorage();
    });
  }

  // Modular Free Combination: seamlessly duplicate flush Left / Right / Up / Down
  function cloneAdjacent(sideX, stackY) {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) return;
    const cat = findCatalogItem(rec.catalogId);
    if (!cat) return;
    const rad = THREE.MathUtils.degToRad(rec.yawDeg || 0);
    // Local +X in world XZ is (cos(rad), -sin(rad))
    const stepM = (cat.dimensionsMm.w / 1000) + 0.002;
    const effSide = sideX * (getActiveStack().mirrorX < 0 ? -1 : 1);
    const nx = rec.x + effSide * Math.cos(rad) * stepM;
    const nz = rec.z - effSide * Math.sin(rad) * stepM;
    const newElev = Math.round((rec.elevationMm || 0) + stackY * cat.dimensionsMm.h);
    if (newElev < 0 || newElev + cat.dimensionsMm.h > WALL_FULL_H * 1000 + 20) {
      showToast("⚠ 高度超出地面或天花範圍 (0–3000 mm)");
      return;
    }
    if (collidesAnyWall(cat, nx, nz, rec.yawDeg, newElev)) {
      showToast("⚠ 旁邊已經到牆邊，放唔落多一格");
      return;
    }
    const copy = addPlacedItem(rec.catalogId, {
      label: rec.label,
      x: nx,
      z: nz,
      elevationMm: newElev,
      yawDeg: rec.yawDeg
    });
    if (copy) {
      selectItem(copy.uid, false);
      showToast("已無縫組合新模組：" + copy.label);
    }
  }

  // Snap selected item's back cleanly flush against the nearest wall
  function snapSelectedToNearestWall() {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec || rec.locked) return;
    const cat = findCatalogItem(rec.catalogId);
    if (!cat) return;
    const fp = getItemFootprint(rec);
    if (!fp) return;
    const walls = getSolidWallBoxes();
    let best = null; // { dist, dx, dz, yawDeg }
    for (const wb of walls) {
      const zOverlap = fp.maxZ > wb.minZ + 0.02 && fp.minZ < wb.maxZ - 0.02;
      const xOverlap = fp.maxX > wb.minX + 0.02 && fp.minX < wb.maxX - 0.02;
      if (zOverlap) {
        if (wb.maxX <= fp.minX + 0.02) {
          const dist = fp.minX - wb.maxX;
          if (!best || dist < best.dist) best = { dist, targetX: wb.maxX + cat.dimensionsMm.d / 2000 + 0.004, targetZ: rec.z, yawDeg: 90 };
        }
        if (wb.minX >= fp.maxX - 0.02) {
          const dist = wb.minX - fp.maxX;
          if (!best || dist < best.dist) best = { dist, targetX: wb.minX - cat.dimensionsMm.d / 2000 - 0.004, targetZ: rec.z, yawDeg: -90 };
        }
      }
      if (xOverlap) {
        if (wb.maxZ <= fp.minZ + 0.02) {
          const dist = fp.minZ - wb.maxZ;
          if (!best || dist < best.dist) best = { dist, targetX: rec.x, targetZ: wb.maxZ + cat.dimensionsMm.d / 2000 + 0.004, yawDeg: 0 };
        }
        if (wb.minZ >= fp.maxZ - 0.02) {
          const dist = wb.minZ - fp.maxZ;
          if (!best || dist < best.dist) best = { dist, targetX: rec.x, targetZ: wb.minZ - cat.dimensionsMm.d / 2000 - 0.004, yawDeg: 180 };
        }
      }
    }
    if (!best || best.dist > 4.0) {
      showToast("附近搵唔到可緊貼嘅牆身");
      return;
    }
    let tx = best.targetX, tz = best.targetZ;
    if (collidesAnyWall(cat, tx, tz, best.yawDeg, rec.elevationMm) || segmentCrossesAnyWall(rec.x, rec.z, tx, tz)) {
      const p = pushOutOfWalls(cat, tx, tz, best.yawDeg, rec.elevationMm, 1.2, [rec.x, rec.z]);
      if (!p.ok) { showToast("⚠ 該牆面寬度唔夠貼牆擺放"); return; }
      tx = p.x; tz = p.z;
    }
    rec.x = tx; rec.z = tz; rec.yawDeg = best.yawDeg;
    syncPlacedMeshTransform(rec);
    evaluateCollisions();
    updateSelectionRing();
    renderPlacedUI();
    saveToLocalStorage();
    showToast("已自動背貼最近牆身！");
  }

  document.getElementById("btn-comb-left").addEventListener("click", () => cloneAdjacent(-1, 0));
  document.getElementById("btn-comb-right").addEventListener("click", () => cloneAdjacent(1, 0));
  document.getElementById("btn-comb-up").addEventListener("click", () => cloneAdjacent(0, 1));
  document.getElementById("btn-comb-down").addEventListener("click", () => cloneAdjacent(0, -1));
  document.getElementById("btn-snap-wall").addEventListener("click", snapSelectedToNearestWall);
  document.getElementById("btn-toggle-mount").addEventListener("click", toggleMountModeForSelected);
  document.getElementById("hud-toggle-mount").addEventListener("click", toggleMountModeForSelected);
  document.getElementById("btn-toggle-variant").addEventListener("click", toggleVariantForSelected);
  document.getElementById("hud-toggle-variant").addEventListener("click", toggleVariantForSelected);
  document.getElementById("sel-lock").addEventListener("change", (e) => {
    const rec = state.placed.find(r => r.uid === state.selectedId);
    if (!rec) return;
    rec.locked = e.target.checked;
    refreshMobile();
    renderPlacedUI();
    saveToLocalStorage();
  });
  document.getElementById("btn-sel-dup").addEventListener("click", duplicateSelected);
  document.getElementById("btn-sel-del").addEventListener("click", () => state.selectedId && removePlacedItem(state.selectedId));
  document.getElementById("btn-clear-all").addEventListener("click", () => {
    clearAllPlaced();
    showToast("已清空全部擺設");
  });

  // Export / Import Layout JSON
  document.getElementById("btn-export-layout").addEventListener("click", () => {
    const stExp = getActiveStack();
    const data = {
      unit: `Delight Terrace T${stExp.tower} ${state.activeFloor}/F ${stExp.unit} (${stExp.layoutType})`,
      unitMeta: { tower: stExp.tower, floor: state.activeFloor, unit: stExp.unit, mirrorX: stExp.mirrorX },
      exportedAt: new Date().toISOString(),
      specSha256: UNIT.specSha256,
      customCatalog: state.customCatalog,
      placed: state.placed.map(r => ({
        catalogId: r.catalogId,
        label: r.label,
        x: Number(r.x.toFixed(4)),
        z: Number(r.z.toFixed(4)),
        elevationMm: r.elevationMm || 0,
        yawDeg: r.yawDeg || 0,
        locked: !!r.locked
      }))
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Delight_Terrace_T${getActiveStack().tower}_${state.activeFloor}${getActiveStack().unit}_Layout.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("已匯出佈局 JSON");
  });
  document.getElementById("btn-import-layout").addEventListener("click", () => {
    document.getElementById("import-file-input").click();
  });
  document.getElementById("import-file-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      restoreLayout(JSON.parse(await file.text()));
      saveToLocalStorage();
      renderCatalogUI();
      renderPlacedUI();
      showToast("已匯入佈局 (" + state.placed.length + " 件物件)");
    } catch (err) {
      showToast("匯入失敗：JSON 格式無效");
    }
    e.target.value = "";
  });

  // View & Door Layer Checkboxes
  document.getElementById("chk-envelope").addEventListener("change", (e) => {
    state.showEnvelope = e.target.checked;
    applyModeVisuals();
    evaluateCollisions();
    updateSelectionRing();
  });
  document.getElementById("chk-interior-details").addEventListener("change", (e) => {
    state.showInteriorDetails = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("chk-kitchen-fixtures").addEventListener("change", (e) => {
    state.showKitchenFixtures = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("chk-bath-fixtures").addEventListener("change", (e) => {
    state.showBathFixtures = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("chk-ceiling").addEventListener("change", (e) => {
    state.showCeiling = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("chk-doors").addEventListener("change", (e) => {
    state.showDoors = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("chk-clearances").addEventListener("change", (e) => {
    state.showClearances = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("chk-labels").addEventListener("change", (e) => { state.showLabels = e.target.checked; });
  document.getElementById("chk-grid").addEventListener("change", (e) => {
    state.showGrid = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("sun-angle").addEventListener("input", (e) => {
    state.sunAngleDeg = Number(e.target.value);
    document.getElementById("sun-val").textContent = state.sunAngleDeg + "°";
    updateLighting();
  });
  document.getElementById("chk-tower1").addEventListener("change", (e) => {
    state.showTower1 = e.target.checked;
    ensureSkylineLoaded().then(() => applyModeVisuals());
  });
  document.getElementById("chk-tower2").addEventListener("change", (e) => {
    state.showTower2 = e.target.checked;
    ensureSkylineLoaded().then(() => applyModeVisuals());
  });
  document.getElementById("chk-surroundings").addEventListener("change", (e) => {
    state.showSurroundings = e.target.checked;
    ensureSkylineLoaded().then(() => applyModeVisuals());
  });
  document.getElementById("chk-tower-above").addEventListener("change", (e) => {
    state.showTowerAbove = e.target.checked;
    applyModeVisuals();
  });
  document.getElementById("chk-real-sun").addEventListener("change", (e) => {
    state.useRealSun = e.target.checked;
    if (state.useRealSun) {
      updateRenderQuality();
      applyModeVisuals();
      ensureSkylineLoaded().then(() => applyModeVisuals());
      return;
    }
    if (!state.useRealSun) {
      state.sunPlaying = false;
      const playBtn = document.getElementById("btn-sun-play");
      if (playBtn) playBtn.textContent = "▶ 播放";
    }
    updateRenderQuality();
    applyModeVisuals();
  });
  function onPolarSurroundingsToggle(checked) {
    state.polarIncludeSurroundings = !!checked;
    syncTowerCheckboxes();
    updateLighting();
  }
  document.getElementById("chk-polar-surroundings").addEventListener("change", (e) => onPolarSurroundingsToggle(e.target.checked));
  document.getElementById("chk-polar-ext-inline").addEventListener("change", (e) => onPolarSurroundingsToggle(e.target.checked));
  document.getElementById("chk-shadow-proxy").addEventListener("change", (e) => {
    state.showShadowProxy = e.target.checked;
    applyModeVisuals();
  });
  for (const btn of document.querySelectorAll("#sun-toolbar [data-cam-preset]")) {
    btn.addEventListener("click", () => applyTowerCameraPreset(btn.dataset.camPreset));
  }
  for (const btn of document.querySelectorAll("#sun-toolbar [data-doy]")) {
    btn.addEventListener("click", () => {
      state.sunDoy = Number(btn.dataset.doy);
      const doyEl = document.getElementById("sun-doy");
      if (doyEl) doyEl.value = state.sunDoy;
      updateLighting();
    });
  }
  document.getElementById("sun-doy").addEventListener("input", (e) => {
    state.sunDoy = Number(e.target.value);
    updateLighting();
  });
  document.getElementById("sun-min").addEventListener("input", (e) => {
    state.sunMinutes = Number(e.target.value);
    state.sunPlaying = false;
    document.getElementById("btn-sun-play").textContent = "▶ 播放";
    updateLighting();
  });
  document.getElementById("btn-sun-play").addEventListener("click", () => {
    state.sunPlaying = !state.sunPlaying;
    if (state.sunPlaying && !state.useRealSun) {
      state.useRealSun = true;
      updateRenderQuality();
      applyModeVisuals();
    }
    document.getElementById("btn-sun-play").textContent = state.sunPlaying ? "⏸ 暫停" : "▶ 播放";
  });
  document.getElementById("polar-obs-point").addEventListener("change", (e) => {
    state.polarObsKey = e.target.value;
    updateActiveObsMarker();
    updateLighting();
  });
  document.getElementById("btn-polar-collapse").addEventListener("click", () => {
    const body = document.getElementById("polar-body");
    const collapsed = body.classList.toggle("collapsed");
    document.getElementById("btn-polar-collapse").textContent = collapsed ? "展開" : "收合";
  });
  document.getElementById("btn-open-all").addEventListener("click", () => doorStates.forEach(d => setDoorOpen(d, true)));
  document.getElementById("btn-close-all").addEventListener("click", () => doorStates.forEach(d => setDoorOpen(d, false)));

  // Resize observer
  function onResize() {
    const w = viewport.clientWidth || 1;
    const h = viewport.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setSize(w, h, false);
    hudCanvas.width = Math.round(w * dpr);
    hudCanvas.height = Math.round(h * dpr);
    hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    updateCameraTransform();
  }
  new ResizeObserver(onResize).observe(viewport);

  // Main Animation Loop
  let lastT = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    // Smooth door animation
    for (const d of doorStates) {
      if (Math.abs(d.target - d.amount) > 0.002) {
        d.amount += (d.target - d.amount) * (1 - Math.exp(-dt * 9));
      } else {
        d.amount = d.target;
      }
      const rotDelta = (d.opened.yaw - d.closed.yaw + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
      d.pivot.rotation.y = d.closed.yaw + rotDelta * d.amount;
      d.pivot.position.set(
        d.closedPos[0] + (d.openedPos[0] - d.closedPos[0]) * d.amount,
        d.closedPos[1] + (d.openedPos[1] - d.closedPos[1]) * d.amount,
        d.closedPos[2] + (d.openedPos[2] - d.closedPos[2]) * d.amount
      );
    }

    // Smooth WASD walking in Walk Inside mode
    if (state.mode === "walk" && (keysHeld.size || touchWalk.forward || touchWalk.strafe)) {
      const speed = (keysHeld.has("shift") ? 3.2 : 1.7) * dt;
      let fwd = touchWalk.forward, strafe = touchWalk.strafe;
      if (keysHeld.has("w") || keysHeld.has("arrowup")) fwd += 1;
      if (keysHeld.has("s") || keysHeld.has("arrowdown")) fwd -= 1;
      if (keysHeld.has("d") || keysHeld.has("arrowright")) strafe += 1;
      if (keysHeld.has("a") || keysHeld.has("arrowleft")) strafe -= 1;
      if (fwd || strafe) {
        const len = Math.max(1, Math.hypot(fwd, strafe));
        fwd /= len; strafe /= len;
        const sinY = Math.sin(camState.walkYaw), cosY = Math.cos(camState.walkYaw);
        camState.walkPos.x = THREE.MathUtils.clamp(camState.walkPos.x + (sinY * fwd - cosY * strafe) * speed, -2.2, 7.6);
        camState.walkPos.z = THREE.MathUtils.clamp(camState.walkPos.z + (cosY * fwd + sinY * strafe) * speed, -0.6, 8.2);
        updateCameraTransform();
      }
    }

    if (state.sunPlaying && state.useRealSun) {
      state.sunMinutes += dt * 55;
      if (state.sunMinutes > 1170) state.sunMinutes = 330 + (state.sunMinutes - 1170);
      const sunMinEl = document.getElementById("sun-min");
      if (sunMinEl) sunMinEl.value = Math.round(state.sunMinutes);
      updateLighting();
    }

    if (!document.hidden) {
      renderer.render(scene, activeCamera);
      drawHUD();
    }
  }

    // The existing scene and desktop controls share the same cameras and layout state.
  const mobileMedia = matchMedia("(max-width: 900px), (max-width: 1024px) and (pointer: coarse)");
  const mobileApp = document.querySelector(".app");
  const mobileSidebar = document.getElementById("studio-sheet");
  const mobileEdit = document.getElementById("mobile-edit");
  const mobileWalk = document.getElementById("mobile-walk");
  const mobileHelp = document.getElementById("mobile-help");
  const mobileModeNames = {plan: "平面 Plan", cutaway: "剖面 Cutaway", full: "全高 Full", walk: "室內 Walk", tower: "全棟 Towers"};
  const mobilePointers = new Map();
  const mobilePoseFields = ["x", "z", "yawDeg", "elevationMm"];
  let mobileSelection = null;
  let moveStart = null;
  let undoMove = null;
  let touchGesture = null;
  let sheetTrigger = null;
  let padPointer = null;
  const touchWalk = { forward: 0, strafe: 0 };

  const byId = id => document.getElementById(id);
  const currentItem = () => state.placed.find(rec => rec.uid === state.selectedId);
  const getPose = rec => Object.fromEntries(mobilePoseFields.map(key => [key, rec[key]]));
  const poseChanged = (rec, pose) => mobilePoseFields.some(key => rec[key] !== pose[key]);

  function showMobilePanel(name, trigger) {
    if (!mobileMedia.matches) return;
    if (name && name === mobileApp.dataset.mobilePanel && trigger === sheetTrigger) name = null;
    if (!name) {
      if (mobileSidebar.contains(document.activeElement)) sheetTrigger?.focus({preventScroll: true});
      delete mobileApp.dataset.mobilePanel;
      mobileSidebar.setAttribute("aria-hidden", "true");
      sheetTrigger = null;
    } else {
      sheetTrigger = trigger || null;
      mobileApp.dataset.mobilePanel = name;
      mobileSidebar.removeAttribute("aria-hidden");
      byId("mobile-sheet-title").textContent = {
        furniture: "傢俬 Furniture", view: "視角 View", tools: "工具 Tools", rooms: "前往房間 Jump to room"
      }[name];
      if (name === "tools") activateTab("view");
      if (name === "furniture" && document.querySelector('.tabs [aria-selected="true"]')?.dataset.tab === "view") {
        activateTab("library");
      }
      byId("mobile-view-options").hidden = name !== "view";
      byId("mobile-room-options").hidden = name !== "rooms";
      byId("mobile-tools-options").hidden = name !== "tools";
      if (name === "tools") mobileSidebar.querySelector(".tab-body").scrollTop = 0;
      byId("mobile-sheet-close").focus({preventScroll: true});
    }
    document.querySelectorAll(".mobile-bar [data-panel]").forEach(button => {
      button.setAttribute("aria-expanded", String(button.dataset.panel === name));
    });
    byId("mobile-jump").setAttribute("aria-expanded", String(name === "rooms"));
  }

  function refreshMobile() {
    document.querySelectorAll("[data-mobile-mode]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.mobileMode === state.mode));
    });
    const mSt = getActiveStack();
    byId("mobile-view-name").textContent = `T${mSt.tower}·${state.activeFloor}${mSt.unit} ${mobileModeNames[state.mode] || ""}`;
    mobileWalk.hidden = state.mode !== "walk";
    if (state.mode !== "walk") resetWalkPad();
    const rec = currentItem();
    if (rec?.uid !== mobileSelection) {
      mobileSelection = rec?.uid;
      moveStart = null;
    }
    mobileEdit.hidden = !rec || state.mode === "walk";
    const recCat = rec ? findCatalogItem(rec.catalogId) : null;
    const vt = recCat?.variantToggle || null;
    byId("mobile-item-name").textContent = (rec?.label ?? "") + (vt?.badge ? (" · " + vt.badge) : "");
    const varBtn = byId("mobile-variant");
    if (varBtn) {
      varBtn.hidden = !vt;
      varBtn.disabled = !!rec?.locked;
      if (vt) varBtn.textContent = vt.mobileLabel || vt.btnLabel;
    }
    byId("mobile-move").disabled = !!rec?.locked;
    byId("mobile-rotate").disabled = !!rec?.locked;
    const delBtn = byId("mobile-delete");
    if (delBtn) delBtn.disabled = !rec || !!rec.locked;
    byId("mobile-undo").disabled = !rec || rec.locked ||
      (!(moveStart && poseChanged(rec, moveStart)) && undoMove?.uid !== rec.uid);
    byId("mobile-move").setAttribute("aria-pressed", String(!!moveStart));
    byId("mobile-done").textContent = moveStart ? "完成 Done" : "關閉 Close";
    byId("mobile-ruler").setAttribute("aria-pressed", String(state.measureMode));
    mobileHelp.textContent = state.measureMode
      ? "點兩個位置量度 · Tap two points"
      : moveStart ? "點選目的地或拖移 · Tap or drag to move"
      : state.mode === "walk" ? "左邊行路 · 拖曳環顧"
      : state.mode === "plan" ? "拖曳平移 · 雙指縮放"
      : "拖曳旋轉 · 雙指縮放";
  }

  function saveMobilePose(rec) {
    syncPlacedMeshTransform(rec);
    evaluateCollisions();
    updateSelectionRing();
    syncSelectedInputsOnly();
    saveToLocalStorage();
    refreshMobile();
  }

  function finishMobileMove() {
    const rec = currentItem();
    if (rec && moveStart && poseChanged(rec, moveStart)) {
      undoMove = {uid: rec.uid, pose: moveStart};
      saveMobilePose(rec);
    }
    moveStart = null;
    refreshMobile();
  }

  function beginMobileMove() {
    const rec = currentItem();
    if (!rec || rec.locked) return;
    if (moveStart) { finishMobileMove(); return; }
    if (state.measureMode) toggleMeasureMode(false);
    moveStart = getPose(rec);
    refreshMobile();
  }

  function placeMobileItem(rec, point, offset) {
    const cat = findCatalogItem(rec.catalogId);
    if (!cat) return;
    const x = THREE.MathUtils.clamp(snapVal(point.x + offset.x, false), FLAT_BOUNDS.minX, FLAT_BOUNDS.maxX);
    const z = THREE.MathUtils.clamp(snapVal(point.z + offset.z, false), FLAT_BOUNDS.minZ, FLAT_BOUNDS.maxZ);
    const result = resolveWallConstrainedMove(cat, rec.x, rec.z, x, z, rec.yawDeg, rec.elevationMm);
    rec.x = result.x;
    rec.z = result.z;
    syncPlacedMeshTransform(rec);
    evaluateCollisions();
    updateSelectionRing();
    syncSelectedInputsOnly();
    refreshMobile();
  }

  function planFrustumHeight(aspect) {
    return (mobileMedia.matches ? Math.max(9.8, 10.15 / Math.max(0.15, aspect)) : 9.8) / camState.orthoZoom;
  }

  function mobileZoom(factor, focus) {
    activeCamera.updateMatrixWorld();
    const before = raycastFloor(focus);
    const hasTowers = state.showTower1 || state.showTower2 || state.mode === "tower" || (state.showSurroundings && state.useRealSun);
    const minOrtho = hasTowers ? 0.06 : 0.45;
    const maxDist = hasTowers ? 820 : 28;
    if (state.mode === "plan") {
      camState.orthoZoom = THREE.MathUtils.clamp(camState.orthoZoom * factor, minOrtho, 7);
    } else {
      camState.distance = THREE.MathUtils.clamp(camState.distance / factor, 2.2, maxDist);
    }
    updateCameraTransform();
    activeCamera.updateMatrixWorld();
    const after = raycastFloor(focus);
    if (before && after && before.distanceTo(after) < 12) {
      if (state.mode === "plan") {
        camState.orthoPanX += before.x - after.x;
        camState.orthoPanZ += before.z - after.z;
      } else {
        camState.target.x += before.x - after.x;
        camState.target.z += before.z - after.z;
      }
      updateCameraTransform();
    }
  }

  function panMobileView(dx, dy) {
    if (state.mode === "plan") {
      const w = viewport.clientWidth || 1, h = viewport.clientHeight || 1;
      const metresPerPixel = planFrustumHeight(w / h) / h;
      camState.orthoPanX -= dx * metresPerPixel;
      camState.orthoPanZ -= dy * metresPerPixel;
    } else {
      const right = new THREE.Vector3().setFromMatrixColumn(activeCamera.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(activeCamera.matrixWorld, 1);
      const speed = camState.distance * 0.0014;
      camState.target.x += (-right.x * dx + up.x * dy) * speed;
      camState.target.z += (-right.z * dx + up.z * dy) * speed;
    }
    updateCameraTransform();
  }

  function mobilePointer(event) {
    return mobileMedia.matches || event.pointerType === "touch" || event.pointerType === "pen";
  }

  function markMeasureOnTap(event) {
    activeCamera.updateMatrixWorld();
    const point = raycastFloor(event);
    if (!point) return;
    if (state.measurePoints.length === 2) state.measurePoints = [];
    state.measurePoints.push(point);
    updateMeasureVisuals();
    if (state.measurePoints.length === 2) {
      const mm = Math.round(state.measurePoints[0].distanceTo(point) * 1000);
      byId("mobile-measure-result").textContent = mm + " mm";
      showToast("圖上量度 " + mm + " mm");
    }
  }

  function fingerPair() {
    const [a, b] = mobilePointers.values();
    return {
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      clientX: (a.clientX + b.clientX) / 2,
      clientY: (a.clientY + b.clientY) / 2
    };
  }

  webglCanvas.addEventListener("pointerdown", event => {
    if (!mobilePointer(event) || event.button !== 0 || mobilePointers.size >= 2) return;
    webglCanvas.setPointerCapture(event.pointerId);
    mobilePointers.set(event.pointerId, event);
    if (mobilePointers.size === 2) {
      // A second finger changes the entire gesture into camera navigation.
      const rec = currentItem();
      if (rec && touchGesture?.pose && poseChanged(rec, touchGesture.pose)) {
        Object.assign(rec, touchGesture.pose);
        saveMobilePose(rec);
      }
      touchGesture = { type: "pinch", pair: fingerPair() };
      return;
    }
    activeCamera.updateMatrixWorld();
    scene.updateMatrixWorld(true);
    const rec = currentItem();
    const hit = state.measureMode || state.mode === "walk" ? null : raycastPlacedObject(event);
    const point = hit === rec?.uid && moveStart ? raycastInteriorFloor(event, rec.elevationMm / 1000) : null;
    touchGesture = {
      type: "single", hit, start: event, moved: false,
      pose: rec && moveStart ? getPose(rec) : null,
      offset: point ? {x:rec.x-point.x,z:rec.z-point.z} : null
    };
  });

  webglCanvas.addEventListener("pointermove", event => {
    const last = mobilePointers.get(event.pointerId);
    if (!last || !touchGesture) return;
    mobilePointers.set(event.pointerId, event);
    if (touchGesture.type === "pinch" && mobilePointers.size === 2) {
      const pair = fingerPair(), previous = touchGesture.pair;
      touchGesture.pair = pair;
      if (state.mode !== "walk" && previous.distance > 4 && pair.distance > 4) {
        panMobileView(pair.clientX - previous.clientX, pair.clientY - previous.clientY);
        mobileZoom(pair.distance / previous.distance, pair);
      }
      return;
    }
    if (touchGesture.type !== "single") return;
    const dx = event.clientX - last.clientX, dy = event.clientY - last.clientY;
    if (!touchGesture.moved && Math.hypot(event.clientX - touchGesture.start.clientX,
      event.clientY - touchGesture.start.clientY) < 7) return;
    touchGesture.moved = true;
    const rec = currentItem();
    if (touchGesture.offset && rec && !rec.locked && moveStart) {
      activeCamera.updateMatrixWorld();
      const point = raycastInteriorFloor(event, rec.elevationMm / 1000);
      if (point) placeMobileItem(rec, point, touchGesture.offset);
    } else if (state.mode === "walk") {
      camState.walkYaw -= dx * 0.0045;
      camState.walkPitch = THREE.MathUtils.clamp(camState.walkPitch - dy * 0.004, -1.1, 1.1);
      updateCameraTransform();
    } else if (state.mode === "plan") {
      panMobileView(dx, dy);
    } else {
      const minPitch = (state.showTower1 || state.showTower2 || state.mode === "tower") ? -0.35 : 0.08;
      camState.yaw -= dx * 0.0075;
      camState.pitch = THREE.MathUtils.clamp(camState.pitch + dy * 0.0065, minPitch, Math.PI / 2 - 0.04);
      updateCameraTransform();
    }
  });

  function finishMobilePointer(event) {
    if (!mobilePointers.delete(event.pointerId) || !touchGesture) return;
    if (touchGesture.type === "single") {
      const rec = currentItem();
      if (event.type !== "pointerup" && touchGesture.pose && rec) {
        Object.assign(rec, touchGesture.pose);
        saveMobilePose(rec);
      } else if (event.type === "pointerup" && !touchGesture.moved) {
        if (state.measureMode) markMeasureOnTap(event);
        else if (rec && moveStart && !rec.locked && touchGesture.hit !== rec.uid) {
          activeCamera.updateMatrixWorld();
          const point = raycastInteriorFloor(event, rec.elevationMm / 1000);
          if (point) placeMobileItem(rec, point, {x:0,z:0});
        } else if (state.mode !== "walk" && !moveStart) selectItem(touchGesture.hit, false);
      }
    }
    if (!mobilePointers.size) touchGesture = null;
    else if (touchGesture.type === "pinch") touchGesture.type = "wait-release";
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    webglCanvas.addEventListener(type, finishMobilePointer);
  }

  const walkPad = byId("mobile-pad");
  function updateWalkPad(event) {
    const rect = walkPad.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    const radius = Math.hypot(x, y);
    const scale = 1 / Math.max(34, radius);
    touchWalk.strafe = radius < 4 ? 0 : x * scale;
    touchWalk.forward = radius < 4 ? 0 : -y * scale;
    byId("mobile-pad-knob").style.transform = `translate(${touchWalk.strafe * 30}px,${-touchWalk.forward * 30}px)`;
  }
  function resetWalkPad() {
    padPointer = null;
    touchWalk.forward = touchWalk.strafe = 0;
    byId("mobile-pad-knob").style.transform = "";
  }
  walkPad.addEventListener("pointerdown", event => {
    if (padPointer !== null) return;
    padPointer = event.pointerId;
    walkPad.setPointerCapture(padPointer);
    updateWalkPad(event);
  });
  walkPad.addEventListener("pointermove", event => {
    if (event.pointerId === padPointer) updateWalkPad(event);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    walkPad.addEventListener(type, event => {
      if (event.pointerId === padPointer) resetWalkPad();
    });
  }
  window.addEventListener("blur", resetWalkPad);

  document.querySelectorAll(".mobile-bar [data-panel]").forEach(button => {
    button.addEventListener("click", () => showMobilePanel(button.dataset.panel, button));
  });
  document.querySelectorAll("[data-mobile-mode]").forEach(button => {
    button.addEventListener("click", () => { setMode(button.dataset.mobileMode); showMobilePanel(null); });
  });
  document.querySelectorAll("#mobile-room-options [data-mobile-room]").forEach(button => {
    button.addEventListener("click", () => { teleportToRoom(button.dataset.mobileRoom); showMobilePanel(null); });
  });
  byId("mobile-sheet-close").addEventListener("click", () => showMobilePanel(null));
  byId("mobile-jump").addEventListener("click", event => showMobilePanel("rooms", event.currentTarget));
  byId("mobile-reset").addEventListener("click", () => { resetCamera(); showMobilePanel(null); });
  byId("mobile-mood").addEventListener("click", event => {
    byId("btn-mood").click();
    event.currentTarget.querySelector("small").textContent = state.mood === "day" ? "Day" : "Night";
  });
  byId("mobile-ruler").addEventListener("click", () => {
    finishMobileMove();
    toggleMeasureMode();
    byId("mobile-measure-result").textContent = "";
    showMobilePanel(null);
  });
  byId("mobile-snap").addEventListener("change", event => {
    const button = document.querySelector(`#snap-bar button[data-snap="${event.target.value}"]`);
    button?.click();
  });
  byId("mobile-variant")?.addEventListener("click", () => {
    toggleVariantForSelected();
    refreshMobile();
  });
  byId("mobile-move").addEventListener("click", beginMobileMove);
  byId("mobile-done").addEventListener("click", () => {
    if (moveStart) finishMobileMove();
    else selectItem(null, false);
  });
  byId("mobile-rotate").addEventListener("click", () => {
    const rec = currentItem();
    if (!rec || rec.locked) return;
    const pose = getPose(rec);
    rotateSelected(90);
    if (poseChanged(rec, pose) && !moveStart) undoMove = {uid:rec.uid, pose};
    refreshMobile();
  });
  byId("mobile-delete")?.addEventListener("click", () => {
    const rec = currentItem();
    if (!rec || rec.locked) return;
    const label = rec.label || rec.catalogId;
    moveStart = null;
    if (undoMove?.uid === rec.uid) undoMove = null;
    removePlacedItem(rec.uid);
    showToast("🗑️ 已刪除：" + label);
  });
  byId("mobile-undo").addEventListener("click", () => {
    const rec = currentItem();
    if (!rec || rec.locked) return;
    if (moveStart) {
      Object.assign(rec, moveStart);
      moveStart = null;
    } else if (undoMove?.uid === rec.uid) {
      Object.assign(rec, undoMove.pose);
      undoMove = null;
    }
    saveMobilePose(rec);
  });
  mobileMedia.addEventListener("change", () => {
    finishMobileMove();
    delete mobileApp.dataset.mobilePanel;
    if (mobileMedia.matches) mobileSidebar.setAttribute("aria-hidden", "true");
    else mobileSidebar.removeAttribute("aria-hidden");
    updateRenderQuality();
    onResize();
    refreshMobile();
  });
  if (mobileMedia.matches) mobileSidebar.setAttribute("aria-hidden", "true");


  // Init
  if (mobileMedia.matches) {
    document.getElementById("polar-body")?.classList.add("collapsed");
    const cBtn = document.getElementById("btn-polar-collapse");
    if (cBtn) cBtn.textContent = "展開";
  }
  const sunDoyEl = document.getElementById("sun-doy");
  const sunMinEl = document.getElementById("sun-min");
  const obsSelEl = document.getElementById("polar-obs-point");
  if (sunDoyEl) sunDoyEl.value = state.sunDoy;
  if (sunMinEl) sunMinEl.value = state.sunMinutes;
  if (obsSelEl) obsSelEl.value = state.polarObsKey;

  // Populate floor (5/F..32/F) & stack selectors + bind multi-unit events
  const selTowerEl = document.getElementById("sel-tower");
  const selFloorEl = document.getElementById("sel-floor");
  const selUnitEl = document.getElementById("sel-unit");
  if (selFloorEl) {
    selFloorEl.innerHTML = "";
    for (const fl of STACKS_DATA.floors) {
      const opt = document.createElement("option");
      opt.value = String(fl);
      opt.textContent = `${fl}/F`;
      selFloorEl.appendChild(opt);
    }
  }
  syncUnitSelectorUI();
  if (selTowerEl) {
    selTowerEl.addEventListener("change", (e) => {
      setUnit(Number(e.target.value), state.activeFloor, state.activeUnit, { resetSliceCamera: state.mode === "tower" && !state.showTowerAbove });
    });
  }
  if (selFloorEl) {
    selFloorEl.addEventListener("change", (e) => {
      setUnit(state.activeTower, Number(e.target.value), state.activeUnit, { resetSliceCamera: state.mode === "tower" && !state.showTowerAbove });
    });
  }
  if (selUnitEl) {
    selUnitEl.addEventListener("change", (e) => {
      setUnit(state.activeTower, state.activeFloor, e.target.value, { resetSliceCamera: state.mode === "tower" && !state.showTowerAbove });
    });
  }

  // Startup Init
  applyUnitMirrorTransform();
  renderCatalogUI();
  renderDoorUI();
  loadFromLocalStorage();
  updateCameraTransform();
  setMode("cutaway");
  onResize();
  if (mobileMedia.matches) mobileSidebar.setAttribute("aria-hidden", "true");
  requestAnimationFrame(animate);

  window.__studioDebug = {
    getState: () => ({
      activeTower: state.activeTower,
      activeFloor: state.activeFloor,
      activeUnit: state.activeUnit,
      mirrorX: getActiveStack().mirrorX,
      facingBearingDeg: getActiveStack().facingBearingDeg,
      templateStatus: getActiveStack().templateStatus,
      floorY: getFloorY(state.activeFloor),
      skylineLoaded: !!TOWER_MASSING,
      skylineBuilt,
      mode: state.mode,
      placedCount: state.placed.length,
      selectedId: state.selectedId,
      showTower1: state.showTower1,
      showTower2: state.showTower2,
      showTowerAbove: state.showTowerAbove,
      useRealSun: state.useRealSun,
      polarIncludeSurroundings: state.polarIncludeSurroundings,
      showShadowProxy: state.showShadowProxy,
      sunDoy: state.sunDoy,
      sunMinutes: state.sunMinutes,
      polarObsKey: state.polarObsKey
    }),
    setMode,
    setUnit,
    ensureSkylineLoaded,
    applyTowerCameraPreset,
    placeDemoStaging: () => document.getElementById("btn-demo-staging").click(),
    selectItem,
    getStacks: () => STACKS_DATA.stacks,
    getPolarGrid: (obsKey = state.polarObsKey, includeExt = state.polarIncludeSurroundings, stackId = null, floor = null) => {
      const st = stackId ? STACKS_DATA.stacks.find(s => s.id === stackId) : getActiveStack();
      return getPolarGrid(obsKey, includeExt, st, floor ?? state.activeFloor);
    },
    getSummaryHours: (obsKey = state.polarObsKey, doy = state.sunDoy, includeExt = state.polarIncludeSurroundings, stackId = null, floor = null) => {
      const st = stackId ? STACKS_DATA.stacks.find(s => s.id === stackId) : getActiveStack();
      return getSummaryHours(obsKey, doy, includeExt, st, floor ?? state.activeFloor);
    },
    traceUnitRay: (stackId, floor, obsKey, doy, hourHkt, includeExt = true) => {
      const st = STACKS_DATA.stacks.find(s => s.id === stackId) || getActiveStack();
      const s = computeKaiTakSun(doy, hourHkt);
      return { sun: s, hit: traceUnitRay(st, floor, obsKey, s.sunDirThree, { includeSurroundings: includeExt, checkBackwall: true }) };
    },
    checkAllStacksPolar: (floor = 18) => {
      const results = [];
      for (const st of STACKS_DATA.stacks) {
        const t0 = performance.now();
        const g = getPolarGrid("living_balcony", true, st, floor);
        const dt = performance.now() - t0;
        let clearCells = 0, blockedCells = 0;
        for (let i = 0; i < g.cells.length; i++) {
          if (g.cells[i] === 0) clearCells++;
          else if (g.cells[i] > 1) blockedCells++;
        }
        results.push({ id: st.id, ms: Number(dt.toFixed(2)), clearCells, blockedCells });
      }
      return results;
    }
  };
}
