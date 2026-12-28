//The sunset sky. The first screen (scene.js) and the page background (background.js) both use it,
//so the sky has the same colours at the beginning and at the end of the page.
import * as THREE from "three";

//Soft random patterns. The sky uses them for clouds and hills, the water for waves
export const NOISE = `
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

//sunset(d) gives the colour of the sky in the direction d. d.y = 0 is the horizon
export const SUNSET = `
  uniform vec3 ice, mist, petal, rose, sand, glow;
  float fromSun(vec3 d) { return length(vec2(atan(d.x, -d.z), (d.y - 0.012) * 1.05)); }
  vec3 sunset(vec3 d, float time) {
    float height = max(d.y, 0.0);        //0 = horizon
    float side = atan(d.x, -d.z);        //0 = middle of the picture

    //Sunset colours, from the horizon up
    vec3 c = mix(rose, petal, smoothstep(0.0, 0.10, height));
    c = mix(c, mist, smoothstep(0.07, 0.17, height));   //without this, rose and blue mix to purple
    c = mix(c, ice, smoothstep(0.14, 0.32, height));

    //Warm light around the sun
    float sun = fromSun(d);
    c = mix(c, sand, 0.85 * exp(-sun * sun * 9.0));
    c = mix(c, glow, 0.80 * exp(-sun * 7.5));

    //Thin, flat clouds
    float cloud = clouds(vec2(side * 4.0 + time * 0.006, height * 30.0 + side * 1.5));
    float low = smoothstep(0.015, 0.05, height) * (1.0 - smoothstep(0.16, 0.30, height));
    c = mix(c, rose, 0.45 * smoothstep(0.50, 0.78, cloud) * low);
    c = mix(c, glow, 0.55 * smoothstep(0.46, 0.30, cloud) * low);

    //The sun: a soft, pale disc on the horizon
    c = mix(c, vec3(1.0, 0.965, 0.935), smoothstep(0.098, 0.066, sun));

    //Two rows of far hills with mist at the bottom
    float away = smoothstep(0.07, 0.42, abs(side));
    float back = 0.072 * away * clouds(vec2(side * 9.0 + 3.0, 1.0));
    float front = 0.046 * away * clouds(vec2(side * 14.0 + 40.0, 2.0));
    vec3 far = mix(petal, rose, 0.55);
    c = mix(c, mix(petal, far, smoothstep(0.0, 0.05, d.y)), smoothstep(back + 0.0015, back - 0.0015, d.y) * away);
    c = mix(c, mix(petal, rose, smoothstep(0.0, 0.035, d.y)), smoothstep(front + 0.0015, front - 0.0015, d.y) * away);
    return c;
  }
  //The sun is brighter than white, so its light shines through the serum
  float sunPower(vec3 d) { return 1.0 + 1.1 * smoothstep(0.16, 0.0, fromSun(d)); }`;

//The sky mixes screen colours directly, so the hex values must stay as they are
export function screenColour(hex) {
  return { value: new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace) };
}

export function sunsetColours() {
  return {
    ice: screenColour(0xc9dae6),
    mist: screenColour(0xefe3dc),
    petal: screenColour(0xeed6d2),
    rose: screenColour(0xd4a29b),
    sand: screenColour(0xefd6c8),
    glow: screenColour(0xfdeee2),
  };
}
