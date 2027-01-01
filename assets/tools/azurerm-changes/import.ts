/** The import block of one resource, from its real ID or from the example of the provider docs. */
import { el } from "../../lib/dom";
import { codeBlock } from "../../lib/code";
import { hcl, label, parseResourceId, type CodeFile } from "../resource-id-explorer/logic";

const isArm = (id: string) => /^\/(subscriptions|providers)\//i.test(id) && !id.includes("|");
const typeOf = (id: string) => { try { return parseResourceId(id).type; } catch { return ""; } };

/** Checks a pasted ID against the example and fixes its casing, because azurerm is case-sensitive. */
export function checkId(input: string, example: string): { id: string; warning?: string } {
  const text = input.trim().replace(/^["']|["'],?$/g, "");
  if (!isArm(example)) return { id: text };
  let parsed;
  try { parsed = parseResourceId(text); } catch (e) { return { id: text, warning: (e as Error).message }; }
  const expected = typeOf(example);
  if (expected && expected.toLowerCase() !== parsed.type.toLowerCase()) return { id: parsed.id, warning: `This ID is a ${parsed.type}, and this resource expects a ${expected}.` };
  const model = example.split("/");
  const parts = parsed.id.split("/");
  // Same type and same length: the fixed words sit in the same places.
  return { id: model.length === parts.length ? parts.map((p, i) => (p.toLowerCase() === model[i]!.toLowerCase() ? model[i] : p)).join("/") : parsed.id };
}

export function importFiles(type: string, id: string): CodeFile[] {
  const name = label(id.replace(/[/|]+$/, "").split(/[/|]/).at(-1)!);
  const key = /^r?_?[0-9a-f]{8}_[0-9a-f]{4}_/.test(name) ? "this" : name;
  return [
    { name: "imports.tf", code: `import {\n  to = ${type}.${key}\n  id = var.import_ids["${key}"]\n}` },
    { name: "variables.tf", code: 'variable "import_ids" {\n  description = "Resource IDs of the resources to import."\n  type        = map(string)\n}' },
    { name: "terraform.tfvars", code: `import_ids = {\n  ${key} = ${hcl(id)}\n}` },
  ];
}

/** How to find the ID. The CLI can only filter by the types of the first level. */
function findCommand(example: string): string | undefined {
  const type = isArm(example) ? typeOf(example) : "";
  if (type === "Microsoft.Resources/resourceGroups") return 'az group list --query "[].id" --output tsv';
  return type.split("/").length === 2 && /\/resourceGroups\//i.test(example) ? `az resource list --resource-type ${type} --query "[].id" --output tsv` : undefined;
}

export function importView(type: string, example: string, given: string): HTMLElement {
  const input = el("input", { id: "azure-id", type: "text", value: given, placeholder: example, spellcheck: false, autocomplete: "off" });
  const warning = el("p", { className: "warning", hidden: true });
  warning.setAttribute("role", "alert");
  const status = el("p", { className: "status" });
  const files = el("div");
  const draw = () => {
    const checked = input.value.trim() ? checkId(input.value, example) : { id: example };
    warning.textContent = checked.warning ?? "";
    warning.hidden = !checked.warning;
    status.textContent = input.value.trim() ? "" : "This is the example ID of the provider docs. Paste yours to get your code.";
    files.replaceChildren(...importFiles(type, checked.id).map(codeBlock));
  };
  input.oninput = draw;
  draw();
  const command = findCommand(example);
  return el("div", {}, el("label", { htmlFor: "azure-id" }, "Its ID in Azure, or its portal URL"), input, warning, status, files,
    ...(command ? [el("h3", { className: "find-id" }, "Don’t have the ID?"), codeBlock({ name: "Azure CLI", code: command })] : []),
    el("h3", { className: "find-id" }, "Then let Terraform write the resource"), codeBlock({ name: "Terminal", code: "terraform plan -generate-config-out=generated.tf" }));
}
