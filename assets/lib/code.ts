import { el } from "./dom";

/** A file with its name and a button to copy it. */
export function codeBlock(file: { name: string; code: string }): HTMLElement {
  const button = el("button", { type: "button", className: "quiet" }, "Copy");
  button.setAttribute("aria-label", `Copy ${file.name}`);
  button.onclick = async () => {
    try { await navigator.clipboard.writeText(file.code); button.textContent = "Copied"; }
    catch { button.textContent = "Copy failed"; }
    setTimeout(() => (button.textContent = "Copy"), 1600);
  };
  const pre = el("pre", { tabIndex: 0 }, el("code", {}, file.code));
  return el("section", { className: "code" }, el("header", {}, el("h3", {}, file.name), button), pre);
}
