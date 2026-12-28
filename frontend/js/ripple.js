//The soft rings on the water that follow the mouse. They bend the water behind the page, never the text.
//
//Credit: the idea and the formulas come from RippleDistortion by React Bits (https://reactbits.dev),
//Copyright (c) 2026 David Haz, MIT + Commons Clause License, see vendor/react-bits/LICENSE.md.
//I rebuilt it for this page with plain JavaScript and Three.js.
//
//How it works:
//  1. The mouse sets down round stamps with rings inside. They grow and get weaker (createRipples)
//  2. All stamps are drawn into a small hidden picture, the ripple map (createRippleMap)
//  3. The program of the water reads the map and takes its colour from a shifted place (RIPPLE)
import * as THREE from "three";

//Change the look here
const BRUSH_SIZE = 150;    //size of a ripple in pixels
const STRENGTH = 0.12;     //how far the water bends. 0.12 = 12% of the screen height
const RINGS = 4;           //rings inside one ripple
const SWIRL = 0.5;         //how much the water also turns. 0 = not at all
const SPREAD = 5;          //so many times bigger is a ripple at the end
const FADE = 3;            //seconds until a ripple is gone
const SPACING = 70;        //pixels between two ripples of the mouse. Less = the rings run into each other
const LIGHT = 0.6;         //the soft white light on the rings. 0 = no light, 1 = white
const DROP_POWER = 2;      //a serum drop or a tap makes a bigger ripple than the mouse

const MOST = 100;          //so many ripples can be on the water at the same time
const START = 1.5;         //a new ripple is 1.5 brushes wide
const GROWTH = 0.8;        //how fast a ripple grows
const MAP_SIZE = 0.4;      //the map is small, because the rings are soft. That saves work


/*---------- 1. The list of ripples ----------*/

//x and y are pixels on the page, so the ripples stay on their water when the page scrolls
export function createRipples() {
  const list = Array.from({ length: MOST }, () => ({ x: 0, y: 0, flat: 1, scale: 0, goal: 0, power: 0 }));
  let next = 0;
  let last = null;       //where the mouse made its last ripple

  //flat = height of the ring compared with its width. 1 = round, 0.2 = seen from the side
  function add(x, y, flat, size = 1) {
    Object.assign(list[next], { x, y, flat, scale: START * size, goal: START * size * SPREAD, power: 1 });
    next = (next + 1) % MOST;      //the oldest ripple makes place for a new one
  }
  return {
    list,
    follow(x, y, flat) {
      if (last && Math.hypot(x - last.x, y - last.y) < SPACING) return;
      add(x, y, flat);
      last = { x, y };
    },
    splash(x, y, flat) { add(x, y, flat, DROP_POWER); },
    update(delta) {
      for (const ripple of list) {
        if (ripple.power === 0) continue;
        ripple.scale += (ripple.goal - ripple.scale) * (1 - Math.exp(-GROWTH * delta));      //fast, then slower
        ripple.power *= Math.exp(-delta * Math.log(500) / FADE);                             //slowly weaker
        if (ripple.power < 0.002) ripple.power = 0;                                          //1/500 is gone
      }
    },
  };
}


/*---------- 2. The ripple map ----------*/

const STAMP_VERTEX = `
  attribute vec4 place;      //middle x and y, half width and half height
  attribute float power;
  varying vec2 vPoint;
  varying float vPower;
  void main() {
    vPoint = position.xy;
    vPower = power;
    gl_Position = vec4(place.xy + position.xy * place.zw, 0.0, 1.0);
  }`;

//One stamp: strong in the middle, nothing at the edge, with waves between them
const STAMP_FRAGMENT = `
  varying vec2 vPoint;
  varying float vPower;
  void main() {
    float r = dot(vPoint, vPoint);
    if (r > 1.0) discard;
    float brush = (exp(-r * 5.0) - 0.0067) / 0.9933;
    brush *= 0.55 + 0.45 * cos(sqrt(r) * 6.2832 * ${RINGS.toFixed(1)});
    gl_FragColor = vec4(brush * vPower);
  }`;

//The page has two canvases (the bottle and the background). Each one needs its own map of the same ripples
export function createRippleMap(renderer, ripples) {
  const map = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
  const uniforms = { rippleMap: { value: map.texture }, rippleStep: { value: new THREE.Vector2(1, 1) } };

  //One square, drawn many times: once for every ripple
  const square = new THREE.InstancedBufferGeometry();
  square.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  square.setIndex([0, 1, 2, 0, 2, 3]);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const power = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(THREE.DynamicDrawUsage);
  square.setAttribute("place", place);
  square.setAttribute("power", power);
  const stamps = new THREE.Mesh(square, new THREE.ShaderMaterial({
    vertexShader: STAMP_VERTEX, fragmentShader: STAMP_FRAGMENT, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,      //all stamps add up
  }));
  stamps.frustumCulled = false;
  const scene = new THREE.Scene().add(stamps);
  const camera = new THREE.Camera();
  let isEmpty = false;

  return {
    uniforms,
    //width and height = size of the canvas in pixels, top = where the canvas starts on the page
    draw(width, height, top) {
      let amount = 0;
      for (const { x, y, flat, scale, power: strong } of ripples.list) {
        const half = scale * BRUSH_SIZE / 2;
        const onCanvas = y - top + half * flat > 0 && y - top - half * flat < height;
        if (strong === 0 || !onCanvas) continue;
        //From pixels to the numbers of the graphics chip: -1 = left or bottom, 1 = right or top
        place.setXYZW(amount, x / width * 2 - 1, 1 - (y - top) / height * 2, half / width * 2, half * flat / height * 2);
        power.setX(amount, strong);
        amount += 1;
      }
      if (amount === 0 && isEmpty) return;      //still water: nothing to do
      isEmpty = amount === 0;
      square.instanceCount = amount;
      place.needsUpdate = power.needsUpdate = true;

      map.setSize(Math.ceil(width * MAP_SIZE), Math.ceil(height * MAP_SIZE));
      uniforms.rippleStep.value.set(3 / width, 3 / height);
      renderer.setRenderTarget(map);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    },
  };
}


/*---------- 3. The part for the programs that draw water ----------*/

//place = a point of the canvas: (0, 0) is left bottom, (1, 1) is right top
export const RIPPLE = `
  uniform sampler2D rippleMap;
  uniform vec2 rippleStep;       //3 pixels
  float rippleAt(vec2 place) { return 1.0 - exp(-texture2D(rippleMap, place).r); }   //never more than 1

  //How far the water bends here. 1 = the height of the canvas
  vec2 rippleBend(vec2 place) {
    float amount = rippleAt(place);
    float turn = amount * ${(SWIRL * 6.2832).toFixed(4)};
    return vec2(sin(turn), cos(turn)) * amount * ${STRENGTH.toFixed(4)};
  }
  //White light on the side of a ring that looks to the light (left, top)
  float rippleLight(vec2 place) {
    vec2 slope = vec2(rippleAt(place - vec2(rippleStep.x, 0.0)) - rippleAt(place + vec2(rippleStep.x, 0.0)),
                      rippleAt(place - vec2(0.0, rippleStep.y)) - rippleAt(place + vec2(0.0, rippleStep.y)));
    float steep = max(dot(slope, vec2(-0.53, 0.85)), 0.0);
    return steep / (steep + 0.08) * ${LIGHT.toFixed(4)};      //big, flat rings also get some light
  }`;
