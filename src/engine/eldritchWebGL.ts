import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  MAX_STRINGS,
  MIN_MIDI,
  MAX_MIDI,
  type GatherVisualState,
  type HoveredEndpoint,
  type PluckEvent,
  type Point2D,
  type PreviewString,
  type TrackedHand,
  type VirtualString,
} from '../types/instrument';
import {
  createEldritchTextures,
  type EldritchTextureSet,
} from './eldritchTextures';

const RIBBON_SEGMENTS = 72;
const STRANDS_PER_STRING = 5;
const MAX_RIBBON_SLOTS = MAX_STRINGS + 1; // 8 locked + 1 preview
const MAX_SPARKS = 1400;
const MAX_SHOCKWAVES = 20;
const MANDALA_BASE_RADIUS = 62; // 55-70px razor-sharp MCU-scale radius

/**
 * 2D Simplex Noise GLSL chunk for surging, braided plasma filaments.
 */
const SIMPLEX_NOISE_GLSL = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

  float snoise(vec2 v) {
    const vec4 C = vec4(
      0.211324865405187,
      0.366025403784439,
      -0.577350269189626,
      0.024390243902439
    );
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(
      permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0)
    );
    vec3 m = max(
      0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)),
      0.0
    );
    m = m * m;
    m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    v += 0.58 * snoise(p);
    v += 0.28 * snoise(p * 2.13 + vec2(4.2, 1.7));
    v += 0.14 * snoise(p * 4.31 + vec2(-2.9, 5.1));
    return v;
  }
`;

const RIBBON_VERT = /* glsl */ `
  attribute float aProgress;
  attribute float aSide;

  uniform vec2 uP1;
  uniform vec2 uCp;
  uniform vec2 uP2;
  uniform float uTime;
  uniform float uSeed;
  uniform float uEnergy;
  uniform float uWidth;
  uniform float uStrandIndex;
  uniform float uBraidAmp;
  uniform float uBraidFreq;
  uniform float uFlowSpeed;
  uniform float uPhase;

  varying float vProgress;
  varying float vSide;
  varying float vFlicker;

  ${SIMPLEX_NOISE_GLSL}

  void main() {
    float u = aProgress;
    float oneMinus = 1.0 - u;

    // Exact vibrating quadratic Bézier curve
    vec2 pos = oneMinus * oneMinus * uP1
             + 2.0 * oneMinus * u * uCp
             + u * u * uP2;

    vec2 tanVec = 2.0 * oneMinus * (uCp - uP1) + 2.0 * u * (uP2 - uCp);
    float tanLen = max(length(tanVec), 0.001);
    vec2 dir = tanVec / tanLen;
    vec2 nrm = vec2(-dir.y, dir.x);

    // Smooth pinch envelope so all 5 strands converge razor-sharply into mandalas
    float env = pow(sin(u * 3.14159265), 0.72);
    float stringLen = length(uP2 - uP1);
    float lenScale = clamp(stringLen / 380.0, 0.45, 1.25);

    // Multi-octave Simplex turbulence flowing continuously from p1 -> p2
    float flow = u * (4.8 * lenScale) - uTime * uFlowSpeed + uSeed;
    float turb = fbm3(vec2(flow, uStrandIndex * 2.1 + uTime * 0.9));

    // Spiral braid wave for the 3 golden-amber plasma ribbons
    float braid = 0.0;
    if (uStrandIndex > 0.5 && uStrandIndex < 3.5) {
      braid = sin(u * uBraidFreq * lenScale - uTime * (uFlowSpeed * 1.45) + uPhase + uSeed)
            * uBraidAmp * (1.0 + uEnergy * 0.95);
    }

    float noiseAmp = (uStrandIndex < 0.5)
      ? (1.8 + uEnergy * 5.2)        // tight jitter on white-hot core
      : (uStrandIndex > 3.5)
        ? (6.0 + uEnergy * 10.0)     // drifting volumetric fiery haze
        : (6.5 + uEnergy * 13.0);    // surging braided plasma ribbons

    float offset = (braid + turb * noiseAmp) * env;

    // High-frequency organic fire flicker on thickness & alpha
    float flk = 0.86 + 0.24 * snoise(vec2(u * 14.0 - uTime * 8.0, uSeed + uStrandIndex * 3.7));
    float energyBoost = 1.0 + uEnergy * (uStrandIndex > 3.5 ? 0.55 : 0.35);
    float halfW = uWidth * 0.5 * (0.45 + 0.55 * env) * flk * energyBoost;

    vec2 worldPos = pos + nrm * (offset + aSide * halfW);

    vProgress = u;
    vSide = aSide;
    vFlicker = 0.78 + 0.22 * snoise(vec2(u * 18.0 - uTime * 11.5, uSeed * 1.9 + uStrandIndex));

    gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 0.0, 1.0);
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform float uSharpness;
  uniform float uTime;
  uniform float uDashed;
  uniform float uEnergy;
  uniform float uSeed;

  varying float vProgress;
  varying float vSide;
  varying float vFlicker;

  void main() {
    float edge = max(0.0, 1.0 - abs(vSide));
    float radial = pow(edge, uSharpness);

    // Subtle soft fade right inside the mandala core flare
    float endSoft = smoothstep(0.0, 0.035, vProgress) * smoothstep(1.0, 0.965, vProgress);

    // Preview creation tether renders as surging energy dashes
    float dashMask = 1.0;
    if (uDashed > 0.5) {
      float pattern = fract(vProgress * 18.0 - uTime * 2.8);
      dashMask = smoothstep(0.12, 0.28, pattern) * smoothstep(0.82, 0.65, pattern);
    }

    // Traveling hot pulse surge along the tether
    float surge = 0.9 + 0.28 * sin(vProgress * 12.0 - uTime * 7.5 + uSeed);

    float alpha = radial * endSoft * uOpacity * vFlicker * dashMask;
    if (alpha < 0.01) discard;

    // HDR brightness multiplier drives selective UnrealBloomPass cleanly
    float hdr = uIntensity * (1.0 + uEnergy * 0.95) * surge;
    vec3 col = uColor * hdr * alpha;

    gl_FragColor = vec4(col, alpha);
  }
`;

const SPARK_VERT = /* glsl */ `
  attribute vec2 iPos;
  attribute vec2 iVel;
  attribute vec2 iLife; // x = age, y = maxLife
  attribute float iSize;

  varying vec2 vUv;
  varying float vLifeNorm;
  varying float vSpeedNorm;

  void main() {
    float age = iLife.x;
    float maxLife = max(iLife.y, 0.001);
    float lifeNorm = age / maxLife;

    if (age >= maxLife || maxLife <= 0.0) {
      gl_Position = vec4(-2.0, -2.0, -2.0, 1.0);
      vUv = uv;
      vLifeNorm = 1.0;
      vSpeedNorm = 0.0;
      return;
    }

    float speed = length(iVel);
    vec2 dir = (speed > 0.001) ? (iVel / speed) : vec2(1.0, 0.0);
    vec2 perp = vec2(-dir.y, dir.x);

    // Hot metal-grinder velocity stretch (fast sparks become fiery streaks)
    float streakLen = clamp(speed * 0.058 + iSize * 2.2, 5.0, 60.0);
    float width = iSize * (1.0 - lifeNorm * 0.35);

    vec2 localOffset = dir * (position.x * streakLen) + perp * (position.y * width);
    vec2 worldPos = iPos + localOffset;

    vUv = uv;
    vLifeNorm = lifeNorm;
    vSpeedNorm = clamp(speed / 500.0, 0.0, 1.0);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 0.0, 1.0);
  }
`;

const SPARK_FRAG = /* glsl */ `
  uniform sampler2D uMap;

  varying vec2 vUv;
  varying float vLifeNorm;
  varying float vSpeedNorm;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.01 || vLifeNorm >= 1.0) discard;

    // Fade from white-hot (#FFF9D6) -> molten gold (#FF9900) -> deep ember red (#CC2200)
    vec3 whiteHot = vec3(1.0, 0.976, 0.84) * (1.65 + vSpeedNorm * 0.95);
    vec3 moltenGold = vec3(1.0, 0.56, 0.02) * 1.25;
    vec3 emberRed = vec3(0.8, 0.13, 0.0);

    vec3 col;
    if (vLifeNorm < 0.28) {
      col = mix(whiteHot, moltenGold, vLifeNorm / 0.28);
    } else {
      col = mix(moltenGold, emberRed, (vLifeNorm - 0.28) / 0.72);
    }

    float fade = pow(1.0 - vLifeNorm, 1.55);
    float alpha = tex.a * fade;

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

interface MandalaAnim {
  scale: number;
  phase: number;
  glow: number;
}

interface MandalaRig {
  group: THREE.Group;
  outer: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  middle: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  core: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
}

interface RibbonStrandRig {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  material: THREE.ShaderMaterial;
}

interface StringVisualSlot {
  group: THREE.Group;
  strands: RibbonStrandRig[];
  mandalaA: MandalaRig;
  mandalaB: MandalaRig;
}

interface ShockwaveData {
  active: boolean;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
  maxSize: number;
  rot: number;
  rotSpeed: number;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
}

function buildRibbonGeometry(segments: number): THREE.BufferGeometry {
  const vertCount = (segments + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const progress = new Float32Array(vertCount);
  const side = new Float32Array(vertCount);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const vi = i * 2;

    positions[vi * 3] = u;
    positions[vi * 3 + 1] = -1;
    progress[vi] = u;
    side[vi] = -1;

    positions[(vi + 1) * 3] = u;
    positions[(vi + 1) * 3 + 1] = 1;
    progress[vi + 1] = u;
    side[vi + 1] = 1;

    if (i < segments) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setIndex(indices);
  return geo;
}

function seedFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) & 0xffff;
  }
  return h * 0.137;
}

function createStrandConfig(index: number) {
  switch (index) {
    case 0: // White-hot razor-thin incandescent core
      return {
        color: new THREE.Color('#FFFDF0'),
        width: 2.3,
        opacity: 1.0,
        intensity: 2.45,
        sharpness: 1.65,
        braidAmp: 0,
        braidFreq: 0,
        flowSpeed: 2.4,
        phase: 0,
      };
    case 1: // Braided golden plasma ribbon A
      return {
        color: new THREE.Color('#FFB32C'),
        width: 5.4,
        opacity: 0.92,
        intensity: 1.48,
        sharpness: 1.45,
        braidAmp: 10.5,
        braidFreq: 21.0,
        flowSpeed: 3.1,
        phase: 0.0,
      };
    case 2: // Braided molten amber ribbon B
      return {
        color: new THREE.Color('#FF8C00'),
        width: 4.8,
        opacity: 0.88,
        intensity: 1.38,
        sharpness: 1.5,
        braidAmp: 9.2,
        braidFreq: 17.5,
        flowSpeed: 2.65,
        phase: 2.094,
      };
    case 3: // Braided fiery orange ribbon C
      return {
        color: new THREE.Color('#FF6D00'),
        width: 4.2,
        opacity: 0.8,
        intensity: 1.25,
        sharpness: 1.55,
        braidAmp: 12.0,
        braidFreq: 24.5,
        flowSpeed: 3.45,
        phase: 4.188,
      };
    default: // Wide volumetric fiery haze ribbon
      return {
        color: new THREE.Color('#FF3B00'),
        width: 26.0,
        opacity: 0.34,
        intensity: 0.95,
        sharpness: 2.2,
        braidAmp: 0,
        braidFreq: 0,
        flowSpeed: 1.7,
        phase: 0,
      };
  }
}

function warmPitchTint(midi: number, out: THREE.Color): void {
  const t = Math.max(0, Math.min(1, (midi - MIN_MIDI) / (MAX_MIDI - MIN_MIDI)));
  // Low C2: crimson-amber -> Mid C4: molten gold -> High C6: solar white-gold
  if (t < 0.5) {
    const k = t * 2;
    out.setRGB(1.0, 0.36 + 0.34 * k, 0.06 - 0.04 * k);
  } else {
    const k = (t - 0.5) * 2;
    out.setRGB(1.0, 0.7 + 0.22 * k, 0.02 + 0.42 * k);
  }
}

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Movie-realistic Three.js WebGL Eldritch Magic rendering engine with:
 * - True HDR EffectComposer + UnrealBloomPass + ACESFilmic OutputPass
 * - 5-strand braided Simplex-noise plasma ribbons per string
 * - High-DPI 512x512 razor-sharp counter-rotating Tao Mandalas (62px radius)
 * - 1,400 concurrent GPU-accelerated instanced velocity-stretched spark streaks
 * - Double-fist gather vortex & dramatic vanish burst
 */
export class EldritchWebGLRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly textures: EldritchTextureSet;

  private readonly sharedPlaneGeo: THREE.PlaneGeometry;
  private readonly sharedRibbonGeo: THREE.BufferGeometry;

  private readonly stringSlots: StringVisualSlot[] = [];
  private readonly mandalaAnims = new Map<string, MandalaAnim>();
  private readonly handMandalas: MandalaRig[] = [];
  private readonly fingerFlares: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly vortexMandalaOuter: MandalaRig;
  private readonly vortexMandalaInner: MandalaRig;
  private readonly tendrilMeshes: RibbonStrandRig[] = [];
  private readonly skeletonLines: THREE.LineSegments;
  private readonly skeletonPosAttr: THREE.BufferAttribute;
  private readonly trailLines: THREE.LineSegments;
  private readonly trailPosAttr: THREE.BufferAttribute;

  // GPU-accelerated instanced spark streak pool (1,400 concurrent sparks)
  private readonly sparkGeo: THREE.InstancedBufferGeometry;
  private readonly sparkMesh: THREE.Mesh;
  private readonly sparkPos = new Float32Array(MAX_SPARKS * 2);
  private readonly sparkVel = new Float32Array(MAX_SPARKS * 2);
  private readonly sparkLife = new Float32Array(MAX_SPARKS * 2);
  private readonly sparkSize = new Float32Array(MAX_SPARKS);
  private readonly sparkPosAttr: THREE.InstancedBufferAttribute;
  private readonly sparkVelAttr: THREE.InstancedBufferAttribute;
  private readonly sparkLifeAttr: THREE.InstancedBufferAttribute;
  private readonly sparkSizeAttr: THREE.InstancedBufferAttribute;
  private sparkCursor = 0;

  private readonly shockwaves: ShockwaveData[] = [];
  private shockwaveCursor = 0;

  private ambientStringAccum = 0;
  private ambientRimAccum = 0;
  private ambientVortexAccum = 0;
  private readonly tempColor = new THREE.Color();

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();

    // 1:1 CSS-pixel top-left origin matching MediaPipe & mirrored <video>
    this.camera = new THREE.OrthographicCamera(0, width, 0, height, -100, 100);
    this.camera.position.z = 10;

    // HDR HalfFloat render target for true selective UnrealBloomPass
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * dpr)),
      Math.max(1, Math.floor(height * dpr)),
      { type: THREE.HalfFloatType }
    );
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.74, // crisp cinematic HDR glow
      0.46, // tight fiery radius
      0.62  // tuned threshold so only hot cores & sparks bloom
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.textures = createEldritchTextures();
    this.sharedPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedRibbonGeo = buildRibbonGeometry(RIBBON_SEGMENTS);

    // Pre-build pooled string slots (8 locked + 1 preview)
    for (let s = 0; s < MAX_RIBBON_SLOTS; s++) {
      const group = new THREE.Group();
      group.visible = false;

      const strands: RibbonStrandRig[] = [];
      for (let k = 0; k < STRANDS_PER_STRING; k++) {
        const cfg = createStrandConfig(k);
        const mat = new THREE.ShaderMaterial({
          vertexShader: RIBBON_VERT,
          fragmentShader: RIBBON_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: {
            uP1: { value: new THREE.Vector2() },
            uCp: { value: new THREE.Vector2() },
            uP2: { value: new THREE.Vector2() },
            uTime: { value: 0 },
            uSeed: { value: s * 3.17 },
            uEnergy: { value: 0 },
            uWidth: { value: cfg.width },
            uStrandIndex: { value: k },
            uBraidAmp: { value: cfg.braidAmp },
            uBraidFreq: { value: cfg.braidFreq },
            uFlowSpeed: { value: cfg.flowSpeed },
            uPhase: { value: cfg.phase },
            uColor: { value: cfg.color.clone() },
            uOpacity: { value: cfg.opacity },
            uIntensity: { value: cfg.intensity },
            uSharpness: { value: cfg.sharpness },
            uDashed: { value: s === MAX_STRINGS ? 1.0 : 0.0 },
          },
        });
        const mesh = new THREE.Mesh(this.sharedRibbonGeo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = k === 4 ? 1 : k === 0 ? 4 : 2;
        group.add(mesh);
        strands.push({ mesh, material: mat });
      }

      const mandalaA = this.createMandalaRig(MANDALA_BASE_RADIUS);
      const mandalaB = this.createMandalaRig(MANDALA_BASE_RADIUS);
      group.add(mandalaA.group);
      group.add(mandalaB.group);

      this.scene.add(group);
      this.stringSlots.push({ group, strands, mandalaA, mandalaB });
    }

    // Gather vortex dual counter-rotating Tao Mandalas + inward plasma tendrils
    this.vortexMandalaOuter = this.createMandalaRig(86);
    this.vortexMandalaInner = this.createMandalaRig(58);
    this.vortexMandalaOuter.group.visible = false;
    this.vortexMandalaInner.group.visible = false;
    this.scene.add(this.vortexMandalaOuter.group);
    this.scene.add(this.vortexMandalaInner.group);

    for (let i = 0; i < MAX_STRINGS; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uP1: { value: new THREE.Vector2() },
          uCp: { value: new THREE.Vector2() },
          uP2: { value: new THREE.Vector2() },
          uTime: { value: 0 },
          uSeed: { value: i * 5.1 },
          uEnergy: { value: 0.7 },
          uWidth: { value: 3.4 },
          uStrandIndex: { value: 1 },
          uBraidAmp: { value: 12 },
          uBraidFreq: { value: 14 },
          uFlowSpeed: { value: 4.8 },
          uPhase: { value: i * 1.1 },
          uColor: { value: new THREE.Color('#FFB32C') },
          uOpacity: { value: 0.72 },
          uIntensity: { value: 1.55 },
          uSharpness: { value: 1.5 },
          uDashed: { value: 0.0 },
        },
      });
      const mesh = new THREE.Mesh(this.sharedRibbonGeo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.tendrilMeshes.push({ mesh, material: mat });
    }

    // Hand pinch/fist mini mandalas & open index spark sigils (2 hands)
    for (let h = 0; h < 2; h++) {
      const rig = this.createMandalaRig(30);
      rig.group.visible = false;
      this.scene.add(rig.group);
      this.handMandalas.push(rig);

      const flareMat = new THREE.MeshBasicMaterial({
        map: this.textures.mandalaCoreFlare,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        color: new THREE.Color(1.8, 1.5, 0.9),
        opacity: 0.95,
      });
      const flare = new THREE.Mesh(this.sharedPlaneGeo, flareMat);
      flare.scale.set(34, 34, 1);
      flare.visible = false;
      flare.renderOrder = 9;
      this.scene.add(flare);
      this.fingerFlares.push(flare);
    }

    // Faint warm hand skeleton guide lines (single draw call)
    const skelBuf = new Float32Array(2 * HAND_CONNECTIONS.length * 2 * 3);
    const skelGeo = new THREE.BufferGeometry();
    this.skeletonPosAttr = new THREE.BufferAttribute(skelBuf, 3);
    skelGeo.setAttribute('position', this.skeletonPosAttr);
    skelGeo.setDrawRange(0, 0);
    this.skeletonLines = new THREE.LineSegments(
      skelGeo,
      new THREE.LineBasicMaterial({
        color: 0xffaa33,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthTest: false,
      })
    );
    this.skeletonLines.frustumCulled = false;
    this.skeletonLines.renderOrder = 0;
    this.scene.add(this.skeletonLines);

    // Glowing index pluck trail lines (single draw call)
    const maxTrailSegs = 80;
    const trailBuf = new Float32Array(maxTrailSegs * 2 * 3);
    const trailGeo = new THREE.BufferGeometry();
    this.trailPosAttr = new THREE.BufferAttribute(trailBuf, 3);
    trailGeo.setAttribute('position', this.trailPosAttr);
    trailGeo.setDrawRange(0, 0);
    this.trailLines = new THREE.LineSegments(
      trailGeo,
      new THREE.LineBasicMaterial({
        color: new THREE.Color(1.5, 0.95, 0.3),
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthTest: false,
      })
    );
    this.trailLines.frustumCulled = false;
    this.trailLines.renderOrder = 8;
    this.scene.add(this.trailLines);

    // Shockwave ring pool
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.textures.shockwaveRing,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        color: new THREE.Color(1.8, 1.15, 0.35),
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.sharedPlaneGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.scene.add(mesh);
      this.shockwaves.push({
        active: false,
        x: 0,
        y: 0,
        elapsed: 0,
        duration: 0.35,
        maxSize: 160,
        rot: 0,
        rotSpeed: 4,
        mesh,
      });
    }

    // GPU-Accelerated Instanced Spark Streak System (1,400 concurrent sparks!)
    this.sparkGeo = new THREE.InstancedBufferGeometry();
    this.sparkGeo.index = this.sharedPlaneGeo.index;
    this.sparkGeo.setAttribute('position', this.sharedPlaneGeo.attributes.position);
    this.sparkGeo.setAttribute('uv', this.sharedPlaneGeo.attributes.uv);

    this.sparkPosAttr = new THREE.InstancedBufferAttribute(this.sparkPos, 2);
    this.sparkVelAttr = new THREE.InstancedBufferAttribute(this.sparkVel, 2);
    this.sparkLifeAttr = new THREE.InstancedBufferAttribute(this.sparkLife, 2);
    this.sparkSizeAttr = new THREE.InstancedBufferAttribute(this.sparkSize, 1);

    this.sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkVelAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkLifeAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkSizeAttr.setUsage(THREE.DynamicDrawUsage);

    this.sparkGeo.setAttribute('iPos', this.sparkPosAttr);
    this.sparkGeo.setAttribute('iVel', this.sparkVelAttr);
    this.sparkGeo.setAttribute('iLife', this.sparkLifeAttr);
    this.sparkGeo.setAttribute('iSize', this.sparkSizeAttr);
    this.sparkGeo.instanceCount = MAX_SPARKS;

    // Mark all sparks inactive initially
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkLife[i * 2] = 1;
      this.sparkLife[i * 2 + 1] = 0;
    }

    const sparkMat = new THREE.ShaderMaterial({
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: this.textures.sparkStreak },
      },
    });
    this.sparkMesh = new THREE.Mesh(this.sparkGeo, sparkMat);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 7;
    this.scene.add(this.sparkMesh);
  }

  private createMandalaRig(baseRadius: number): MandalaRig {
    const group = new THREE.Group();
    const diameter = baseRadius * 2;

    const outerMat = new THREE.MeshBasicMaterial({
      map: this.textures.mandalaOuter,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      color: new THREE.Color(1.3, 0.96, 0.42),
      opacity: 0.92,
    });
    const outer = new THREE.Mesh(this.sharedPlaneGeo, outerMat);
    outer.scale.set(diameter, diameter, 1);
    outer.renderOrder = 3;

    const midMat = new THREE.MeshBasicMaterial({
      map: this.textures.mandalaMiddle,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      color: new THREE.Color(1.45, 1.05, 0.48),
      opacity: 0.94,
    });
    const middle = new THREE.Mesh(this.sharedPlaneGeo, midMat);
    middle.scale.set(diameter * 0.88, diameter * 0.88, 1);
    middle.renderOrder = 4;

    const coreMat = new THREE.MeshBasicMaterial({
      map: this.textures.mandalaCoreFlare,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      color: new THREE.Color(2.2, 1.85, 1.15),
      opacity: 0.95,
    });
    const core = new THREE.Mesh(this.sharedPlaneGeo, coreMat);
    core.scale.set(diameter * 0.62, diameter * 0.62, 1);
    core.renderOrder = 5;

    group.add(outer);
    group.add(middle);
    group.add(core);

    return { group, outer, middle, core };
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.left = 0;
    this.camera.right = w;
    this.camera.top = 0;
    this.camera.bottom = h;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
  }

  public clearEffects(): void {
    this.mandalaAnims.clear();
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkLife[i * 2] = 1;
      this.sparkLife[i * 2 + 1] = 0;
    }
    this.sparkLifeAttr.needsUpdate = true;

    for (let i = 0; i < this.shockwaves.length; i++) {
      this.shockwaves[i].active = false;
      this.shockwaves[i].mesh.visible = false;
    }
  }

  private spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxLife: number,
    size: number
  ): void {
    const i = this.sparkCursor;
    this.sparkCursor = (i + 1) % MAX_SPARKS;

    this.sparkPos[i * 2] = x;
    this.sparkPos[i * 2 + 1] = y;
    this.sparkVel[i * 2] = vx;
    this.sparkVel[i * 2 + 1] = vy;
    this.sparkLife[i * 2] = 0;
    this.sparkLife[i * 2 + 1] = maxLife;
    this.sparkSize[i] = size;
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxSize: number,
    duration: number,
    rotSpeed: number
  ): void {
    const sw = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_SHOCKWAVES;
    sw.active = true;
    sw.x = x;
    sw.y = y;
    sw.elapsed = 0;
    sw.duration = duration;
    sw.maxSize = maxSize;
    sw.rot = Math.random() * Math.PI * 2;
    sw.rotSpeed = rotSpeed;
    sw.mesh.visible = true;
  }

  public spawnPluckBurst(ev: PluckEvent): void {
    const v = Math.max(0.28, Math.min(1, ev.velocity));
    const count = Math.round(42 + v * 20); // 42–62 directional high-velocity sparks
    const baseAngle = Math.atan2(ev.dirY, ev.dirX);

    for (let i = 0; i < count; i++) {
      const isRebound = i % 5 === 4;
      const spread = isRebound
        ? (Math.random() - 0.5) * 2.4
        : (Math.random() - 0.5) * 1.15;
      const angle = baseAngle + spread + (isRebound ? Math.PI : 0);
      const speed = (isRebound ? 110 : 180) + Math.random() * (340 + v * 420);
      this.spawnSpark(
        ev.point.x + (Math.random() - 0.5) * 6,
        ev.point.y + (Math.random() - 0.5) * 6,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.28 + Math.random() * 0.48,
        2.0 + Math.random() * 2.4
      );
    }

    this.spawnShockwave(
      ev.point.x,
      ev.point.y,
      115 + v * 90,
      0.32 + v * 0.1,
      (Math.random() < 0.5 ? -1 : 1) * 4.5
    );
  }

  public spawnVanishBurst(center: Point2D, count: number): void {
    const sparks = Math.min(220, 110 + count * 18);
    for (let i = 0; i < sparks; i++) {
      const angle = (i / sparks) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 160 + Math.random() * 580;
      this.spawnSpark(
        center.x + Math.cos(angle) * 12,
        center.y + Math.sin(angle) * 12,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.38 + Math.random() * 0.58,
        2.2 + Math.random() * 3.0
      );
    }

    this.spawnShockwave(center.x, center.y, 260 + count * 22, 0.42, 5.2);
    this.spawnShockwave(center.x, center.y, 380 + count * 28, 0.62, -3.6);
  }

  private stepMandala(
    key: string,
    targetScale: number,
    targetSpeed: number,
    targetGlow: number,
    dt: number
  ): MandalaAnim {
    let st = this.mandalaAnims.get(key);
    if (!st) {
      st = {
        scale: targetScale,
        phase: Math.random() * Math.PI * 2,
        glow: targetGlow,
      };
      this.mandalaAnims.set(key, st);
    }
    const k = 1 - Math.exp(-10 * dt);
    st.scale += (targetScale - st.scale) * k;
    st.glow += (targetGlow - st.glow) * k;
    st.phase += targetSpeed * dt;
    return st;
  }

  private applyMandalaRig(
    rig: MandalaRig,
    x: number,
    y: number,
    scale: number,
    phase: number,
    glow: number
  ): void {
    rig.group.visible = true;
    rig.group.position.set(x, y, 0);
    rig.group.scale.set(scale, scale, 1);

    // Layer 1 & Layer 2 counter-rotate hypnotically
    rig.outer.rotation.z = phase * 0.34;
    rig.middle.rotation.z = -phase * 0.56;

    const g = 1.0 + glow * 0.9;
    rig.outer.material.color.setRGB(1.32 * g, 0.96 * g, 0.42 * g);
    rig.middle.material.color.setRGB(1.48 * g, 1.06 * g, 0.48 * g);
    rig.core.material.color.setRGB(2.3 * g, 1.9 * g, 1.15 * g);
  }

  private updateSparksAndEmit(
    strings: VirtualString[],
    preview: PreviewString | null,
    gather: GatherVisualState | null,
    dt: number,
    timeSec: number
  ): void {
    // 1. Continuous fiery shedding from every active string
    if (strings.length > 0 && !gather) {
      this.ambientStringAccum += dt * (24 * strings.length);
      let emitted = 0;
      while (this.ambientStringAccum >= 1 && emitted < 28) {
        this.ambientStringAccum -= 1;
        emitted++;
        const s = strings[(Math.random() * strings.length) | 0];
        const u = 0.08 + Math.random() * 0.84;
        const x = s.p1.x + (s.p2.x - s.p1.x) * u;
        const y = s.p1.y + (s.p2.y - s.p1.y) * u;
        const energyBoost = s.pluck.active ? 2.1 : 1.0;
        const angle = Math.random() * Math.PI * 2;
        const speed = (24 + Math.random() * 95) * energyBoost;
        this.spawnSpark(
          x + (Math.random() - 0.5) * 6,
          y + (Math.random() - 0.5) * 6,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed - 22,
          0.35 + Math.random() * 0.65,
          1.4 + Math.random() * 1.9
        );
      }

      // 2. Continuous tangential metal-grinder sparks off Tao Mandala rims
      this.ambientRimAccum += dt * (18 * strings.length);
      let rimEmitted = 0;
      while (this.ambientRimAccum >= 1 && rimEmitted < 22) {
        this.ambientRimAccum -= 1;
        rimEmitted++;
        const s = strings[(Math.random() * strings.length) | 0];
        const pt = Math.random() < 0.5 ? s.p1 : s.p2;
        const a = Math.random() * Math.PI * 2;
        const r = MANDALA_BASE_RADIUS * (0.86 + Math.random() * 0.14);
        const tangentSpeed = 48 + Math.random() * 115;
        this.spawnSpark(
          pt.x + Math.cos(a) * r,
          pt.y + Math.sin(a) * r,
          -Math.sin(a) * tangentSpeed + (Math.random() - 0.5) * 28,
          Math.cos(a) * tangentSpeed - 18,
          0.3 + Math.random() * 0.55,
          1.3 + Math.random() * 1.8
        );
      }
    }

    // 3. Preview tether crackling sparks
    if (preview) {
      for (let k = 0; k < 2; k++) {
        const pt = k === 0 ? preview.p1 : preview.p2;
        const a = Math.random() * Math.PI * 2;
        const r = MANDALA_BASE_RADIUS * 0.9;
        this.spawnSpark(
          pt.x + Math.cos(a) * r,
          pt.y + Math.sin(a) * r,
          -Math.sin(a) * (80 + Math.random() * 90),
          Math.cos(a) * (80 + Math.random() * 90),
          0.26 + Math.random() * 0.34,
          1.5 + Math.random() * 1.8
        );
      }
    }

    // 4. Inward spiraling vortex sparks while double-fist gathering
    if (gather) {
      this.ambientVortexAccum += dt * 150;
      let vEmit = 0;
      while (this.ambientVortexAccum >= 1 && vEmit < 16) {
        this.ambientVortexAccum -= 1;
        vEmit++;
        let sx: number;
        let sy: number;
        if (strings.length > 0) {
          const s = strings[(Math.random() * strings.length) | 0];
          const u = Math.random();
          sx = s.p1.x + (s.p2.x - s.p1.x) * u;
          sy = s.p1.y + (s.p2.y - s.p1.y) * u;
        } else {
          const a = Math.random() * Math.PI * 2;
          const r = 70 + Math.random() * 90;
          sx = gather.center.x + Math.cos(a) * r;
          sy = gather.center.y + Math.sin(a) * r;
        }
        const dx = gather.center.x - sx;
        const dy = gather.center.y - sy;
        const d = Math.max(Math.hypot(dx, dy), 1);
        const nx = dx / d;
        const ny = dy / d;
        const speed = 280 + Math.min(360, d * 1.6);
        this.spawnSpark(
          sx,
          sy,
          nx * speed - ny * 165,
          ny * speed + nx * 165,
          0.22 + Math.random() * 0.25,
          1.7 + Math.random() * 2.0
        );
      }
    }

    // 5. Integrate spark physics (turbulence drift + gravity + air drag)
    const dragStep = Math.pow(0.955, dt * 60);
    const gravity = 165;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const idx = i * 2;
      const age = this.sparkLife[idx];
      const maxLife = this.sparkLife[idx + 1];
      if (age >= maxLife || maxLife <= 0) continue;

      this.sparkLife[idx] = age + dt;

      let vx = this.sparkVel[idx];
      let vy = this.sparkVel[idx + 1];

      // Subtle curl-like drift so embers dance like hot air
      const x = this.sparkPos[idx];
      const y = this.sparkPos[idx + 1];
      const curlX = Math.sin(y * 0.025 + timeSec * 4.5 + i * 0.1) * 58;
      const curlY = Math.cos(x * 0.025 - timeSec * 4.1 + i * 0.13) * 42;

      vx = (vx + curlX * dt) * dragStep;
      vy = (vy + (gravity + curlY) * dt) * dragStep;

      this.sparkVel[idx] = vx;
      this.sparkVel[idx + 1] = vy;
      this.sparkPos[idx] = x + vx * dt;
      this.sparkPos[idx + 1] = y + vy * dt;
    }

    this.sparkPosAttr.needsUpdate = true;
    this.sparkVelAttr.needsUpdate = true;
    this.sparkLifeAttr.needsUpdate = true;
    this.sparkSizeAttr.needsUpdate = true;

    // 6. Step shockwaves
    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      sw.elapsed += dt;
      if (sw.elapsed >= sw.duration) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = sw.elapsed / sw.duration;
      const eased = 1 - Math.pow(1 - p, 3);
      const sz = 28 + sw.maxSize * eased;
      sw.rot += sw.rotSpeed * dt;
      sw.mesh.position.set(sw.x, sw.y, 0);
      sw.mesh.scale.set(sz, sz, 1);
      sw.mesh.rotation.z = sw.rot;
      sw.mesh.material.opacity = (1 - p) * (1 - p * 0.45);
    }
  }

  public renderFrame(
    strings: VirtualString[],
    preview: PreviewString | null,
    hoveredEndpoints: HoveredEndpoint[],
    activeResize: HoveredEndpoint | null,
    gather: GatherVisualState | null,
    hands: TrackedHand[],
    nowMs: number,
    dtSeconds: number
  ): void {
    const dt = Math.max(0.001, Math.min(0.05, dtSeconds));
    const timeSec = nowMs * 0.001;

    // Track peak pluck energy to dynamically pulse global HDR bloom subtly
    let peakEnergy = 0;

    // 1. Update locked strings (5 braided plasma strands + 2 crisp Tao Mandalas)
    for (let i = 0; i < MAX_STRINGS; i++) {
      const slot = this.stringSlots[i];
      if (i >= strings.length) {
        slot.group.visible = false;
        continue;
      }
      const s = strings[i];
      slot.group.visible = true;

      let displacement = 0;
      let energy = 0;
      if (s.pluck.active) {
        const env = Math.exp(-s.pluck.gamma * s.pluck.elapsed);
        displacement =
          s.pluck.amplitude * env * Math.sin(s.pluck.omega * s.pluck.elapsed);
        energy = Math.min(1, env * s.pluck.velocity * 1.45);
      }
      if (energy > peakEnergy) peakEnergy = energy;

      const anchorT = s.pluck.active ? s.pluck.t : 0.5;
      const cpX =
        s.p1.x + (s.p2.x - s.p1.x) * anchorT + s.pluck.dirX * displacement;
      const cpY =
        s.p1.y + (s.p2.y - s.p1.y) * anchorT + s.pluck.dirY * displacement;
      const seed = seedFromId(s.id);

      warmPitchTint(s.midi, this.tempColor);

      for (let k = 0; k < STRANDS_PER_STRING; k++) {
        const u = slot.strands[k].material.uniforms;
        u.uP1.value.set(s.p1.x, s.p1.y);
        u.uCp.value.set(cpX, cpY);
        u.uP2.value.set(s.p2.x, s.p2.y);
        u.uTime.value = timeSec;
        u.uSeed.value = seed;
        u.uEnergy.value = energy;
        u.uDashed.value = 0.0;
        if (k >= 1 && k <= 3) {
          u.uColor.value.copy(this.tempColor);
          if (k === 1) u.uColor.value.lerp(new THREE.Color('#FFF2B8'), 0.32);
          if (k === 3) u.uColor.value.lerp(new THREE.Color('#FF4500'), 0.32);
        }
      }

      const hoverA = hoveredEndpoints.some(
        (h) => h.stringId === s.id && h.endpoint === 'p1'
      );
      const hoverB = hoveredEndpoints.some(
        (h) => h.stringId === s.id && h.endpoint === 'p2'
      );
      const activeA =
        activeResize?.stringId === s.id && activeResize?.endpoint === 'p1';
      const activeB =
        activeResize?.stringId === s.id && activeResize?.endpoint === 'p2';

      const mA = this.stepMandala(
        `${s.id}-a`,
        activeA ? 1.4 : hoverA ? 1.16 : 1.0,
        activeA ? 4.8 : hoverA ? 2.1 : 0.85 + energy * 1.8,
        activeA ? 1.0 : hoverA ? 0.5 : 0.1 + energy * 0.65,
        dt
      );
      const mB = this.stepMandala(
        `${s.id}-b`,
        activeB ? 1.4 : hoverB ? 1.16 : 1.0,
        activeB ? 4.8 : hoverB ? 2.1 : 0.85 + energy * 1.8,
        activeB ? 1.0 : hoverB ? 0.5 : 0.1 + energy * 0.65,
        dt
      );

      this.applyMandalaRig(slot.mandalaA, s.p1.x, s.p1.y, mA.scale, mA.phase, mA.glow);
      this.applyMandalaRig(slot.mandalaB, s.p2.x, s.p2.y, mB.scale, mB.phase, mB.glow);
    }

    // 2. Preview creation tether (dashed surging mode)
    const previewSlot = this.stringSlots[MAX_STRINGS];
    if (preview) {
      previewSlot.group.visible = true;
      const cpX = (preview.p1.x + preview.p2.x) * 0.5;
      const cpY = (preview.p1.y + preview.p2.y) * 0.5;
      for (let k = 0; k < STRANDS_PER_STRING; k++) {
        const u = previewSlot.strands[k].material.uniforms;
        u.uP1.value.set(preview.p1.x, preview.p1.y);
        u.uCp.value.set(cpX, cpY);
        u.uP2.value.set(preview.p2.x, preview.p2.y);
        u.uTime.value = timeSec;
        u.uSeed.value = 99.1;
        u.uEnergy.value = preview.valid ? 0.55 : 0.1;
        u.uDashed.value = 1.0;
        if (!preview.valid && k >= 1 && k <= 3) {
          u.uColor.value.set('#FF3322');
        } else if (k >= 1 && k <= 3) {
          u.uColor.value.set(k === 1 ? '#FFB32C' : k === 2 ? '#FF8C00' : '#FF6D00');
        }
      }

      const pA = this.stepMandala(
        'preview-a',
        preview.lockedA ? 1.05 : 1.38,
        preview.lockedA ? 1.0 : 4.5,
        preview.lockedA ? 0.35 : 0.95,
        dt
      );
      const pB = this.stepMandala(
        'preview-b',
        preview.lockedB ? 1.05 : 1.38,
        preview.lockedB ? 1.0 : 4.5,
        preview.lockedB ? 0.35 : 0.95,
        dt
      );
      this.applyMandalaRig(
        previewSlot.mandalaA,
        preview.p1.x,
        preview.p1.y,
        pA.scale,
        pA.phase,
        pA.glow
      );
      this.applyMandalaRig(
        previewSlot.mandalaB,
        preview.p2.x,
        preview.p2.y,
        pB.scale,
        pB.phase,
        pB.glow
      );
    } else {
      previewSlot.group.visible = false;
    }

    // 3. Double-fist gather vortex & inward plasma tendrils
    if (gather) {
      const vScale = 1.05 + gather.progress * 0.72;
      this.applyMandalaRig(
        this.vortexMandalaOuter,
        gather.center.x,
        gather.center.y,
        vScale,
        timeSec * 6.0,
        1.15
      );
      this.applyMandalaRig(
        this.vortexMandalaInner,
        gather.center.x,
        gather.center.y,
        vScale * 0.85,
        -timeSec * 9.0,
        1.25
      );
      peakEnergy = Math.max(peakEnergy, 0.85);

      for (let i = 0; i < MAX_STRINGS; i++) {
        const tendril = this.tendrilMeshes[i];
        if (i >= strings.length) {
          tendril.mesh.visible = false;
          continue;
        }
        const s = strings[i];
        const mx = (s.p1.x + s.p2.x) * 0.5;
        const my = (s.p1.y + s.p2.y) * 0.5;
        const dx = gather.center.x - mx;
        const dy = gather.center.y - my;
        const d = Math.max(Math.hypot(dx, dy), 1);
        const swirl = Math.sin(timeSec * 12 + i * 1.4) * Math.min(40, d * 0.35);
        tendril.mesh.visible = true;
        tendril.material.uniforms.uP1.value.set(mx, my);
        tendril.material.uniforms.uCp.value.set(
          (mx + gather.center.x) * 0.5 - (dy / d) * swirl,
          (my + gather.center.y) * 0.5 + (dx / d) * swirl
        );
        tendril.material.uniforms.uP2.value.set(gather.center.x, gather.center.y);
        tendril.material.uniforms.uTime.value = timeSec;
      }
    } else {
      this.vortexMandalaOuter.group.visible = false;
      this.vortexMandalaInner.group.visible = false;
      for (let i = 0; i < MAX_STRINGS; i++) {
        this.tendrilMeshes[i].mesh.visible = false;
      }
    }

    // 4. Hand skeletons, open index spark sigils, pinch mandalas & pluck trails
    let skelVert = 0;
    let trailVert = 0;
    const skelArr = this.skeletonPosAttr.array as Float32Array;
    const trailArr = this.trailPosAttr.array as Float32Array;

    for (let h = 0; h < 2; h++) {
      const rig = this.handMandalas[h];
      const flare = this.fingerFlares[h];
      if (h >= hands.length) {
        rig.group.visible = false;
        flare.visible = false;
        continue;
      }
      const hand = hands[h];

      for (let c = 0; c < HAND_CONNECTIONS.length; c++) {
        const [a, b] = HAND_CONNECTIONS[c];
        const pa = hand.landmarks[a];
        const pb = hand.landmarks[b];
        if (!pa || !pb) continue;
        skelArr[skelVert * 3] = pa.x;
        skelArr[skelVert * 3 + 1] = pa.y;
        skelArr[skelVert * 3 + 2] = 0;
        skelVert++;
        skelArr[skelVert * 3] = pb.x;
        skelArr[skelVert * 3 + 1] = pb.y;
        skelArr[skelVert * 3 + 2] = 0;
        skelVert++;
      }

      if (hand.isPinching || hand.isFist) {
        flare.visible = false;
        const pt = hand.isFist ? hand.palmCenter : hand.pinchMidpoint;
        this.applyMandalaRig(
          rig,
          pt.x,
          pt.y,
          hand.isFist ? 1.15 : 1.0,
          timeSec * (hand.isFist ? 4.2 : 3.2) + h,
          hand.isFist ? 0.9 : 0.7
        );
      } else {
        rig.group.visible = false;
        flare.visible = true;
        flare.position.set(hand.indexTip.x, hand.indexTip.y, 0);
        flare.rotation.z = timeSec * 1.8 + h;
        const pulse = 32 + Math.sin(timeSec * 8 + h) * 4;
        flare.scale.set(pulse, pulse, 1);

        // Open index pluck motion trail
        for (let i = 1; i < hand.trail.length && trailVert < 158; i++) {
          const p0 = hand.trail[i - 1];
          const p1 = hand.trail[i];
          trailArr[trailVert * 3] = p0.x;
          trailArr[trailVert * 3 + 1] = p0.y;
          trailArr[trailVert * 3 + 2] = 0;
          trailVert++;
          trailArr[trailVert * 3] = p1.x;
          trailArr[trailVert * 3 + 1] = p1.y;
          trailArr[trailVert * 3 + 2] = 0;
          trailVert++;
        }
      }
    }

    this.skeletonLines.geometry.setDrawRange(0, skelVert);
    this.skeletonPosAttr.needsUpdate = true;
    this.trailLines.geometry.setDrawRange(0, trailVert);
    this.trailPosAttr.needsUpdate = true;

    // 5. Update 1,400-spark GPU particle system & fiery shockwaves
    this.updateSparksAndEmit(strings, preview, gather, dt, timeSec);

    // 6. Dynamically spike HDR bloom intensity on plucks & vortex gather
    this.bloomPass.strength = 0.72 + peakEnergy * 0.42;

    // 7. Render HDR scene + UnrealBloomPass + ACESFilmic OutputPass
    this.composer.render();
  }

  public dispose(): void {
    this.textures.dispose();
    this.sharedPlaneGeo.dispose();
    this.sharedRibbonGeo.dispose();
    this.sparkGeo.dispose();
    this.skeletonLines.geometry.dispose();
    (this.skeletonLines.material as THREE.Material).dispose();
    this.trailLines.geometry.dispose();
    (this.trailLines.material as THREE.Material).dispose();
    (this.sparkMesh.material as THREE.Material).dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
