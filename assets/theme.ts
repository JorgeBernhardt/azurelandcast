// Loaded in <head>, before first paint, so the page does not flash.
// The site is dark by default; light mode is a remembered choice.
type Theme = "light" | "dark";
const KEY = "theme";
const root = document.documentElement;
const current = (): Theme => (root.dataset.theme === "light" ? "light" : "dark");

// Match the browser bar on mobile to the page.
const paintBar = () => document.querySelector("meta[name=theme-color]")
  ?.setAttribute("content", current() === "dark" ? "#050507" : "#ffffff");

try {
  if (localStorage.getItem(KEY) === "light") root.dataset.theme = "light";
} catch { /* no storage: stay dark */ }
paintBar();

document.addEventListener("DOMContentLoaded", () => {
  const button = document.querySelector<HTMLButtonElement>("#theme");
  if (!button) return;
  // The icon shows the current theme (moon or sun, drawn in CSS); the label says what a click does.
  const label = () => {
    const text = current() === "dark" ? "Switch to light mode" : "Switch to dark mode";
    button.setAttribute("aria-label", text);
    button.title = text;
  };
  button.onclick = () => {
    const next: Theme = current() === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch { /* applies to this page only */ }
    paintBar();
    label();
  };
  label();
  button.hidden = false;
});
