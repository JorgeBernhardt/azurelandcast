/** The page of one resource. */
import { el } from "../../lib/dom";
import type { ChangeData } from "./logic";
import { rangePicker, resourceView, saveCode, savedCode, savedView, viewPicker, type View } from "./views";

const data = JSON.parse(document.getElementById("data")!.textContent!) as ChangeData;
const resource = data.resources[0]!;
const views: View[] = ["advice", "code", "versions", "bars", "map"];
let view = savedView(views);
let code = savedCode();
const output = el("div", { className: "output" });
const paste = el("textarea", { id: "code", rows: 6, spellcheck: false, value: code });
paste.oninput = () => { code = paste.value; saveCode(code); draw(); };
const box = el("details", {}, el("summary", {}, "Paste my Terraform code"), el("label", { htmlFor: "code" }, "It is read in your browser and never sent"), paste);
const range = rangePicker(data.versions, draw);
function draw(): void {
  box.hidden = view !== "code";
  output.replaceChildren(...resourceView(view, resource, { data, from: range.from, to: range.to, code }));
}
document.getElementById("tool")!.replaceChildren(range.element, viewPicker(views, view, (v) => { view = v; draw(); }), box, output);
draw();
