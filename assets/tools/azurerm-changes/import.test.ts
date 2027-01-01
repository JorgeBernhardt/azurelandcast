import { expect, it } from "vitest";
import { checkId, importFiles } from "./import";

const RG = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups";
const EXAMPLE = `${RG}/mygroup1/providers/Microsoft.KeyVault/vaults/vault1`;

it("fixes the casing of the fixed words, not of the names", () =>
  expect(checkId(`${RG.replace("G", "g")}/RG-Prod/providers/microsoft.keyvault/Vaults/KV-Prod`, EXAMPLE)).toEqual({ id: `${RG}/RG-Prod/providers/Microsoft.KeyVault/vaults/KV-Prod` }));
it("warns when the ID is of something else", () =>
  expect(checkId(`${RG}/rg/providers/Microsoft.Network/virtualNetworks/v`, EXAMPLE).warning).toContain("expects a Microsoft.KeyVault/vaults"));
it("accepts IDs that are not from Resource Manager", () =>
  expect(checkId("https://kv.vault.azure.net/secrets/a/1", "https://example-keyvault.vault.azure.net/secrets/example/f")).toEqual({ id: "https://kv.vault.azure.net/secrets/a/1" }));
it("passes the ID through tfvars", () => {
  const [block, , values] = importFiles("azurerm_key_vault", EXAMPLE);
  expect(block!.code).toContain("to = azurerm_key_vault.vault1\n  id = var.import_ids[\"vault1\"]");
  expect(values).toEqual({ name: "terraform.tfvars", code: `import_ids = {\n  vault1 = "${EXAMPLE}"\n}` });
});
