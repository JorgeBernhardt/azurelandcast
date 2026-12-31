---
title: Azure Resource ID Explorer
description: Break down Azure resource IDs and generate Terraform import blocks, Azure CLI and PowerShell commands.
tool: resource-id-explorer
category: Resource Management
related_tools: []
---
## What you can paste

- Resource IDs for resources, resource groups, subscriptions and management groups.
- Child resources (`virtualNetworks/subnets`) and extension resources (locks, role assignments, diagnostic settings).
- URLs from the Azure portal and `management.azure.com`.
- Several IDs at once, one per line, including lines copied from JSON.

## About import blocks

`import` blocks need Terraform 1.5 or later, or 1.6 or later when the ID comes from a variable. To generate the resource configuration, run `terraform plan -generate-config-out=generated.tf` and review the result.

The azurerm provider treats IDs as case-sensitive. This tool fixes the casing of `resourceGroups` and of the resource types it knows, and tells you when it does.
