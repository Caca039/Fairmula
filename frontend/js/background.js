//Draws the one background behind the whole page: sunset, water surface and the clear water below it.
//home.js says where the water surface is on the screen. That number comes from the scroll position,
//so the picture also runs backwards when the visitor scrolls up.
import * as THREE from "three";
import { NOISE, SUNSET, sunsetColours, screenColour } from "./sky.js";
import { createRippleMap, RIPPLE } from "./ripple.js";

const AMOUNT = 16;       //pearls and bubbles together
const PEARL_EVERY = 4;   //every 4th one is a pearl

//This small program runs on the graphics chip. It works out the colour of every point of the screen.
//p.x = 0 is the middle, p.y = 0 is the top and p.y = 1 is the bottom of the screen
const FRAGMENT = `
  uniform vec2 screen;          //size in pixels
  uniform float time;
  uniform float surface;        //where the water surface is: 0 = top, 1 = bottom of the screen
  uniform float clearing;       //how fast the rose changes to ice blue below the surface
  uniform float horizon;        //where the horizon is
  uniform float view;           //how much we see: the same as the camera of the 3D bottle
  uniform vec2 eye;             //height and place of that camera
  uniform vec3 waterColour, pink, paleRose, pearlWhite, iceBlue, deepBlue;
  uniform vec4 floating[${AMOUNT}];   //pearls and bubbles: x, y, size (minus = bubble), strength
  ${NOISE}
  ${SUNSET}
  ${RIPPLE}

  //Above the surface: the sky, or the sky in the mirror of the still water
  vec3 aboveWater(vec2 p) {
    vec3 d = normalize(vec3(p.x * view, (horizon - p.y) * view, -1.0));
    bool isWater = d.y < 0.0;

    //The same slow waves as in scene.js, so both waters look like one
    float down = abs(d.y);
    vec2 place = d.xz * eye.x / max(down, 0.002) + vec2(0.0, eye.y);
    vec2 wave = vec2(noise(place * vec2(1.1, 2.4) + time * 0.10), noise(place * vec2(0.8, 3.2) - time * 0.12 + 9.0)) - 0.5;
    wave += 0.4 * (vec2(noise(place * vec2(2.7, 8.0) - time * 0.16), noise(place * vec2(2.2, 9.0) + time * 0.18 + 5.0)) - 0.5);
    float near = 1.0 - smoothstep(6.0, 34.0, eye.x / max(down, 0.002));
    vec3 look = vec3(d.x, down, d.z);
    if (isWater) look.xy += wave * near * vec2(0.005, 0.0102);

    vec3 c = sRGBTransferEOTF(vec4(sunset(look, time), 1.0)).rgb * sunPower(look);
    if (isWater) c = mix(waterColour, c, mix(0.55, 1.0, pow(1.0 - down, 5.0)));
    c = sRGBTransferOETF(vec4(toneMapping(c), 1.0)).rgb;
    //Water close to us is pink
    if (isWater) c = mix(c, pink + wave.y * 0.05, smoothstep(0.10, 0.30, down));
    return c;
  }

  //Below the surface: pale rose, then ice blue. White between them, because rose and blue mix to purple
  vec3 belowWater(vec2 p, float depth) {
    float d = max(depth, 0.0) * clearing;
    vec3 c = mix(pink, paleRose, smoothstep(0.0, 0.30, d));
    c = mix(c, pearlWhite, smoothstep(0.25, 0.80, d));
    c = mix(c, iceBlue, smoothstep(0.65, 1.35, d));
    c = mix(c, deepBlue, 0.85 * smoothstep(1.2, 2.2, d));

    //Wide, soft rays of light from above. They move slowly
    vec2 fromLight = p - vec2(-0.25, -0.9);
    float angle = fromLight.x / fromLight.y;
    float rays = noise(vec2(angle * 4.5 + time * 0.04, time * 0.07)) * 0.65
               + noise(vec2(angle * 11.0 - time * 0.06, time * 0.05 + 5.0)) * 0.35;
    float light = 0.60 * smoothstep(0.35, 0.95, rays) * exp(-p.y * 0.9);
    //A moving net of light, like on the floor of a swimming pool. We bend a grid of lines three times
    vec2 net = p * vec2(5.0, 9.0);
    for (int i = 0; i < 3; i++) net += 0.7 * sin(net.yx * 1.3 + vec2(time * 0.22, -time * 0.17) + float(i) * 1.9);
    float lines = pow(1.0 - min(abs(sin(net.x)), abs(sin(net.y))), 5.0);
    light += 0.30 * lines * exp(-max(depth, 0.0) * 0.9) * (0.4 + rays);
    return mix(c, vec3(1.0), light * smoothstep(0.0, 0.25, depth));
  }

  //The water line is never straight: two long waves and a random part. "number" makes every layer different
  float waves(float x, float number) {
    return sin(x * 2.3 + time * 0.32 + number * 2.1) * 0.020
         + sin(x * 5.1 - time * 0.25 + number * 4.0) * 0.009
         + (noise(vec2(x * 1.7 + number * 9.0, time * 0.10 + number)) - 0.5) * 0.07;
  }

  vec3 addFloating(vec3 c, vec2 p, float depth) {
    for (int i = 0; i < ${AMOUNT}; i++) {
      vec4 one = floating[i];
      float size = abs(one.z);
      vec2 q = (p - one.xy) / size;
      float away = length(q);
      if (away > 1.2) continue;
      //Far ones are weaker and have a softer edge
      float edge = 0.05 + 0.25 * (1.0 - one.w);
      float shape = (1.0 - smoothstep(1.0 - edge, 1.0 + edge * 0.5, away)) * one.w * smoothstep(0.02, 0.12, depth);
      float spot = smoothstep(0.34, 0.05, length(q - vec2(-0.34, -0.38)));
      if (one.z > 0.0) {
        float shade = smoothstep(-0.5, 1.1, dot(q, vec2(0.45, 0.8)));
        vec3 pearl = mix(vec3(0.985, 0.95, 0.925), vec3(0.90, 0.79, 0.765), shade);
        pearl = mix(pearl, vec3(0.92, 0.95, 0.97), smoothstep(0.72, 1.0, away) * 0.75);
        c = mix(c, mix(pearl, vec3(1.0), spot * 0.85), shape);
      } else {
        float ring = smoothstep(0.62, 0.98, away) * 0.55 + 0.10;
        c = mix(c, vec3(1.0), shape * max(ring, spot * 0.9));
      }
    }
    return c;
  }

  void main() {
    vec2 p = vec2(gl_FragCoord.x - 0.5 * screen.x, screen.y - gl_FragCoord.y) / screen.y;

    //The ripples of the mouse: every point takes its colour from a place next to it. So everything bends together.
    //The sky stays calm. Above the surface we see the water from the side, so it moves less up and down
    vec2 place = gl_FragCoord.xy / screen;
    float under = smoothstep(-0.10, 0.15, p.y - surface);
    float calm = max(under, smoothstep(0.0, 0.04, (p.y - horizon) * view));
    vec2 bend = rippleBend(place) * vec2(1.0, mix(0.35, 1.0, under)) * calm;
    bend.y = -bend.y;
    vec2 floatPlace = p + bend * 0.3;    //pearls and bubbles bend less, so they wobble but never break
    p += bend;

    float depth = p.y - surface;
    vec3 c = vec3(0.0);
    if (depth < 0.25) c = aboveWater(p);

    //Three see-through waves, one behind the other. Their edges are soft
    if (depth > -0.25) {
      float first = depth + 0.075 - waves(p.x, 0.0);
      float second = depth + 0.02 - waves(p.x, 1.0);
      float third = depth - 0.05 - waves(p.x, 2.0);
      vec3 below = belowWater(p, third);
      c = mix(c, mix(pink, paleRose, 0.35), 0.55 * smoothstep(-0.02, 0.05, first));
      c = mix(c, paleRose, 0.65 * smoothstep(-0.018, 0.045, second));
      c = mix(c, below, smoothstep(-0.016, 0.06, third));
      //Soft light on every wave: wide and weak, with a few brighter places
      float shine = 0.22 * exp(-pow(first / 0.030, 2.0)) + 0.28 * exp(-pow(second / 0.026, 2.0)) + 0.40 * exp(-pow((third - 0.006) / 0.020, 2.0));
      c = mix(c, vec3(1.0, 0.985, 0.975), shine * (0.25 + 1.2 * smoothstep(0.25, 0.85, noise(vec2(p.x * 2.6 - time * 0.10, p.y * 3.0)))));
      c = addFloating(c, floatPlace, third);
    }
    c = mix(c, vec3(1.0), rippleLight(place) * calm);
    //A little grain, so the soft colours don't show stripes
    gl_FragColor = vec4(c + (random(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
  }`;


//Every pearl and bubble has its own place, size and speed. near = 0 is far away, near = 1 is close
function makeFloating() {
  const part = (number) => number - Math.floor(number);      //only the part after the point: 3.7 gives 0.7
  return Array.from({ length: AMOUNT }, (_, i) => {
    const near = part(i * 0.618 + 0.2);
    const isPearl = i % PEARL_EVERY === 0;
    return {
      near, isPearl,
      //Most of them are at the left and right side, next to the panels
      side: (i % 2 ? 1 : -1) * (i % 5 === 2 ? 0.35 : 0.72 + 0.24 * part(i * 0.37)),
      start: part(i * 0.41),
      size: (isPearl ? 0.012 : 0.006) + (isPearl ? 0.026 : 0.017) * near,
      speed: 0.012 + 0.016 * near + (isPearl ? 0 : 0.008),   //screens for each second
    };
  });
}

//ripples = the list from ripple.js
export async function createBackground(canvas, ripples) {
  const renderer = new THREE.WebGLRenderer({ canvas, depth: false, failIfMajorPerformanceCaveat: true });
  renderer.toneMapping = THREE.NeutralToneMapping;     //the same as in scene.js

  const things = makeFloating();
  const rippleMap = createRippleMap(renderer, ripples);
  const uniforms = {
    ...sunsetColours(),
    ...rippleMap.uniforms,
    screen: { value: new THREE.Vector2() },
    time: { value: 0 }, surface: { value: 2 }, clearing: { value: 1 },
    horizon: { value: 0.6 }, view: { value: 0.46 }, eye: { value: new THREE.Vector2() },
    waterColour: { value: new THREE.Color(0xdcc8c4) },   //the same as in scene.js
    pink: screenColour(0xe9cfcb),
    paleRose: screenColour(0xf4e2df),
    pearlWhite: screenColour(0xf1ecea),
    iceBlue: screenColour(0xe0e9ef),
    deepBlue: screenColour(0xcbdde8),
    floating: { value: things.map(() => new THREE.Vector4()) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false,
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
  });
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  picture.frustumCulled = false;
  const scene = new THREE.Scene().add(picture);
  const camera = new THREE.Camera();

  function resize(width, height, pixelRatio) {
    renderer.setPixelRatio(Math.min(pixelRatio, 1));   //the background is soft, so it doesn't need more
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(uniforms.screen.value);
  }

  //now = { surface, clearing, horizon, view, eye, scroll }, see home.js
  function draw(seconds, now) {
    uniforms.time.value = seconds;
    for (const name of ["surface", "clearing", "horizon", "view"]) uniforms[name].value = now[name];
    uniforms.eye.value.set(...now.eye);

    const halfWidth = uniforms.screen.value.x / uniforms.screen.value.y / 2;
    things.forEach(({ near, isPearl, side, start, size, speed }, i) => {
      //They rise slowly. When the page scrolls, close ones move more than far ones
      const way = start + seconds * speed + now.scroll * (0.12 + 0.3 * near);
      const y = 1.1 - (way - Math.floor(way)) * 1.2;
      const x = side * halfWidth + Math.sin(seconds * 0.4 + i * 2) * 0.008;
      uniforms.floating.value[i].set(x, y, isPearl ? size : -size, 0.45 + 0.55 * near);
    });
    rippleMap.draw(canvas.clientWidth, canvas.clientHeight, window.scrollY);
    renderer.render(scene, camera);
  }

  await renderer.compileAsync(scene, camera);
  return { resize, draw, renderer };
}
