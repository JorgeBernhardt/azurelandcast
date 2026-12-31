import {
  buildResourceId, cliCommand, parseResourceId, powershellCommand, splitInput, terraformFiles,
  type CodeFile, type ImportItem, type ParsedId,
} from "./logic";

const S = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-hub-prod/providers";
const EXAMPLE = `${S}/Microsoft.Network/virtualNetworks/vnet-hub/subnets/snet-app\n${S}/Microsoft.KeyVault/vaults/kv-hub-prod`;

type Child = Node | string;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], "style">> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function codeBlock(file: CodeFile): HTMLElement {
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

const root = document.getElementById("tool")!;
const input = el("textarea", { id: "ids", rows: 4, spellcheck: false, placeholder: "/subscriptions/…/resourceGroups/…/providers/…" });
const provider = el("select", { id: "provider" }, el("option", { value: "azurerm" }, "azurerm"), el("option", { value: "azapi" }, "azapi"));
const tfvars = el("input", { type: "checkbox", id: "tfvars", checked: true });
const status = el("p", { className: "status" });
status.setAttribute("role", "status");
const parsedView = el("div");
const codeView = el("div");
const chosen = new Map<string, string>(); // Terraform type chosen per ID

function resourceView(r: ParsedId): HTMLElement {
  const path = el("ol", { className: "path" });
  r.segments.forEach((s) => path.append(el("li", {}, el("span", {}, s.label), el("b", {}, s.value))));
  const facts = el("dl", {}, el("dt", {}, "Type"), el("dd", {}, r.type), el("dt", {}, "Parent"), el("dd", {}, r.parentId ?? "None"));
  const view = el("article", {}, path, facts);
  r.warnings.forEach((w) => view.append(el("p", { className: "warning" }, w)));
  if (provider.value === "azurerm" && r.terraformTypes.length > 1) {
    const select = el("select", {}, ...r.terraformTypes.map((t) => el("option", { value: t }, t)));
    select.value = chosen.get(r.id) ?? r.terraformTypes[0]!;
    select.onchange = () => { chosen.set(r.id, select.value); renderCode(); };
    view.append(el("label", { className: "choice" }, "This ID matches several Terraform resources. Choose one: ", select));
  }
  return view;
}

let resources: ParsedId[] = [];

function renderCode(): void {
  codeView.replaceChildren();
  if (!resources.length) return;
  const items: ImportItem[] = [];
  const skipped: string[] = [];
  for (const r of resources) {
    const type = provider.value === "azapi" ? (r.kind === "subscription" ? undefined : "azapi_resource") : chosen.get(r.id) ?? r.terraformTypes[0];
    if (type) items.push({ resource: r, terraformType: type }); else skipped.push(r.type);
  }
  codeView.append(el("h2", {}, "Terraform"));
  if (skipped.length) {
    const hint = provider.value === "azurerm" ? " Try azapi." : "";
    codeView.append(el("p", { className: "warning" }, `No import block for: ${[...new Set(skipped)].join(", ")}.${hint}`));
  }
  terraformFiles(items, tfvars.checked).forEach((f) => codeView.append(codeBlock(f)));
  codeView.append(
    el("h2", {}, "Command line"),
    codeBlock({ name: "Azure CLI", code: resources.map(cliCommand).join("\n") }),
    codeBlock({ name: "PowerShell", code: resources.map(powershellCommand).join("\n") }),
  );
}

function render(): void {
  resources = [];
  const seen = new Set<string>();
  const nodes: HTMLElement[] = [];
  let errors = 0;
  splitInput(input.value).forEach((line) => {
    try {
      const r = parseResourceId(line);
      if (seen.has(r.id.toLowerCase())) return;
      seen.add(r.id.toLowerCase());
      resources.push(r);
      nodes.push(resourceView(r));
    } catch (e) {
      errors++;
      nodes.push(el("article", { className: "error" }, el("code", {}, line), el("p", {}, (e as Error).message)));
    }
  });
  status.textContent = nodes.length ? `Valid: ${resources.length}. With errors: ${errors}.` : "";
  parsedView.replaceChildren(...nodes);
  renderCode();
}

function builder(): HTMLElement {
  const field = (id: string, text: string, placeholder: string) => {
    const box = el("input", { id, placeholder, spellcheck: false, autocomplete: "off" });
    return { box, view: el("div", {}, el("label", { htmlFor: id }, text), box) };
  };
  const sub = field("b-sub", "Subscription", "00000000-0000-0000-0000-000000000000");
  const rg = field("b-rg", "Resource group", "rg-hub-prod");
  const type = field("b-type", "Type", "Microsoft.Network/virtualNetworks/subnets");
  const name = field("b-name", "Name (parent/child)", "vnet-hub/snet-app");
  const error = el("p", { className: "warning", hidden: true });
  error.setAttribute("role", "alert");
  const add = el("button", { type: "button" }, "Add to list");
  add.onclick = () => {
    const v = (f: { box: HTMLInputElement }) => f.box.value.trim();
    try {
      const id = buildResourceId({ subscriptionId: v(sub), resourceGroup: v(rg), type: v(type), name: v(name) });
      input.value = [input.value.trim(), id].filter(Boolean).join("\n");
      error.hidden = true;
      render();
      input.focus();
    } catch (e) { error.textContent = (e as Error).message; error.hidden = false; }
  };
  return el("details", {}, el("summary", {}, "Build an ID from its parts"),
    el("div", { className: "fields" }, sub.view, rg.view, type.view, name.view), error, add);
}

const example = el("button", { type: "button", className: "quiet" }, "Load example");
example.onclick = () => { input.value = EXAMPLE; render(); };
input.oninput = render;
provider.onchange = render;
tfvars.onchange = renderCode;

root.replaceChildren(
  el("div", { className: "bar" }, el("label", { htmlFor: "ids" }, "Resource IDs or portal URLs, one per line"), example),
  input,
  el("div", { className: "bar options" },
    el("label", {}, "Provider ", provider), el("label", {}, tfvars, " Pass IDs through tfvars")),
  builder(), status, parsedView, codeView,
);
