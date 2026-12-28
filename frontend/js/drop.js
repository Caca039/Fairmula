//One slow serum drop: the glass dropper, the drop and the ripples on the water.
//GSAP plans WHEN things move. Three.js draws HOW they look.
//This file doesn't need the home page, so other pages can use the same drop.
//
//How to use it:
//  const drop = createDrop();
//  scene.add(drop.object);              the water must be at height 0
//  drop.start();                        still water, and the first drop starts to form
//  drop.fallAt(x, z, size);             one drop falls at another place. The dropper waits for it
//  drop.onSplash = (x, z) => { ... };   runs when a drop touches the water
//  drop.update(delta);                  call this for every picture. Don't call it = pause
//The water needs RIPPLES in its program and drop.ripples.uniforms in its list of numbers.
import * as THREE from "three";
import { gsap } from "../vendor/gsap/gsap-core.js";

const DROP_SIZE = 0.135;     //radius of the full drop
const TIP_SIZE = 0.04;       //radius of the dropper at the bottom
const LONGEST = 0.46;        //how far the drop hangs down before it lets go

//One round takes 6 seconds. It starts when a drop touches the water
const ROUND = 6;
const SINK = 0.28;           //0 to 0.28: the old drop melts into the water
const FORM = 1.2;            //1.2: a new drop starts to grow
const STRETCH = 4.2;         //4.2: it is heavy now and stretches
const LET_GO = 5.4;          //5.4: it falls. At 6 it touches the water
const RING_TIME = 4.4;       //so long we see the ripples of a drop


/*---------- Shape ----------*/

const ROWS = 32, SIDES = 32;

//A closed round shape. moveDrop() gives the points their real places
function emptyShape() {
  const faces = [];
  for (let row = 1; row <= ROWS; row++) {
    for (let i = 0; i < SIDES; i++) {
      const next = (i + 1) % SIDES, here = row * SIDES, above = here - SIDES;
      faces.push(here + i, above + i, above + next, here + i, above + next, here + next);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ROWS + 1) * SIDES * 3), 3));
  shape.setIndex(faces);
  return shape;
}

//Draws the side line of the drop from top to bottom and turns it around.
//size = radius, up = space from the middle to the top, tail = how pointed the top is,
//neck = radius of the thin thread to the dropper (0 = the drop is free)
function moveDrop(shape, { size, up, tail, neck }) {
  const points = shape.attributes.position;
  for (let row = 0; row <= ROWS; row++) {
    const turn = (row / ROWS) * Math.PI;
    const cos = Math.cos(turn);
    const y = cos > 0 ? cos * up : cos * size;
    let radius = size * Math.sin(turn) * Math.sin(turn / 2) ** tail;
    if (neck > 0 && cos > 0) {
      const thread = (neck + (TIP_SIZE - neck) * cos ** 10) * Math.min(1, cos * 3);
      radius = Math.hypot(radius, thread);
    }
    for (let i = 0; i < SIDES; i++) {
      const side = (i / SIDES) * Math.PI * 2;
      points.setXYZ(row * SIDES + i, Math.cos(side) * radius, y, Math.sin(side) * radius);
    }
  }
  points.needsUpdate = true;
  shape.computeVertexNormals();
}

//Round parts are made by turning a line around
function roundShape(points, sides = 64) {
  return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), sides);
}


/*---------- Look ----------*/

//Glass shows a colour where it curves away from us: one colour on the left, one on the right.
//sparkle adds two light spots, like a window that shines on a drop. top = 0: no colour on a flat surface on top
export function glassEdge(left, right, strength, { thin = 2.2, sparkle = 0, top = 1 } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      left: { value: new THREE.Color(left) }, right: { value: new THREE.Color(right) },
      strength: { value: strength }, thin: { value: thin }, sparkle: { value: sparkle }, top: { value: top },
    },
    vertexShader: `
      varying vec3 vNormal, vToCamera;
      void main() {
        vec4 place = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vToCamera = -place.xyz;
        gl_Position = projectionMatrix * place;
      }`,
    fragmentShader: `
      uniform vec3 left, right;
      uniform float strength, thin, sparkle, top;
      varying vec3 vNormal, vToCamera;
      void main() {
        vec3 n = normalize(vNormal);
        float facing = abs(dot(n, normalize(vToCamera)));
        vec4 rim = vec4(mix(left, right, smoothstep(-0.7, 0.7, n.x)), strength * pow(1.0 - facing, thin));
        rim.a *= mix(top, 1.0, smoothstep(0.95, 0.6, abs(n.y)));
        float spot = smoothstep(0.93, 0.97, dot(n, normalize(vec3(-0.5, 0.42, 0.76))));
        float glow = 0.6 * smoothstep(0.72, 1.0, dot(n, normalize(vec3(0.45, -0.6, 0.66))));
        gl_FragColor = mix(rim, vec4(1.0), sparkle * max(spot, glow));
        #include <colorspace_fragment>
      }`,
  });
}

function serumMaterial(colour, distance, thickness) {
  return new THREE.MeshPhysicalMaterial({
    transmission: 1, ior: 1.4, thickness, roughness: 0.02,
    attenuationColor: new THREE.Color(colour), attenuationDistance: distance,
  });
}

//The dropper: glass tube with serum, metal cap and rubber top. Its tip is at height 0
function makeDropper() {
  const dropper = new THREE.Group();
  const add = (shape, material, order = 0) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.renderOrder = order;
    dropper.add(mesh);
  };
  const glass = roundShape([[TIP_SIZE * 0.7, 0], [TIP_SIZE, 0.012], [TIP_SIZE + 0.006, 0.14], [0.066, 0.27], [0.088, 0.4], [0.092, 0.5], [0.092, 1.6]]);
  add(glass, new THREE.MeshPhysicalMaterial({
    transmission: 1, ior: 1.5, thickness: 0.12, roughness: 0.02, depthWrite: false,
    attenuationColor: new THREE.Color(0xd5e4f0), attenuationDistance: 1.6,
  }), 1);
  const serum = roundShape([[0, 0.004], [TIP_SIZE * 0.72, 0.012], [TIP_SIZE * 0.8, 0.14], [0.048, 0.27], [0.066, 0.4], [0.07, 0.5], [0.07, 0.98], [0.055, 1.0], [0, 1.0]]);
  add(serum, serumMaterial(0xe9b4ba, 0.22, 0.14), 2);
  add(serum, glassEdge(0xa8435c, 0xa8435c, 0.35), 3);
  add(glass, glassEdge(0x9c7f7c, 0x7f9bb5, 0.75, { thin: 1.6 }), 4);

  add(roundShape([[0, 1.5], [0.30, 1.5], [0.31, 1.51], [0.31, 1.80], [0.30, 1.815], [0.2, 1.82], [0, 1.82]], 96),
    new THREE.MeshStandardMaterial({ color: 0xe6c9bf, metalness: 1, roughness: 0.18 }));
  const rubber = new THREE.Path();
  rubber.moveTo(0.19, 1.80);
  rubber.lineTo(0.19, 1.90);
  rubber.bezierCurveTo(0.19, 2.00, 0.155, 2.02, 0.155, 2.14);
  rubber.lineTo(0.155, 2.32);
  rubber.bezierCurveTo(0.155, 2.45, 0.10, 2.49, 0.001, 2.49);
  add(new THREE.LatheGeometry(rubber.getPoints(24), 64),
    new THREE.MeshPhysicalMaterial({ color: 0xf8f0ea, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 }));
  return dropper;
}


/*---------- Ripples ----------*/

const RIPPLE_AMOUNT = 16;    //so many ripples can be on the water at the same time

//A small part for the program that draws the water. It adds all ripples together.
//ripples.xy = place, ripples.z = how far the first ring is, ripples.w = strength
export const RIPPLES = `
  uniform vec4 ripples[${RIPPLE_AMOUNT}];
  uniform float rippleSizes[${RIPPLE_AMOUNT}];
  vec2 rippleWave(vec2 p) {
    vec2 sum = vec2(0.0);
    for (int i = 0; i < ${RIPPLE_AMOUNT}; i++) {
      if (ripples[i].w < 0.001) continue;
      vec2 away = (p - ripples[i].xy) / rippleSizes[i];
      float gap = length(away);
      float behind = ripples[i].z - gap;   //0 = first ring, more = the rings after it
      if (behind <= 0.0) continue;
      float rings = sin(behind * 7.5) * smoothstep(0.0, 0.3, behind) * exp(-behind * 0.9);
      sum += away / max(gap, 0.001) * rings * ripples[i].w / (1.0 + gap * 0.3);
    }
    return sum;
  }`;

function createRipples() {
  const places = Array.from({ length: RIPPLE_AMOUNT }, () => new THREE.Vector4());
  const sizes = places.map(() => 1);
  const plans = places.map(() => null);      //age, life, power and reach of every ripple. null = free

  function show(i) {
    const { age, life, power, reach } = plans[i];
    const done = Math.min(age / life, 1);
    places[i].z = 0.1 + (reach - 0.1) * (1 - (1 - done) ** 3);        //fast, then slower
    places[i].w = power * (1 + Math.cos(done * Math.PI)) / 2;         //slowly weaker
    if (done === 1) plans[i] = null;
  }
  return {
    uniforms: { ripples: { value: places }, rippleSizes: { value: sizes } },
    add(x, z, { size = 1, power = 1, reach = 8, life = RING_TIME, age = 0 } = {}) {
      //Use the weakest one again. Most of the time it is a free one
      const i = places.reduce((best, place, now) => (place.w < places[best].w ? now : best), 0);
      places[i].set(x, z, 0, 0);
      sizes[i] = size;
      plans[i] = { age, life, power, reach };
      show(i);
    },
    update(delta) {
      plans.forEach((plan, i) => {
        if (!plan) return;
        plan.age += delta;
        show(i);
      });
    },
    clear() {
      plans.fill(null);
      for (const place of places) place.w = 0;
    },
  };
}


/*---------- Movement ----------*/

export function createDrop({ tipHeight = 1.05 } = {}) {
  const object = new THREE.Group();
  const dropper = makeDropper();
  dropper.position.y = tipHeight;
  object.add(dropper);

  const inside = serumMaterial(0xf0b9c1, 0.34, 0.2);
  const outside = glassEdge(0xb9526d, 0x7fabcb, 1, { thin: 1.5, sparkle: 0.95 });
  function makeDrop() {
    const drop = new THREE.Group();
    drop.userData.shape = emptyShape();
    [inside, outside].forEach((material, i) => {
      const mesh = new THREE.Mesh(drop.userData.shape, material);
      mesh.renderOrder = 5 + i;
      mesh.frustumCulled = false;      //the shape changes, so Three.js can't know its size
      drop.add(mesh);
    });
    drop.visible = false;
    object.add(drop);
    return drop;
  }
  const drop = makeDrop();             //the drop of the dropper
  const extra = makeDrop();            //the drop that falls at another place, for example after a click
  const ripples = createRipples();
  const mix = THREE.MathUtils.lerp;    //mix(a, b, 0) = a, mix(a, b, 1) = b
  const touch = DROP_SIZE * 0.8;       //height of the middle of the drop when it touches the water

  //A drop falls into the water and becomes flat. sink goes from 0 to 1
  function sinkIn(one, sink, size = 1) {
    one.position.y = mix(touch, -DROP_SIZE * 1.2, sink) * size;
    one.scale.set(1 + sink * 0.5, 1 - sink * 0.4, 1 + sink * 0.5).multiplyScalar(size);
  }

  /*The drop of the dropper. GSAP changes these numbers from 0 to 1*/
  const now = { sink: 0, grow: 0, stretch: 0, fall: 0, gather: 0 };
  let pulledBack = 0;                  //1 = the dropper took its drop back, because another drop falls
  const moves = gsap.timeline({ paused: true, repeat: -1, defaults: { ease: "none" } })
    .fromTo(now, { sink: 0 }, { sink: 1, duration: SINK }, 0)
    .fromTo(now, { grow: 0 }, { grow: 1, duration: STRETCH - FORM, ease: "power2.out" }, FORM)      //fast, then slower
    .fromTo(now, { stretch: 0 }, { stretch: 1, duration: LET_GO - STRETCH, ease: "power2.in" }, STRETCH)   //slow, then faster
    .fromTo(now, { fall: 0 }, { fall: 1, duration: ROUND - LET_GO, ease: "power2.in" }, LET_GO)
    .fromTo(now, { gather: 0 }, { gather: 1, duration: 0.4, ease: "power2.out" }, LET_GO);
  const isInTheAir = () => moves.time() >= LET_GO || moves.time() < SINK;

  function showDrop() {
    const time = moves.time();
    const hangs = time >= FORM && time < LET_GO;
    drop.visible = (hangs && pulledBack < 1) || isInTheAir();
    if (!drop.visible) return;

    drop.scale.set(1, 1, 1);
    if (hangs) {
      const here = 1 - pulledBack * pulledBack * (3 - 2 * pulledBack);     //goes softly from 1 to 0
      const grow = now.grow * here, stretch = now.stretch * here;
      const up = mix(0.01, 0.17, grow) + (LONGEST - 0.17) * stretch;
      moveDrop(drop.userData.shape, {
        size: mix(TIP_SIZE, DROP_SIZE, grow), up,
        tail: mix(0.2, 1.3, stretch), neck: mix(TIP_SIZE, 0.007, stretch),
      });
      drop.position.y = tipHeight - up;
      return;
    }
    //Free: the pointed top goes back and the drop becomes round
    const gather = time < SINK ? 1 : now.gather;
    moveDrop(drop.userData.shape, { size: DROP_SIZE, up: mix(LONGEST, DROP_SIZE * 1.12, gather), tail: mix(1.3, 0.12, gather), neck: 0 });
    if (time < SINK) sinkIn(drop, now.sink);
    else drop.position.y = mix(tipHeight - LONGEST, touch, now.fall);
  }

  /*The extra drop. It grows in the air, falls and sinks*/
  const extraNow = { grow: 0, fall: 0, sink: 0 };
  let place = null;                    //where the extra drop falls: { x, z, size }
  let nextPlace = null;                //a place that still waits
  const extraMoves = gsap.timeline({ paused: true, defaults: { ease: "none" } })
    .fromTo(extraNow, { grow: 0 }, { grow: 1, duration: 0.55, ease: "power2.out" }, 0)
    .fromTo(extraNow, { fall: 0 }, { fall: 1, duration: 0.8, ease: "power2.in" }, 0.25)
    .add(() => splash(place), 1.05)
    .fromTo(extraNow, { sink: 0 }, { sink: 1, duration: SINK }, 1.05);

  function showExtra() {
    const { grow, fall, sink } = extraNow;
    const { size } = place;
    if (sink > 0) return sinkIn(extra, sink, size);
    moveDrop(extra.userData.shape, { size: DROP_SIZE, up: mix(0.34, DROP_SIZE * 1.12, fall), tail: mix(1.3, 0.12, fall), neck: 0 });
    extra.position.y = mix(1.05, touch, fall) * size;
    extra.scale.setScalar(Math.max(grow, 0.001) * size);
  }

  //Only one drop falls at a time. So the dropper pulls its drop back and waits
  function moveExtra(delta) {
    if (!extra.visible) {
      if (!nextPlace || isInTheAir()) return false;
      place = nextPlace;
      nextPlace = null;
      extra.position.set(place.x - object.position.x, 0, place.z - object.position.z);
      extra.visible = true;
      extraMoves.time(0, true);
    }
    pulledBack = Math.min(pulledBack + delta * 2.2, 1);
    extraMoves.time(extraMoves.time() + delta);
    showExtra();
    if (extraMoves.time() >= extraMoves.duration()) {
      extra.visible = false;
      pulledBack = 0;
      moves.totalTime(SINK, true);     //the dropper starts a new round
    }
    return true;
  }

  function splash({ x, z, size }) {
    ripples.add(x, z, { size });
    result.onSplash(x, z);
  }

  const result = {
    object,
    ripples,
    onSplash: () => {},
    //The beginning: nothing hangs on the dropper and the water is still
    start() { ripples.clear(); moves.totalTime(FORM, true); showDrop(); },
    //Go to a moment in the round, for example 4.2 = the drop is full
    jumpTo(second) {
      ripples.clear();
      ripples.add(object.position.x, object.position.z, { age: second });
      moves.totalTime(second, true);
      showDrop();
    },
    //If a drop is already falling, this one waits. A newer click takes its place
    fallAt(x, z, size = 1) { nextPlace = { x, z, size }; },
    update(delta) {
      ripples.update(delta);
      if (!moveExtra(delta)) moves.totalTime(moves.totalTime() + delta);
      showDrop();
    },
  };
  moves.eventCallback("onRepeat", () => splash({ x: object.position.x, z: object.position.z, size: 1 }));
  result.jumpTo(STRETCH);
  return result;
}
