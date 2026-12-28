//Decides what the first screen shows: a still picture or the moving 3D scene with the serum drop.
//A still picture is always in the page. The 3D scene is only added when it will run well.

const hero = document.querySelector(".hero");
const title = hero.querySelector("h1");
const canvas = document.querySelector(".hero-canvas");
const pauseButton = document.querySelector(".pause");
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const isPhone = window.matchMedia("(pointer: coarse)").matches;

let scene = null;          //the 3D scene, when it is ready
let pixelRatio = Math.min(window.devicePixelRatio, isPhone ? 1.5 : 2);   //sharpness. More costs a lot
let paused = false;        //the visitor pressed the pause button
let onScreen = true;       //the first screen is visible
let seconds = 0;           //time inside the scene
let speed = 0;             //0 = stands still, 1 = normal. It grows slowly, so the bottle starts softly
let lastTime = null;
let frames = -20;          //don't count the first 20 pictures. The start is always slower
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

//Show one still drop with its ripples. The HTML has this picture for people who prefer less motion.
//Here we allow it for everybody
function showStillPicture() {
  scene?.renderer.setAnimationLoop(null);
  scene = null;
  for (const picture of hero.querySelectorAll(".still-drop")) {
    picture.media = picture.media.replace("(prefers-reduced-motion: reduce)", "all");
  }
  canvas.classList.remove("is-live");
  title.classList.remove("waits");
  pauseButton.hidden = true;
}

function fitToScreen() {
  scene?.resize(hero.clientWidth, hero.clientHeight, pixelRatio);
  scene?.draw(seconds, 0);          //a new size empties the canvas, so draw again at once
}

//Measure the speed. First make the picture less sharp. If it is still too slow, show the still picture.
//About 30 pictures a second are fine too: with a low battery, browsers draw fewer pictures on purpose
function checkSpeed(milliseconds) {
  if (milliseconds > 400) return;   //the tab was asleep, so this number means nothing
  frames += 1;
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
  const milliseconds = lastTime === null ? 16 : time - lastTime;
  lastTime = time;
  const delta = Math.min(milliseconds / 1000, 0.05);
  speed = Math.min(speed + delta / 2, 1);
  seconds += delta * speed;
  scene.drop.update(delta);
  scene.draw(seconds, delta * speed);
  checkSpeed(milliseconds);
}

//Move only when it is useful: not paused, the first screen is visible and the tab is open
function playOrStop() {
  lastTime = null;
  speed = 0;
  const stop = paused || !onScreen || document.hidden;
  scene?.renderer.setAnimationLoop(stop ? null : nextFrame);
}

//The CSS shows the title after 1 second, even if this file fails. So visitors can always read it early.
//With the 3D scene, the title is a little soft first. The first ripples make it dark and lift the words
function softTitle() {
  const words = [...title.querySelectorAll(".half > span")];
  const invisible = words.every((word) => getComputedStyle(word).opacity === "0");
  if (invisible) title.classList.add("waits");      //on a slow phone the title is already dark, so keep it dark
}

function ripplesPassTitle() {
  title.classList.remove("waits");
  title.classList.add("floats");
}

async function start() {
  if (lessMotion.matches) return;
  if (isWeakDevice()) return showStillPicture();
  try {
    const { createScene } = await import("./scene.js");
    scene = await createScene(canvas, isPhone);
    scene.drop.start();
    scene.drop.onSplash = ripplesPassTitle;
    fitToScreen();
    canvas.classList.add("is-live");
    pauseButton.hidden = false;
    softTitle();
    playOrStop();
  } catch (error) {
    //For example, no graphics chip. The still picture stays, so the visitor misses nothing important
    console.warn("The 3D scene is off:", error.message);
    showStillPicture();
  }
}


pauseButton.addEventListener("click", () => {
  paused = !paused;
  pauseButton.classList.toggle("is-paused", paused);
  pauseButton.setAttribute("aria-label", paused ? "Play the moving picture" : "Pause the moving picture");
  playOrStop();
});

//Mouse position from -1 (left, top) to 1 (right, bottom)
window.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse") return;
  scene?.mouse.set((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
});

new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; playOrStop(); }).observe(hero);
document.addEventListener("visibilitychange", playOrStop);       //the visitor leaves the tab or comes back
new ResizeObserver(fitToScreen).observe(hero);
lessMotion.addEventListener("change", () => { if (lessMotion.matches) showStillPicture(); });
canvas.addEventListener("webglcontextlost", showStillPicture);   //the graphics chip stopped

//First show the page, then build the 3D scene. So the button and the text are never late
requestAnimationFrame(() => setTimeout(start));
