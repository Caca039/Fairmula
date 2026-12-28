//Builds the 3D picture of the home page: sky, still water, serum bottle and pearls.
//The dropper, the drop and the ripples come from drop.js.
//hero.js decides if this file is used. If not, the visitor sees a normal picture.
import * as THREE from "three";
import { Reflector } from "../vendor/three/Reflector.js";
import { createDrop, glassEdge, RIPPLE } from "./drop.js";

const TURN_SECONDS = 50;    //time for one full turn of the bottle
const FLOAT_HEIGHT = 0.3;   //space between the bottle and the water
const BOTTLE_PLACE = [0.36, -0.3];    //x and z. The bottle stands a little right ...
const DROPPER_PLACE = [-0.56, 0.3];   //... and its dropper hangs left
const ORBIT_SECONDS = 24;   //time for a floating pearl to circle the bottle once
const SERUM_TOP = 1.5;      //height of the serum surface inside the bottle


/*---------- Sky and water (small programs that run on the graphics chip) ----------*/

//Soft random patterns. The sky uses them for clouds and hills, the water for waves
const NOISE = `
  float random(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(random(i), random(i + vec2(1.0, 0.0)), f.x),
               mix(random(i + vec2(0.0, 1.0)), random(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float clouds(vec2 p) {
    float sum = 0.0, part = 0.5;
    for (int i = 0; i < 5; i++) { sum += noise(p) * part; p = p * 2.03 + 17.0; part *= 0.5; }
    return sum;
  }`;

const SKY_VERTEX = `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const SKY_FRAGMENT = `
  uniform vec3 ice, mist, petal, rose, sand, glow;
  uniform float time;
  varying vec3 vDirection;
  ${NOISE}
  void main() {
    vec3 d = normalize(vDirection);
    float height = max(d.y, 0.0);        //0 = horizon
    float side = atan(d.x, -d.z);        //0 = middle of the picture

    //Sunset colours, from the horizon up
    vec3 c = mix(rose, petal, smoothstep(0.0, 0.10, height));
    c = mix(c, mist, smoothstep(0.07, 0.17, height));   //without this, rose and blue mix to purple
    c = mix(c, ice, smoothstep(0.14, 0.32, height));

    //Warm light around the sun
    float fromSun = length(vec2(side, (d.y - 0.012) * 1.05));
    c = mix(c, sand, 0.85 * exp(-fromSun * fromSun * 9.0));
    c = mix(c, glow, 0.80 * exp(-fromSun * 7.5));

    //Thin, flat clouds
    float cloud = clouds(vec2(side * 4.0 + time * 0.006, height * 30.0 + side * 1.5));
    float low = smoothstep(0.015, 0.05, height) * (1.0 - smoothstep(0.16, 0.30, height));
    c = mix(c, rose, 0.45 * smoothstep(0.50, 0.78, cloud) * low);
    c = mix(c, glow, 0.55 * smoothstep(0.46, 0.30, cloud) * low);

    //The sun: a soft, pale disc on the horizon
    c = mix(c, vec3(1.0, 0.965, 0.935), smoothstep(0.098, 0.066, fromSun));

    //Two rows of far hills with mist at the bottom
    float away = smoothstep(0.07, 0.42, abs(side));
    float back = 0.072 * away * clouds(vec2(side * 9.0 + 3.0, 1.0));
    float front = 0.046 * away * clouds(vec2(side * 14.0 + 40.0, 2.0));
    vec3 far = mix(petal, rose, 0.55);
    c = mix(c, mix(petal, far, smoothstep(0.0, 0.05, d.y)), smoothstep(back + 0.0015, back - 0.0015, d.y) * away);
    c = mix(c, mix(petal, rose, smoothstep(0.0, 0.035, d.y)), smoothstep(front + 0.0015, front - 0.0015, d.y) * away);

    //A little grain, so the soft colours don't show stripes
    c += (random(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = sRGBTransferEOTF(vec4(c, 1.0));
    //The sun is brighter than white, so its light shines through the serum
    gl_FragColor.rgb *= 1.0 + 1.1 * smoothstep(0.16, 0.0, fromSun);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const WATER = {
  name: "StillWater",
  uniforms: {
    tDiffuse: { value: null },        //the mirror picture, made by Reflector
    textureMatrix: { value: null },   //where to read the mirror picture
    color: { value: null },           //the water's own colour
    time: { value: 0 },
    floating: { value: [] },          //the pearls that touch the water: x, z, size
    ripple: { value: null },          //the rings of the serum drop, from drop.js
  },
  vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 vMirror;
    varying vec3 vWorld;
    void main() {
      vMirror = textureMatrix * vec4(position, 1.0);
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 color;
    uniform float time;
    uniform vec3 floating[5];
    varying vec4 vMirror;
    varying vec3 vWorld;
    ${NOISE}
    ${RIPPLE}
    void main() {
      vec2 p = vWorld.xz;
      //Slow, small waves move the mirror picture a little
      vec2 wave = vec2(noise(p * vec2(1.1, 2.4) + time * 0.10), noise(p * vec2(0.8, 3.2) - time * 0.12 + 9.0)) - 0.5;
      wave += 0.4 * (vec2(noise(p * vec2(2.7, 8.0) - time * 0.16), noise(p * vec2(2.2, 9.0) + time * 0.18 + 5.0)) - 0.5);
      //Small rings around each pearl
      for (int i = 0; i < 5; i++) {
        vec2 away = p - floating[i].xy;
        float gap = length(away) - floating[i].z * 0.8;
        wave += normalize(away) * sin(gap * 34.0 - time * 1.6) * exp(-abs(gap) * 5.0) * 0.5;
      }
      vec2 ring = rippleWave(p);
      wave += ring * 2.2;
      float near = 1.0 - smoothstep(6.0, 34.0, length(cameraPosition - vWorld));
      vec2 place = vMirror.xy / vMirror.w + wave * near * vec2(0.006, 0.022);
      place.y -= 0.002;   //stay just above the horizon of the mirror picture

      //A few samples one above the other give a soft, satin reflection
      vec3 mirror = vec3(0.0);
      for (int i = -2; i <= 2; i++) mirror += min(texture2D(tDiffuse, place + vec2(0.0, float(i) * 0.0035 * near)).rgb, 2.5);
      mirror /= 5.0;

      //Far water is a clear mirror. Near water shows more of its own colour
      vec3 toCamera = normalize(cameraPosition - vWorld);
      float shine = mix(0.55, 1.0, pow(1.0 - toCamera.y, 5.0));
      vec3 water = mix(color, mirror, shine);
      //Light on the ring: the side to the sun is bright, the other side is rose
      water += ring.y * mix(vec3(0.36, 0.52, 0.52), vec3(0.55, 0.52, 0.52), step(0.0, ring.y));
      gl_FragColor = vec4(water, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

//The sky mixes screen colours directly, so the hex values must stay as they are
function screenColour(hex) {
  return { value: new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace) };
}

function makeSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: {
      ice: screenColour(0xc9dae6),
      mist: screenColour(0xefe3dc),
      petal: screenColour(0xeed6d2),
      rose: screenColour(0xd4a29b),
      sand: screenColour(0xefd6c8),
      glow: screenColour(0xfdeee2),
      time: { value: 0 },
    },
  });
  return new THREE.Mesh(new THREE.SphereGeometry(60, 64, 48), material);
}

function makeWater(isPhone) {
  const size = isPhone ? 512 : 1024;   //the mirror picture is soft, so a phone can use a small one
  const water = new Reflector(new THREE.CircleGeometry(60, 96), {
    shader: WATER, color: 0xdcc8c4, textureWidth: size, textureHeight: size, multisample: isPhone ? 0 : 4, clipBias: 0.001,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.floating.value = PEARLS.filter(([, y]) => y < 0.2).map(([x, , z, size]) => new THREE.Vector3(x, z, size));
  return water;
}


/*---------- Light: a small studio that only the glass, metal and pearls can see ----------*/

function makeStudioLight(renderer) {
  const studio = new THREE.Scene();
  studio.add(makeSky());

  //Bright cards make clean white lines on the glass. Dark cards give the glass its edges
  const card = (colour, power, width, height, x, y, z) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.set(colour).multiplyScalar(power);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
  };
  card(0xffffff, 26, 1.7, 14, -12, 5, 7);
  card(0xfff1e8, 18, 0.9, 12, 11, 4, 9);
  card(0xffffff, 5, 12, 5, 0, 15, 4);
  card(0x6b4a55, 1, 6, 22, -15, 2, -3);
  card(0x6b4a55, 1, 6, 22, 15, 2, -3);
  card(0xe0cbc4, 1, 60, 60, 0, -9, 0);

  const generator = new THREE.PMREMGenerator(renderer);
  const light = generator.fromScene(studio, 0.01).texture;
  generator.dispose();
  return light;
}


/*---------- Bottle ----------*/

//Makes a closed shape from rings. "square" 2 is a circle, 5 is a square with round corners
function ringShape(rings, sides = 128) {
  const points = [], faces = [];
  rings.forEach(({ x: size, y, square }, row) => {
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const length = size / (Math.abs(cos) ** square + Math.abs(sin) ** square) ** (1 / square);
      points.push(cos * length, y, sin * length);
      if (row === 0) continue;
      const next = (i + 1) % sides, here = row * sides, below = here - sides;
      faces.push(below + i, here + i, here + next, below + i, here + next, below + next);
    }
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

//The side view of the bottle, drawn from the bottom to the top
function glassShape() {
  const line = new THREE.Path();
  line.moveTo(0.001, 0);
  line.lineTo(0.44, 0);
  line.quadraticCurveTo(0.56, 0, 0.56, 0.12);
  line.lineTo(0.56, 1.66);
  line.bezierCurveTo(0.56, 1.98, 0.25, 1.92, 0.25, 2.14);
  line.lineTo(0.25, 2.2);
  line.bezierCurveTo(0.31, 2.21, 0.31, 2.31, 0.25, 2.32);   //the lip of the open bottle
  line.bezierCurveTo(0.21, 2.32, 0.2, 2.3, 0.2, 2.24);
  return ringShape(line.getPoints(28).map((p) => ({
    x: p.x, y: p.y, square: THREE.MathUtils.lerp(4.5, 2, THREE.MathUtils.smoothstep(p.y, 1.6, 2.08)),
  })));
}

function baseShape() {
  const line = new THREE.Path();
  line.moveTo(0.001, 0.02);
  line.lineTo(0.44, 0.02);
  line.quadraticCurveTo(0.545, 0.02, 0.545, 0.12);
  line.lineTo(0.545, 0.265);
  line.lineTo(0.001, 0.265);
  return ringShape(line.getPoints(12).map((p) => ({ x: p.x, y: p.y, square: 4.5 })));
}

function serumShape() {
  const line = new THREE.Path();
  line.moveTo(0.001, 0.27);
  line.lineTo(0.45, 0.27);
  line.quadraticCurveTo(0.54, 0.27, 0.54, 0.36);
  line.lineTo(0.54, SERUM_TOP);
  for (const x of [0.42, 0.28, 0.14, 0.001]) line.lineTo(x, SERUM_TOP);   //extra rings, so the surface can bend
  return ringShape(line.getPoints(12).map((p) => ({ x: p.x, y: p.y, square: 4.5 })), 80);
}

//Moves the serum surface: small waves, plus a tilt when the bottle leans
function moveSerum(shape, seconds, tilt) {
  const points = shape.attributes.position;
  shape.userData.flat ??= points.array.slice();   //remember the still shape
  const flat = shape.userData.flat;
  for (let i = 0; i < points.count; i++) {
    const x = flat[i * 3], y = flat[i * 3 + 1], z = flat[i * 3 + 2];
    if (y < SERUM_TOP - 0.001) continue;          //only the surface moves
    const waves = Math.sin(x * 5 + seconds * 1.7) * 0.012 + Math.sin(z * 6 - seconds * 1.3) * 0.01;
    points.setY(i, y + waves + x * tilt.x + z * tilt.y);
  }
  points.needsUpdate = true;
  shape.computeVertexNormals();
}

//Tiny pearls that rise inside the serum in a slow spiral
function makeRisingPearls(amount = 26) {
  //They give a little light, because the serum in front of them makes everything darker
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, emissive: 0xfff0e6, emissiveIntensity: 5 });
  const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), material, amount);
  pearls.frustumCulled = false;
  const one = new THREE.Object3D();
  pearls.userData.move = (seconds) => {
    for (let i = 0; i < amount; i++) {
      const start = (i * 0.618) % 1;                               //spreads the pearls evenly
      const way = (start + seconds / (11 + (i % 5) * 2)) % 1;      //0 = bottom, 1 = surface
      const angle = i * 2.4 + way * 5;
      const away = 0.16 + 0.26 * ((i * 0.37) % 1);
      one.position.set(Math.cos(angle) * away, 0.33 + way * (SERUM_TOP - 0.4), Math.sin(angle) * away);
      //They grow at the bottom and disappear at the surface
      one.scale.setScalar((0.013 + 0.024 * ((i * 0.53) % 1)) * Math.min(1, way * 8, (1 - way) * 8) + 0.0001);
      one.updateMatrix();
      pearls.setMatrixAt(i, one.matrix);
    }
    pearls.instanceMatrix.needsUpdate = true;
  };
  return pearls;
}

function makeLabel() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#3A3340";
  pen.textAlign = "center";
  pen.font = "190px Marcellus, serif";
  pen.fillText("Fairmula", 512, 270);
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 8;
  return picture;
}

function makeBottle() {
  const bottle = new THREE.Group();
  const add = (shape, material, order = 0) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.renderOrder = order;
    bottle.add(mesh);
    return mesh;
  };

  //Clear glass: "transmission" lets us see and bend what is behind it
  const glass = glassShape();
  add(glass, new THREE.MeshPhysicalMaterial({
    transmission: 1, ior: 1.5, thickness: 0.35, roughness: 0.02, depthWrite: false,
    attenuationColor: new THREE.Color(0xd5e4f0), attenuationDistance: 1.6,
  }), 1);

  //The thick bottom of the bottle looks a little ice blue
  const base = baseShape();
  add(base, new THREE.MeshPhysicalMaterial({
    transmission: 1, ior: 1.5, thickness: 0.7, roughness: 0.02,
    attenuationColor: new THREE.Color(0xcfe0ee), attenuationDistance: 0.9,
  }), 2);

  //The serum: also see-through, with a soft rose colour
  const serum = serumShape();
  add(serum, new THREE.MeshPhysicalMaterial({
    transmission: 1, ior: 1.36, thickness: 1.0, roughness: 0.03,
    attenuationColor: new THREE.Color(0xebc2c2), attenuationDistance: 1.0,
  }), 2);
  add(base, glassEdge(0x7f9bb5, 0x7f9bb5, 0.45), 3);
  add(serum, glassEdge(0xa8435c, 0xa8435c, 0.6), 3);
  add(glass, glassEdge(0x84706b, 0x84706b, 0.5), 4);

  //The name is printed on the front and on the back
  const picture = makeLabel();
  const labels = [0, Math.PI].map((side) => {
    const label = add(new THREE.PlaneGeometry(0.84, 0.42),
      new THREE.MeshBasicMaterial({ map: picture, transparent: true, toneMapped: false }), 5);
    label.rotation.y = side;
    label.position.set(0, 0.95, 0.566 * Math.cos(side));
    return label;
  });

  const rising = makeRisingPearls();
  bottle.add(rising);
  bottle.userData.moveInside = (seconds, tilt) => {
    rising.userData.move(seconds);
    moveSerum(serum, seconds, tilt);
  };

  //A label fades out when we look at it from the side
  bottle.userData.fadeLabels = (angle) => labels.forEach((label, i) => {
    label.material.opacity = THREE.MathUtils.clamp(Math.cos(angle + i * Math.PI) * 4 - 0.6, 0, 1);
  });
  return bottle;
}


/*---------- Pearls ----------*/

//x, height above the water, z (minus = far away), size
const PEARLS = [
  [-1.28, 0.10, 0.9, 0.17],
  [-1.22, 2.12, -0.4, 0.095],
  [1.12, 0.07, 0.2, 0.12],
  [1.42, 0.13, 1.5, 0.21],
  [1.12, 2.72, -0.6, 0.065],
  [-2.05, 0.06, -2.2, 0.13],
  [2.3, 0.05, -3.0, 0.12],
];

function makePearls() {
  //A rose centre and an ice blue edge, like real mother-of-pearl
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xf0e0d6, roughness: 0.2, ior: 2.2, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color(0xe4f0f4),
  });
  const ball = new THREE.SphereGeometry(1, 48, 32);
  return PEARLS.map(([x, y, z, size]) => {
    const pearl = new THREE.Mesh(ball, material);
    pearl.position.set(x, y, z);
    pearl.scale.setScalar(size);
    pearl.userData.height = y;
    pearl.userData.circles = y > 1;   //the high pearls circle the bottle and the dropper
    return pearl;
  });
}


/*---------- Everything together ----------*/

//isPhone = true makes the picture easier to draw
export async function createScene(canvas, isPhone = false) {
  //The label needs the Marcellus font
  await document.fonts.load("190px Marcellus");

  //This throws an error on computers without a real graphics chip. hero.js then keeps the still picture
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, failIfMajorPerformanceCaveat: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.transmissionResolutionScale = isPhone ? 0.5 : 0.75;   //sharpness of what we see through the glass

  //Short breaks, so the page can react to a tap while we build the scene
  const breathe = () => new Promise((ready) => setTimeout(ready));

  const scene = new THREE.Scene();
  scene.environment = makeStudioLight(renderer);
  await breathe();
  scene.background = new THREE.Color(0xe3bdb6);

  const sky = makeSky();
  const water = makeWater(isPhone);
  const bottle = makeBottle();
  bottle.position.set(BOTTLE_PLACE[0], 0, BOTTLE_PLACE[1]);
  const pearls = makePearls();
  const drop = createDrop();
  drop.object.position.set(DROPPER_PLACE[0], 0, DROPPER_PLACE[1]);
  drop.ripple.set(DROPPER_PLACE[0], DROPPER_PLACE[1], 0, 0);
  water.material.uniforms.ripple.value = drop.ripple;
  scene.add(sky, water, bottle, drop.object, ...pearls);
  await breathe();

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);

  //Draw the mirror picture once for each frame, before the scene
  const drawMirror = water.onBeforeRender;
  water.onBeforeRender = () => {};

  //The bottle leans a little to the mouse. "lean" moves slowly to "mouse", so it feels soft
  const mouse = new THREE.Vector2();
  const lean = new THREE.Vector2();
  //The serum follows the bottle too late and swings a little, like real liquid
  const tilt = new THREE.Vector2();
  const swing = new THREE.Vector2();

  function resize(width, height, pixelRatio) {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    const tall = width < height;
    camera.aspect = width / height;
    camera.position.set(0, tall ? 0.95 : 0.85, tall ? 15 : 12.4);
    //Move the picture up or down without tilting the bottle
    const horizon = tall ? 0.64 : 0.6;
    camera.setViewOffset(width, height, 0, (0.5 - horizon) * height, width, height);
    camera.updateProjectionMatrix();
  }

  function draw(seconds, delta) {
    const before = lean.clone();
    lean.lerp(mouse, 1 - Math.exp(-3 * delta));
    swing.addScaledVector(lean.clone().sub(before), 0.9);   //a push from the bottle
    swing.addScaledVector(tilt, -22 * delta).multiplyScalar(Math.exp(-1.6 * delta));   //back to level, slower and slower
    tilt.addScaledVector(swing, delta).clampLength(0, 0.16);
    bottle.position.y = FLOAT_HEIGHT + Math.sin(seconds * 0.7) * 0.03;
    const angle = -0.3 + (seconds / TURN_SECONDS) * Math.PI * 2 + lean.x * 0.25;
    bottle.rotation.set(lean.y * 0.06, angle, -lean.x * 0.05);
    bottle.userData.fadeLabels(angle);
    //The bottle turns, but the swing must stay on the side of the mouse
    bottle.userData.moveInside(seconds, tilt.clone().rotateAround(new THREE.Vector2(), angle));
    pearls.forEach((pearl, i) => {
      pearl.position.y = pearl.userData.height + Math.sin(seconds * 0.6 + i * 1.7) * 0.02;
      if (!pearl.userData.circles) return;
      const [x, , z] = PEARLS[i];
      const turn = Math.atan2(z, x) - (seconds / ORBIT_SECONDS) * Math.PI * 2;
      pearl.position.x = Math.cos(turn) * Math.hypot(x, z);
      pearl.position.z = Math.sin(turn) * Math.hypot(x, z);
    });
    sky.material.uniforms.time.value = seconds;
    water.material.uniforms.time.value = seconds;

    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    drawMirror.call(water, renderer, scene, camera);
    renderer.render(scene, camera);
  }

  //Prepare all materials in the background first, so the page doesn't freeze for so long
  await renderer.compileAsync(scene, camera);
  return { resize, draw, mouse, renderer, drop };
}
