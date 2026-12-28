//Opens and closes the menu on small screens
const menu = document.querySelector(".menu");
const button = document.querySelector(".menu-button");

function setOpen(open) {
  menu.classList.toggle("is-open", open);
  button.setAttribute("aria-expanded", open);
  button.textContent = open ? "Close" : "Menu";
}

button.addEventListener("click", () => setOpen(!menu.classList.contains("is-open")));

//Close it after a choice, with the Escape key, or with a click next to it
menu.querySelector("nav").addEventListener("click", (event) => { if (event.target.matches("a")) setOpen(false); });
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !menu.classList.contains("is-open")) return;
  setOpen(false);
  button.focus();
});
document.addEventListener("click", (event) => { if (!menu.contains(event.target)) setOpen(false); });
