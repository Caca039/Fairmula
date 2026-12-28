//The pearl in the glass tube waits on the left. When we can see the tube, the pearl slides to the planned price once
export function slidePearl(carrier) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;     //the pearl is already in its place
  carrier.classList.add("is-waiting");
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    carrier.classList.remove("is-waiting");      //the CSS moves the pearl
    watcher.disconnect();
  }, { rootMargin: "0px -25% -25% 0px" });
  watcher.observe(carrier);
}
