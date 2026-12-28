//The pearl slides through the glass tube once, when the visitor scrolls to it.
//Without this file the pearl is already in its final place, so the page still makes sense.
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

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
