//Big titles that float like something on water.
//The mouse pushes the letters close to it up. Every letter also pulls the letters next to it,
//so the push travels on as a wave and gets weaker. When all letters are still, the work stops.

const BACK = 34;         //how strongly a letter goes back to its place
const PULL = 110;        //how strongly a letter pulls its neighbours. More = the wave travels faster
const CALM = 7;          //how fast the movement gets weaker. After about 1 second the letters are still
const PUSH = 64;         //how strongly the mouse pushes
const WIDTH = 0.6;       //how wide the push is. 1 = the height of the text
const STEP = 1 / 120;    //seconds. Many small steps make a smooth movement
const RING_SPEED = 5;    //how fast the ripple of a drop passes the title. 5 = five text heights each second


/*---------- Every letter gets its own box ----------*/

function makeSpan(name, text) {
  const span = document.createElement("span");
  span.className = name;
  span.textContent = text;
  return span;
}

//Screen readers get the normal sentence. The single letters are hidden from them
function splitIntoWords(heading) {
  const sentence = heading.textContent.trim();
  const letters = makeSpan("letters", "");
  letters.setAttribute("aria-hidden", "true");
  sentence.split(/\s+/).forEach((word, i) => {
    if (i > 0) letters.append(" ");
    letters.append(makeSpan("word", word));
  });
  heading.replaceChildren(makeSpan("for-readers", sentence), letters);
}

function splitIntoLetters(word) {
  const text = word.firstChild;
  const characters = [...text.data];

  //Where does every letter start now? The font moves some pairs closer together, for example "Pr"
  const range = document.createRange();
  const starts = characters.map((_, i) => {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    return range.getBoundingClientRect().left;
  });

  const boxes = characters.map((character) => makeSpan("letter", character));
  word.replaceChildren(...boxes);

  //Separate boxes don't have these pairs, so we move every box back to its old place
  const size = parseFloat(getComputedStyle(word).fontSize);
  const widths = boxes.map((box) => box.getBoundingClientRect().width);
  boxes.forEach((box, i) => {
    if (i > 0) box.style.marginLeft = `${(starts[i] - starts[i - 1] - widths[i - 1]) / size}em`;
  });
  return boxes;
}


/*---------- The wave ----------*/

//most = the highest a letter can go, in pixels. part = the same as a part of the text height, for small screens.
//mayMove() says if the title may react now. For example, not when the visitor pressed pause
export function makeFloatingTitle(heading, { most, part, mayMove }) {
  if (!heading.querySelector(".letters")) splitIntoWords(heading);
  const boxes = [...heading.querySelectorAll(".word")].flatMap(splitIntoLetters);

  //x and y = place in the title, up = how high it is now, speed = how fast it moves
  const letters = boxes.map((box) => ({ box, x: 0, y: 0, up: 0, speed: 0, left: null, right: null }));
  const mouse = { x: 0, y: 0 };      //the real mouse. All places are measured in text heights
  const hand = { x: 0, y: 0 };       //follows the mouse softly
  let energy = 0;                    //moving the mouse adds energy. The letters use it up
  let ring = null;                   //the ripple of a serum drop: { x, reach, power }
  let isHere = false;                //the mouse is over the title
  let size = 1, limit = 1;
  let moving = false, lastTime = 0, rest = 0;

  function measure() {
    const frame = heading.getBoundingClientRect();
    size = parseFloat(getComputedStyle(heading).fontSize);
    limit = Math.min(most, part * size);
    for (const letter of letters) {
      const box = letter.box.getBoundingClientRect();
      letter.x = (box.left + box.width / 2 - frame.left) / size;
      letter.y = (box.top + box.height / 2 - frame.top) / size;
      letter.left = letter.right = null;
    }
    //Letters are neighbours if they are close together on the same line
    letters.forEach((letter, i) => {
      const next = letters[i + 1];
      if (!next || Math.abs(next.y - letter.y) > 0.5 || next.x - letter.x > 1.5) return;
      letter.right = next;
      next.left = letter;
    });
  }

  //One small step in time. up = 1 is very high, see show()
  function step() {
    hand.x += (mouse.x - hand.x) * 14 * STEP;
    hand.y += (mouse.y - hand.y) * 14 * STEP;
    energy -= energy * (isHere ? 7 : 17) * STEP;
    if (ring) {
      ring.reach += RING_SPEED * STEP;
      ring.power -= ring.power * 0.9 * STEP;
      if (ring.power < 0.1) ring = null;
    }
    for (const letter of letters) {
      const left = letter.left ?? letter, right = letter.right ?? letter;
      let force = PULL * (left.up + right.up - 2 * letter.up) - BACK * letter.up - CALM * letter.speed;
      force += PUSH * energy * Math.exp(-((letter.x - hand.x) ** 2 + (letter.y - hand.y) ** 2) / WIDTH ** 2);
      if (ring) force += PUSH * ring.power * Math.exp(-(((Math.abs(letter.x - ring.x) - ring.reach) / WIDTH) ** 2));
      letter.force = force;
    }
    for (const letter of letters) {
      letter.speed += letter.force * STEP;
      letter.up += letter.speed * STEP;
    }
  }

  //Moves the boxes. Math.tanh keeps every letter below the limit, without a sudden stop
  function show() {
    const height = (letter) => limit * Math.tanh(letter.up);
    for (const letter of letters) {
      const left = letter.left ?? letter, right = letter.right ?? letter;
      const slope = (height(right) - height(left)) / (Math.max(right.x - left.x, 0.3) * size);
      const bend = -5 * Math.tanh(slope * 9);         //never more than 5 degrees
      letter.box.style.transform = `translateY(${-height(letter)}px) rotate(${bend}deg) skewX(${bend * 0.6}deg)`;
    }
  }

  function nextFrame(time) {
    rest += Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    if (!mayMove()) { energy = 0; ring = null; }      //pause: no new pushes, the letters only sink back
    for (; rest >= STEP; rest -= STEP) step();

    const still = !ring && energy < 0.01 && letters.every((letter) => Math.abs(letter.up) < 0.01 && Math.abs(letter.speed) < 0.05);
    if (still) {
      moving = false;
      heading.classList.remove("is-floating");
      for (const letter of letters) {
        letter.up = letter.speed = 0;
        letter.box.style.transform = "";
      }
      return;
    }
    show();
    requestAnimationFrame(nextFrame);
  }

  function startMoving() {
    if (moving) return;
    moving = true;
    rest = 0;
    measure();                                        //the letters are still now, so their places are correct
    heading.classList.add("is-floating");
    lastTime = performance.now();
    requestAnimationFrame(nextFrame);
  }

  //Where is the mouse in the title?
  function placeInTitle(event) {
    const frame = heading.getBoundingClientRect();
    return { x: (event.clientX - frame.left) / size, y: (event.clientY - frame.top) / size };
  }

  let lastMove = 0;
  heading.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || !mayMove()) return;
    startMoving();
    const place = placeInTitle(event);
    const seconds = Math.max((event.timeStamp - lastMove) / 1000, 0.004);
    lastMove = event.timeStamp;
    if (isHere) {
      const way = Math.hypot(place.x - mouse.x, place.y - mouse.y);
      const fast = Math.min(way / seconds / 30, 1);   //a faster mouse makes a slightly bigger wave
      energy = Math.min(energy + way * (1 + 1.6 * fast), 14);
    } else {
      Object.assign(hand, place);                     //the mouse just came in
    }
    isHere = true;
    Object.assign(mouse, place);
  });
  heading.addEventListener("pointerleave", () => { isHere = false; });

  //Phones: a tap is one push
  heading.addEventListener("click", (event) => {
    if (event.pointerType === "mouse" || !mayMove()) return;
    startMoving();
    Object.assign(mouse, placeInTitle(event));
    Object.assign(hand, mouse);
    isHere = false;                                   //a finger doesn't stay
    energy = 5;
  });

  return {
    //The ripple of a serum drop passes the title. x = where the drop fell, in pixels from the left of the screen
    passRing(x) {
      if (!mayMove()) return;
      startMoving();
      ring = { x: (x - heading.getBoundingClientRect().left) / size, reach: 0, power: 1 };
    },
  };
}
