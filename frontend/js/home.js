//Controls the moving pictures of the home page: the 3D bottle on the first screen (scene.js)
//and the background behind the whole page (background.js). It also tells them where the mouse is.
//title.js moves the letters of the big titles.
//Still pictures and still colours are always in the page. The moving ones are only added when they will run well.

import { makeFloatingTitle } from "./title.js";

const hero = document.querySelector(".hero");
const title = hero.querySelector("h1");
const canvas = document.querySelector(".hero-canvas");
const backgroundCanvas = document.querySelector(".background");
const how = document.querySelector(".how");
const closing = document.querySelector(".closing");
const pauseButton = document.querySelector(".pause");
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const isPhone = window.matchMedia("(pointer: coarse)").matches;

let scene = null;          //the 3D bottle, when it is ready
let background = null;     //the moving background, when it is ready
let bigTitle = null;       //the title of the first screen, when its letters can move
let ripples = null;        //the rings on the water, see ripple.js
let nextPicture = 0;       //number of the picture that the browser will draw next
let pixelRatio = Math.min(window.devicePixelRatio, isPhone ? 1.5 : 2);   //sharpness. More costs a lot
let paused = false;        //the visitor pressed the pause button
let onScreen = true;       //the first screen is visible
let seconds = 0;           //time inside the 3D scene
let waterSeconds = 0;      //time inside the background
let speed = 0;             //0 = stands still, 1 = normal. It grows slowly, so the bottle starts softly
let lastTime = null;
let frames = -Infinity;    //counts the pictures. We only count when everything is loaded, because loading is always slow
let totalTime = 0;
let lastAverage = Infinity;
let limit = 26;            //milliseconds for one picture. 26 = about 40 pictures a second
const TOO_SLOW = isPhone ? 40 : 60;   //a laptop with a low battery needs about 50, and the slow drop still looks fine


function isWeakDevice() {
  const savesData = navigator.connection?.saveData;
  const littleMemory = navigator.deviceMemory < 3;
  //iPhones hide their real number of cores. So this rule is only for browsers that also tell us the memory
  const fewCores = "deviceMemory" in navigator && navigator.hardwareConcurrency < 4;
  return savesData || littleMemory || fewCores;
}

//Show one still drop with its ripples, and still colours behind the page.
//The HTML has them for people who prefer less motion. Here we allow them for everybody
function showStillPicture() {
  cancelAnimationFrame(nextPicture);
  scene = background = null;
  for (const picture of hero.querySelectorAll(".still-drop")) {
    picture.media = picture.media.replace("(prefers-reduced-motion: reduce)", "all");
  }
  document.documentElement.classList.remove("is-moving");
  canvas.classList.remove("is-live");
  title.classList.remove("waits");
  pauseButton.hidden = true;
}

function fitToScreen() {
  //A new size empties the pictures, so draw them again at once
  scene?.resize(hero.clientWidth, hero.clientHeight, pixelRatio);
  scene?.draw(seconds, 0);
  background?.resize(backgroundCanvas.clientWidth, backgroundCanvas.clientHeight, pixelRatio);
  drawBackground();
}


/*---------- The way through the water ----------*/

//Works out where the water surface is on the screen: 0 = top, 1 = bottom.
//We only use positions of the page, so the way back is always the same
function whereIsTheWater() {
  const height = backgroundCanvas.clientHeight;
  const first = hero.getBoundingClientRect();
  const isTall = first.width < first.height;

  //Going down: the surface moves up together with the page
  const down = how.getBoundingClientRect().top / height + 0.33;
  //Coming up: when the last section appears, the surface comes from the top and moves down
  const up = 1.35 - 1.55 * closing.getBoundingClientRect().top / height;
  const comingUp = up > down;

  return {
    surface: Math.max(down, up),
    clearing: 1 + Math.min(Math.max(-down - 0.8, 0), 1.5),     //deep in the water, the rose part gets thinner
    //At the top, the background continues the picture of the bottle. So it needs the same camera (see scene.js)
    horizon: comingUp ? 0.34 : (first.top + first.height * (isTall ? 0.64 : 0.6)) / height,
    view: comingUp ? 0.46 : 0.4617 * height / first.height,
    eye: isTall ? [0.95, 15] : [0.85, 12.4],
    scroll: window.scrollY / height,
  };
}

function drawBackground() {
  background?.draw(waterSeconds, whereIsTheWater());
}


/*---------- Speed and movement ----------*/

//Measure the speed. First make the picture less sharp. If it is still too slow, show the still picture.
//About 30 pictures a second are fine too: with a low battery, browsers draw fewer pictures on purpose
function checkSpeed(milliseconds) {
  if (milliseconds > 400) return;   //the tab was asleep, so this number means nothing
  frames += 1;
  if (frames <= 0) return;          //too early
  totalTime += milliseconds;
  if (frames < 40) return;

  const average = totalTime / frames;
  frames = 0;
  totalTime = 0;
  if (average < limit) return;      //fast enough
  const helped = average < lastAverage * 0.9;
  lastAverage = average;
  if (average < TOO_SLOW && !helped) {   //less sharp was not faster, so make it sharp again and accept this speed
    limit = TOO_SLOW;
    pixelRatio /= 0.7;
    fitToScreen();
  } else if (pixelRatio > 0.8) {
    pixelRatio *= 0.7;
    fitToScreen();
  } else if (average < TOO_SLOW) {
    limit = TOO_SLOW;
  } else {
    showStillPicture();
  }
}

//The browser calls this for every new picture, usually 60 times a second
function nextFrame(time) {
  nextPicture = requestAnimationFrame(nextFrame);
  const milliseconds = lastTime === null ? 16 : time - lastTime;
  lastTime = time;
  const delta = Math.min(milliseconds / 1000, 0.05);

  ripples.update(delta);
  if (onScreen) {                   //the 3D bottle is a lot of work, so only when we can see it
    speed = Math.min(speed + delta / 2, 1);
    seconds += delta * speed;
    scene.drop.update(delta);
    scene.draw(seconds, delta * speed);
  }
  waterSeconds += delta;
  drawBackground();
  checkSpeed(milliseconds);
}

//Move only when it is useful: not paused, and the tab is open
function playOrStop() {
  cancelAnimationFrame(nextPicture);
  lastTime = null;
  speed = 0;
  if (scene && !paused && !document.hidden) nextPicture = requestAnimationFrame(nextFrame);
}

//The CSS shows the title after 1 second, even if this file fails. So visitors can always read it early.
//With the 3D scene, the title is a little soft first. The first ripples make it dark and lift the words
function softTitle() {
  const words = [...title.querySelectorAll(".half > span")];
  const invisible = words.every((word) => getComputedStyle(word).opacity === "0");
  if (invisible) title.classList.add("waits");      //on a slow phone the title is already dark, so keep it dark
}

//A drop touched the water. x and y = the place on the first screen, from 0 to 1
function splash(x, y) {
  x *= hero.clientWidth;
  y *= hero.clientHeight;
  ripples.splash(x, y, howFlat(y - window.scrollY));
  title.classList.remove("waits");
  bigTitle.passRing(x);
}

//Only the big titles move. Small text, buttons and results always stay still
function floatTitles() {
  const mayMove = () => scene !== null && !paused;
  bigTitle = makeFloatingTitle(title, { most: 12, part: 0.13, mayMove });
  for (const heading of document.querySelectorAll("h2")) makeFloatingTitle(heading, { most: 6, part: 0.1, mayMove });
}

async function start() {
  if (lessMotion.matches) return;
  if (isWeakDevice()) return showStillPicture();
  try {
    const { createRipples } = await import("./ripple.js");
    const { createScene } = await import("./scene.js");
    ripples = createRipples();
    scene = await createScene(canvas, ripples, isPhone);
    scene.drop.start();
    floatTitles();
    scene.onSplash = splash;
    fitToScreen();
    canvas.classList.add("is-live");
    pauseButton.hidden = false;
    softTitle();
    playOrStop();

    const { createBackground } = await import("./background.js");
    if (!scene) return;             //the page became still while we were waiting
    const water = await createBackground(backgroundCanvas, ripples);
    if (!scene) return;
    background = water;
    frames = -20;                   //now measure the speed, but not the first 20 pictures
    fitToScreen();
    document.documentElement.classList.add("is-moving");
  } catch (error) {
    //For example, no graphics chip. The still picture stays, so the visitor misses nothing important
    console.warn("The 3D scene is off:", error.message);
    showStillPicture();
  }
}


pauseButton.addEventListener("click", () => {
  paused = !paused;
  document.documentElement.classList.toggle("is-paused", paused);
  pauseButton.setAttribute("aria-label", paused ? "Play the moving pictures" : "Pause the moving pictures");
  playOrStop();
});


/*---------- The mouse, or a finger on a phone ----------*/

//Tells the 3D scene where the mouse is on the first screen, from -1 to 1
function pointAt(event) {
  const box = hero.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width * 2 - 1;
  const y = 1 - (event.clientY - box.top) / box.height * 2;
  if (y > -1) scene.pointTo(x, y);
  else scene.letGo();                  //the mouse is below the first screen
}

//How flat are the rings at this height of the screen? 1 = round, 0.2 = seen from the side, 0 = there is no water
function howFlat(y) {
  const height = backgroundCanvas.clientHeight;
  const { surface, horizon } = whereIsTheWater();
  const under = Math.min(Math.max((y / height - surface + 0.1) / 0.25, 0), 1);     //0 = above the surface, 1 = under water
  const fromHorizon = y / height - horizon;
  if (under === 0 && fromHorizon < 0.03) return 0;       //the sky
  const above = 0.12 + 0.6 * Math.max(fromHorizon, 0);   //water close to us looks less flat
  return Math.min(above + (1 - above) * under, 1);
}

//Only the empty water reacts. Not the text, panels, buttons and menu, and not the bottle
function isEmptyWater(event) {
  if (event.target.closest("a, button, p, h1, .sheet, .menu")) return false;
  return howFlat(event.clientY) > 0 && !scene.isOnBottle();
}

window.addEventListener("pointermove", (event) => {
  if (!scene || paused || event.pointerType !== "mouse") return;
  pointAt(event);
  if (isEmptyWater(event)) ripples.follow(event.clientX, event.clientY + window.scrollY, howFlat(event.clientY));
});
document.documentElement.addEventListener("pointerleave", () => scene?.letGo());

//A click or a tap on the water: on the first screen one drop falls there, below it the water makes one ripple
document.addEventListener("click", (event) => {
  if (!scene || paused) return;
  pointAt(event);
  if (isEmptyWater(event)) {
    if (hero.contains(event.target)) scene.dropAtMouse();
    else ripples.splash(event.clientX, event.clientY + window.scrollY, howFlat(event.clientY));
  }
  if (event.pointerType !== "mouse") setTimeout(() => scene?.letGo(), 900);     //a finger doesn't stay
});


/*---------- Start, stop and new sizes ----------*/

new IntersectionObserver(([entry]) => {
  onScreen = entry.isIntersecting;
  speed = 0;
}).observe(hero);
//Pause stops the waves, the light and the bubbles. The colours still follow the scroll position
window.addEventListener("scroll", () => { if (paused) drawBackground(); }, { passive: true });
document.addEventListener("visibilitychange", playOrStop);       //the visitor leaves the tab or comes back
const sizeWatcher = new ResizeObserver(fitToScreen);
sizeWatcher.observe(hero);
sizeWatcher.observe(backgroundCanvas);
lessMotion.addEventListener("change", () => { if (lessMotion.matches) showStillPicture(); });
for (const one of [canvas, backgroundCanvas]) one.addEventListener("webglcontextlost", showStillPicture);   //the graphics chip stopped

//First show the page, then build the 3D scene. So the button and the text are never late
requestAnimationFrame(() => setTimeout(start));
