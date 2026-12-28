//Two cards of the home page tilt gently towards the mouse, like a thick piece of glass.
//
//Credit: the idea comes from TiltedCard by React Bits (https://reactbits.dev),
//Copyright (c) 2026 David Haz, MIT + Commons Clause License, see vendor/react-bits/LICENSE.md.
//I rebuilt it for this page with plain JavaScript and CSS.
//
//How it works:
//  1. The place of the mouse on the card says how the card should lie (findGoal)
//  2. For every picture on the screen, the card goes a small part of the way there (nextFrame)
//  3. The numbers go to css/home.css as variables, for example --turn-x. The CSS draws the card (show)

//Change the look here
const CARDS = { "#limits": 3, "#example": 2 };   //which cards tilt, and how many degrees at most
const PERSPECTIVE = 1200;  //how far away the eye is, in pixels. Less = the tilt looks stronger
const GROW = 1.01;         //size of the card under the mouse. 1 = it doesn't grow
const LIGHT = 0.15;        //the soft white light at the mouse. 0 = no light, 1 = white
const SHADE = 0.05;        //a little rose far from the mouse. The card is white, so without it nobody sees the light
const SHADOW = 14;         //how far the shadow moves away from the mouse, in pixels
const TITLE_UP = 20;       //how high the title floats above the card, in pixels
const TIME = 0.6;          //seconds until the card is flat again when the mouse leaves

const page = document.documentElement;
const hasMouse = window.matchMedia("(hover: hover) and (pointer: fine)");       //not a phone or a touch screen
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

//home.js sets these two classes: the page moves, and the visitor pressed the pause button
function mayTilt() {
  return hasMouse.matches && !lessMotion.matches && page.classList.contains("is-moving") && !page.classList.contains("is-paused");
}

function makeTilting(card, degrees) {
  const section = card.parentElement;
  let mouse = null;                       //where the mouse is on the screen. null = not here
  const soft = { x: 0, y: 0, up: 0 };     //follows the mouse softly
  const now = { x: 0, y: 0, up: 0 };      //follows "soft". Two soft steps: a gentle start, a gentle end and no bouncing
  let moving = false, lastTime = 0;

  //x and y = place on the card, from -1 (left, top) to 1 (right, bottom). up = 1: the mouse is on the card.
  //We measure the flat card. The edge of the tilted card moves, and then the card would shake
  function findGoal() {
    const flat = { x: 0, y: 0, up: 0 };
    if (!mouse || !mayTilt()) return flat;
    const box = section.getBoundingClientRect();
    const x = (mouse.x - box.left - card.offsetLeft) / card.offsetWidth * 2 - 1;
    const y = (mouse.y - box.top - card.offsetTop) / card.offsetHeight * 2 - 1;
    return Math.abs(x) <= 1 && Math.abs(y) <= 1 ? { x, y, up: 1 } : flat;
  }

  function show() {
    const { x, y, up } = now;
    const far = Math.max(Math.hypot(x, y), 1);       //in a corner, both turns together are not more than "degrees"
    const values = {
      "--eye": `${PERSPECTIVE}px`,
      "--turn-x": `${-y / far * degrees}deg`,
      "--turn-y": `${x / far * degrees}deg`,
      "--grow": 1 + (GROW - 1) * up,
      "--light-x": `${(x + 1) * 50}%`,
      "--light-y": `${(y + 1) * 50}%`,
      "--light": LIGHT * up,
      "--shade": SHADE * up,
      "--shadow-x": `${-x * SHADOW}px`,              //minus: the shadow goes the other way
      "--shadow-y": `${-y * SHADOW}px`,
      "--title-up": `${TITLE_UP * up}px`,
    };
    for (const [name, value] of Object.entries(values)) card.style.setProperty(name, value);
  }

  function nextFrame(time) {
    const delta = Math.min(Math.max(time - lastTime, 0) / 1000, 0.05);
    lastTime = time;
    const goal = findGoal();
    const part = 1 - Math.exp(-6.6 * delta / TIME);  //6.6: after TIME seconds, 99% of the way is done
    for (const name of ["x", "y", "up"]) {
      soft[name] += (goal[name] - soft[name]) * part;
      now[name] += (soft[name] - now[name]) * part;
    }
    const isThere = ["x", "y", "up"].every((name) => Math.abs(goal[name] - now[name]) < 0.002);
    moving = !isThere;
    if (isThere && goal.up === 0) {                  //flat again: take everything away, so the card is like before
      card.classList.remove("is-tilting");
      card.removeAttribute("style");
      return;
    }
    show();
    card.classList.add("is-tilting");
    if (moving) requestAnimationFrame(nextFrame);
  }

  //When the card lies still, no work is done. This starts the work again
  function wake() {
    if (moving) return;
    moving = true;
    lastTime = performance.now();
    requestAnimationFrame(nextFrame);
  }

  section.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || event.buttons) return;     //the card waits while somebody selects text
    mouse = { x: event.clientX, y: event.clientY };
    wake();
  });
  section.addEventListener("pointerleave", () => { mouse = null; wake(); });
  window.addEventListener("scroll", () => { if (mouse) wake(); }, { passive: true });    //the card moves under the mouse
  new MutationObserver(wake).observe(page, { attributeFilter: ["class"] });              //pause, or the page became still
}

for (const [name, degrees] of Object.entries(CARDS)) makeTilting(document.querySelector(name), degrees);
