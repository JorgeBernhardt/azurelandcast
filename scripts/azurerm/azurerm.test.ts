import { describe, expect, it } from "vitest";
import { applyVersion, changelogOf, compareVersions, problems, type Resource } from "./history.ts";
import { effectOf, parseDoc, type Effect, type ParsedDoc } from "./parse.ts";

describe("effectOf", () => {
  it.each<[string, string[], Effect]>([
    ["(Required) The name. Changing this forces a new resource to be created.", [], "replace"],
    ["(Optional) Is it on? Changing this forces a new Widget to be created. Defaults to `false`.", [], "replace"],
    ["(Required) The ID of the thing Changing this forces a new resource to be created.", [], "replace"],
    ["(Required) The place. Changing the location/region forces a new resource to be created.", [], "replace"],
    ["(Optional) A map of tags.", [], "update"],
    ["(Required) The version for the new server.", [], "update"],
    ["(Optional) The query, recorded as a new set of series.", [], "update"],
    ["(Optional) The SKU.", ["~> **Note:** Downgrading the SKU will force a new resource to be created."], "conditional"],
    ["(Optional) The plugin.", ["~> **Note:** Changing `plugin` forces a new resource to be created, except when upgrading from `a` to `b`."], "conditional"],
    ["(Optional) The size.", ["-> **Note:** Decreasing `size_gb` forces a new resource to be created."], "conditional"],
    ["(Optional) The ID.", ["~> **Note:** Changing `disk_id` forces a new resource to be created."], "replace"],
  ])("%s %j", (description, notes, effect) => expect(effectOf(description, notes)).toBe(effect));
});

const PAGE = `# azurerm_other_title

## Example Usage

\`\`\`hcl
resource "azurerm_widget" "example" {}
\`\`\`

## Arguments Reference

* \`name\` - (Required) The name. Changing this forces a new resource to be created.

* \`mode\` - (Optional) The mode:
  * \`fast\` - Goes fast.

* \`rule\` - (Optional) A \`rule\` block as defined below.

---

A \`rule\` block supports the following:

* \`port\` - (Required) The port.

## Attributes Reference

* \`id\` - The ID.
`;

it("parseDoc takes the name from the file, reads arguments and blocks, and leaves out values and attributes", () => {
  expect(parseDoc(PAGE, "website/docs/r/widget.html.markdown")).toEqual({ name: "azurerm_widget", properties: { mode: "update", name: "replace", rule: "update", "rule.port": "update" } });
});

describe("history", () => {
  const doc = (properties: Record<string, Effect>, name = "azurerm_widget"): ParsedDoc => ({ name, properties });
  const LOG = "## 1.1.0 (Today)\n\n* `azurerm_widget` - `size` can now be updated in-place\n* `azurerm_widget` - `kind` is now ForceNew\n\n## 1.0.0\n\n* `azurerm_widget` - `name` is now ForceNew";
  it("records what changes, and whether the changelog reports it", () => {
    const state = new Map<string, Resource>();
    applyVersion(state, [doc({ name: "replace", size: "replace", port: "replace", kind: "replace", old: "update" }), doc({ a: "update" }, "azurerm_gone")], "1.0.0", new Map(), true);
    const s = applyVersion(state, [doc({ name: "replace", size: "update", port: "update", kind: "replace", fresh: "update" }), doc({ a: "update" }, "azurerm_new")], "1.1.0", changelogOf(LOG, "1.1.0"), false);
    expect(s).toMatchObject({ newResources: ["azurerm_new"], removedResources: ["azurerm_gone"] });
    const p = state.get("azurerm_widget")!.properties;
    expect(p.size!.changes).toEqual([{ version: "1.1.0", from: "replace", to: "update", confirmed: true }]);
    expect(p.port!.changes![0]!.confirmed).toBe(false);
    expect(p.kind).toEqual({ effect: "replace", changelog: ["1.1.0"] });
    expect(p.name).toEqual({ effect: "replace" });
    expect([p.old!.removed, p.fresh!.since]).toEqual(["1.1.0", "1.1.0"]);
  });
  it("sorts versions by number", () => expect(["4.10.0", "4.9.0", "5.0.0"].sort(compareVersions)).toEqual(["4.9.0", "4.10.0", "5.0.0"]));
  it("stops when properties vanish or pages cannot be read", () => {
    const many = (n: number) => doc(Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, "update" as Effect])));
    const state = new Map<string, Resource>();
    applyVersion(state, [many(100)], "1.0.0", new Map(), true);
    expect(problems(state, [many(98)], 1, false)).toEqual([]);
    expect(problems(state, [many(80)], 1, false)).toHaveLength(1);
    expect(problems(state, [many(100)], 2, false)).toHaveLength(1);
    expect(problems(state, [many(50), many(50)], 2, false)).toHaveLength(1);
  });
});
