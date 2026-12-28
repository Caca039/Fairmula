//Moves two pearls. In "How it works" a pearl travels along the pink line when the page scrolls.
//In "Real result" a pearl slides through the glass tube once.
//Without this file the line is full and the price pearl is in its final place, so the page still makes sense.
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");


/*---------- The pink line ----------*/

const journey = document.querySelector(".journey");
const pearl = journey.querySelector(".flow-pearl");
const limit = (number) => Math.min(Math.max(number, 0), 1);      //keeps a number between 0 and 1

function followScroll() {
  //Big screens show the wide drawing. Phones show the tall one. The hidden one has no width
  const drawing = [...journey.querySelectorAll(".flow-drawing")].find((one) => one.getBoundingClientRect().width > 0);
  const box = drawing.getBoundingClientRect();
  const main = drawing.querySelector(".main-line");
  const second = drawing.querySelector(".second-line");
  const way = drawing.querySelector(".pearl-way");

  //done = 0: the drawing just appeared. done = 1: the pearl is in the drop.
  //The position on the screen decides it, so it also goes backwards
  const isTall = box.height > box.width;
  const start = window.innerHeight * (isTall ? 0.7 : 0.85);
  const distance = isTall ? box.height : window.innerHeight * 0.47;
  const done = lessMotion.matches ? 1 : limit((start - box.top) / distance);

  //Both lines are filled up to the pearl. The second line starts where the tube splits
  const travelled = done * way.getTotalLength();
  const split = Math.abs(second.getPointAtLength(0).x - main.getPointAtLength(0).x) + Math.abs(second.getPointAtLength(0).y - main.getPointAtLength(0).y);
  drawing.style.setProperty("--main", limit(travelled / main.getTotalLength()));
  drawing.style.setProperty("--second", limit((travelled - split) / second.getTotalLength()));
  journey.classList.toggle("is-full", done > 0.985);

  //The drawing has its own units, so we change them to pixels
  const place = way.getPointAtLength(travelled);
  const outer = journey.getBoundingClientRect();
  const units = drawing.viewBox.baseVal;
  const x = box.left - outer.left + place.x * box.width / units.width;
  const y = box.top - outer.top + place.y * box.height / units.height;
  pearl.style.transform = `translate(${x}px, ${y}px)`;
}

//Not more than once for each picture on the screen
let waiting = false;
function update() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => { waiting = false; followScroll(); });
}

pearl.hidden = false;
followScroll();
window.addEventListener("scroll", update, { passive: true });
window.addEventListener("resize", update);
lessMotion.addEventListener("change", update);


/*---------- The price pearl ----------*/

if (!lessMotion.matches) {
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.remove("is-waiting");   //the CSS moves the pearl
      watcher.unobserve(entry.target);
    }
  }, { rootMargin: "0px -25% -25% 0px" });

  for (const carrier of document.querySelectorAll(".tube-carrier")) {
    carrier.classList.add("is-waiting");             //wait on the left
    watcher.observe(carrier);
  }
}
