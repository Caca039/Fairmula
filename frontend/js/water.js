//The moving water behind the "Check a product" page. It is the same water as on the home page, without the bottle.
//The CSS always shows still colours. The moving water is only added when it will run well.
import { isWeakDevice } from "./device.js";

const SURFACE = 0.5;       //where the water surface is when the page opens. 0 = top, 1 = bottom of the screen
const HORIZON = 0.3;       //where the sky ends
const TOO_SLOW = 60;       //milliseconds for one picture. If it takes longer, we show the still colours

const page = document.documentElement;
const canvas = document.querySelector(".background");
const pauseButton = document.querySelector(".pause");
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let water = null;          //the picture, when it is ready
let ripples = null;        //the rings on the water, see ripple.js
let paused = false;
let seconds = 0;           //time inside the picture
let lastTime = null;
let nextPicture = 0;
let frames = -20;          //the first pictures are always slow, so we don't count them
let totalTime = 0;

//When the page scrolls down, the surface goes up and we go under water
function draw() {
  const scroll = window.scrollY / canvas.clientHeight;
  water?.draw(seconds, { surface: SURFACE - scroll, horizon: HORIZON - scroll, clearing: 1, view: 0.46, eye: [0.85, 12.4], scroll });
}

function fitToScreen() {
  water?.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
  draw();
}

function showStillColours() {
  cancelAnimationFrame(nextPicture);
  water = null;
  page.classList.remove("is-moving");
  pauseButton.hidden = true;
}

function checkSpeed(milliseconds) {
  if (milliseconds > 400) return;      //the tab was asleep, so this number means nothing
  frames += 1;
  if (frames <= 0) return;
  totalTime += milliseconds;
  if (frames < 40) return;
  if (totalTime / frames > TOO_SLOW) showStillColours();
  frames = totalTime = 0;
}

//The browser calls this for every new picture, usually 60 times a second
function nextFrame(time) {
  nextPicture = requestAnimationFrame(nextFrame);
  const milliseconds = lastTime === null ? 16 : time - lastTime;
  lastTime = time;
  const delta = Math.min(milliseconds / 1000, 0.05);
  seconds += delta;
  ripples.update(delta);
  draw();
  checkSpeed(milliseconds);
}

function playOrStop() {
  cancelAnimationFrame(nextPicture);
  lastTime = null;
  if (water && !paused && !document.hidden) nextPicture = requestAnimationFrame(nextFrame);
}

async function start() {
  if (lessMotion.matches || isWeakDevice()) return;
  try {
    const { createRipples } = await import("./ripple.js");
    const { createBackground } = await import("./background.js");
    ripples = createRipples();
    water = await createBackground(canvas, ripples);
    fitToScreen();
    page.classList.add("is-moving");
    pauseButton.hidden = false;
    playOrStop();
  } catch (error) {
    console.warn("The moving water is off:", error.message);
    showStillColours();
  }
}

pauseButton.addEventListener("click", () => {
  paused = !paused;
  page.classList.toggle("is-paused", paused);
  pauseButton.setAttribute("aria-label", paused ? "Play the moving pictures" : "Pause the moving pictures");
  playOrStop();
});

//Only empty water under the surface makes ripples. Not the text, the panels and the menu
function depthAt(event) {
  if (!water || paused || event.target.closest("h1, p, a, button, .sheet, .menu")) return 0;
  return (event.clientY + window.scrollY) / canvas.clientHeight - SURFACE;
}
const howFlat = (depth) => Math.min(0.3 + depth * 3, 1);      //close to the surface, the rings look flat

window.addEventListener("pointermove", (event) => {
  const depth = depthAt(event);
  if (depth > 0 && event.pointerType === "mouse") ripples.follow(event.clientX, event.clientY + window.scrollY, howFlat(depth));
});
document.addEventListener("click", (event) => {
  const depth = depthAt(event);
  if (depth > 0) ripples.splash(event.clientX, event.clientY + window.scrollY, howFlat(depth));
});

window.addEventListener("scroll", () => { if (paused) draw(); }, { passive: true });
document.addEventListener("visibilitychange", playOrStop);
new ResizeObserver(fitToScreen).observe(canvas);
lessMotion.addEventListener("change", () => { if (lessMotion.matches) showStillColours(); });
canvas.addEventListener("webglcontextlost", showStillColours);

//First show the page, then load the water. So the form is never late
requestAnimationFrame(() => setTimeout(start));
