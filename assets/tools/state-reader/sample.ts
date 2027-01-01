/** A made-up state. No name, ID or secret here is real. */
const SUB = "/subscriptions/00000000-0000-0000-0000-000000000000";
const SHOP = `${SUB}/resourceGroups/rg-shop-prod`;
const NET = `${SUB}/resourceGroups/rg-network-prod`;
const FAKE = "made-up-value";
const marks = (...names: string[]) => names.map((value) => [{ type: "get_attr", value }]);
const main = "azurerm_resource_group.main";
const network = "azurerm_resource_group.network";
const plan = { location: "westeurope", resource_group_name: "rg-shop-prod" };

interface Extra { module?: string; mode?: string; provider?: string }
const resource = (type: string, name: string, instances: object[], extra: Extra = {}) =>
  ({ mode: "managed", type, name, provider: `provider["registry.terraform.io/hashicorp/${type.split("_")[0]}"]`, instances, ...extra });
const one = (attributes: object, dependencies: string[] = [], rest: object = {}) => ({ schema_version: 0, attributes, sensitive_attributes: [], dependencies, ...rest });

const subnet = (key: string, prefix: string) => one({
  id: `${NET}/providers/Microsoft.Network/virtualNetworks/vnet-hub/subnets/snet-${key}`, name: `snet-${key}`, resource_group_name: "rg-network-prod", virtual_network_name: "vnet-hub",
  address_prefixes: [prefix], service_endpoints: key === "app" ? ["Microsoft.Storage"] : [],
}, [network, "azurerm_virtual_network.hub"], { index_key: key });

export const SAMPLE = JSON.stringify({
  version: 4, terraform_version: "1.14.2", serial: 42, lineage: "00000000-0000-0000-0000-000000000000",
  outputs: { shop_url: { value: "https://app-shop-prod.azurewebsites.net", type: "string" }, storage_connection: { value: FAKE, type: "string", sensitive: true } },
  resources: [
    resource("azurerm_client_config", "current", [one({ id: "made-up", tenant_id: "00000000-0000-0000-0000-000000000000" })], { mode: "data" }),
    resource("random_password", "sql", [one({ id: "none", length: 24, result: FAKE, bcrypt_hash: FAKE }, [], { sensitive_attributes: marks("result", "bcrypt_hash") })]),
    resource("azurerm_resource_group", "main", [one({ id: SHOP, name: "rg-shop-prod", location: "westeurope", tags: { env: "prod" } })]),
    resource("azurerm_resource_group", "network", [one({ id: NET, name: "rg-network-prod", location: "westeurope" })]),
    resource("azurerm_virtual_network", "hub", [one({ id: `${NET}/providers/Microsoft.Network/virtualNetworks/vnet-hub`, name: "vnet-hub", location: "westeurope", resource_group_name: "rg-network-prod", address_space: ["10.20.0.0/16"] }, [network])]),
    resource("azurerm_subnet", "this", [subnet("app", "10.20.1.0/24"), subnet("data", "10.20.2.0/24")]),
    resource("azurerm_network_security_group", "app", [one({ id: `${NET}/providers/Microsoft.Network/networkSecurityGroups/nsg-app`, name: "nsg-app", location: "westeurope", resource_group_name: "rg-network-prod" }, [network])]),
    resource("azurerm_storage_account", "this", [one({
      id: `${SHOP}/providers/Microsoft.Storage/storageAccounts/stshopprod`, name: "stshopprod", ...plan, account_tier: "Standard", account_kind: "StorageV2", account_replication_type: "ZRS",
      min_tls_version: "TLS1_2", allow_nested_items_to_be_public: true, public_network_access_enabled: true, is_hns_enabled: false,
      static_website: [{ index_document: "index.html", error_404_document: "" }], primary_access_key: FAKE, secondary_access_key: FAKE, primary_connection_string: FAKE, secondary_connection_string: FAKE,
    }, [main])], { module: "module.storage" }),
    resource("azurerm_storage_container", "images", [one({ id: `${SHOP}/providers/Microsoft.Storage/storageAccounts/stshopprod/blobServices/default/containers/images`, name: "images", storage_account_id: `${SHOP}/providers/Microsoft.Storage/storageAccounts/stshopprod`, container_access_type: "private" }, [main, "module.storage.azurerm_storage_account.this"])], { module: "module.storage" }),
    resource("azurerm_key_vault", "main", [one({ id: `${SHOP}/providers/Microsoft.KeyVault/vaults/kv-shop-prod`, name: "kv-shop-prod", ...plan, sku_name: "standard", tenant_id: "00000000-0000-0000-0000-000000000000", enable_rbac_authorization: true, rbac_authorization_enabled: true, purge_protection_enabled: true, soft_delete_retention_days: 90 }, ["data.azurerm_client_config.current", main])]),
    resource("azurerm_key_vault_secret", "sql", [one({ id: "https://kv-shop-prod.vault.azure.net/secrets/sql-password/0000", name: "sql-password", key_vault_id: `${SHOP}/providers/Microsoft.KeyVault/vaults/kv-shop-prod`, value: FAKE }, ["azurerm_key_vault.main", main, "data.azurerm_client_config.current", "random_password.sql"], { sensitive_attributes: marks("value") })]),
    resource("azurerm_mssql_server", "main", [one({ id: `${SHOP}/providers/Microsoft.Sql/servers/sql-shop-prod`, name: "sql-shop-prod", ...plan, version: "12.0", administrator_login: "sqladmin", administrator_login_password: FAKE, minimum_tls_version: "1.2" }, [main, "random_password.sql"], { sensitive_attributes: marks("administrator_login_password") })]),
    resource("azurerm_mssql_database", "shop", [one({ id: `${SHOP}/providers/Microsoft.Sql/servers/sql-shop-prod/databases/shop`, name: "shop", server_id: `${SHOP}/providers/Microsoft.Sql/servers/sql-shop-prod`, collation: "SQL_Latin1_General_CP1_CI_AS", create_mode: "Default", sku_name: "S1" }, ["azurerm_mssql_server.main", main, "random_password.sql"])]),
    resource("azurerm_service_plan", "main", [one({ id: `${SHOP}/providers/Microsoft.Web/serverFarms/asp-shop-prod`, name: "asp-shop-prod", ...plan, os_type: "Linux", sku_name: "P1v3", zone_balancing_enabled: true }, [main])]),
    resource("azurerm_linux_web_app", "shop", [one({
      id: `${SHOP}/providers/Microsoft.Web/sites/app-shop-prod`, name: "app-shop-prod", ...plan, service_plan_id: `${SHOP}/providers/Microsoft.Web/serverFarms/asp-shop-prod`, app_settings: { SHOP_ENV: "prod", DB_PASSWORD: FAKE },
      site_config: [{ always_on: true, application_stack: [{ ruby_version: "2.7" }] }],
    }, ["azurerm_service_plan.main", "azurerm_mssql_server.main", main, "module.storage.azurerm_storage_account.this", "random_password.sql"], { status: "tainted" })]),
    resource("azurerm_role_assignment", "app_secrets", [one({ id: `${SHOP}/providers/Microsoft.KeyVault/vaults/kv-shop-prod/providers/Microsoft.Authorization/roleAssignments/11111111-1111-1111-1111-111111111111`, name: "11111111-1111-1111-1111-111111111111", scope: `${SHOP}/providers/Microsoft.KeyVault/vaults/kv-shop-prod`, role_definition_name: "Key Vault Secrets User", principal_id: "22222222-2222-2222-2222-222222222222", principal_type: "ServicePrincipal" }, ["azurerm_key_vault.main", "azurerm_linux_web_app.shop", "azurerm_mssql_server.main", "azurerm_service_plan.main", "module.storage.azurerm_storage_account.this", main, "random_password.sql", "data.azurerm_client_config.current"])]),
  ],
});
