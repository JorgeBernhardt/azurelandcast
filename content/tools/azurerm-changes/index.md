---
title: Azurerm Change Explorer
description: See what changes when you upgrade the azurerm Terraform provider, and which properties replace your resources.
tool: azurerm-changes
category: Terraform
data: azurerm/changes.json
related_tools: [resource-id-explorer]
---
## How to read it

- **Replaces:** changing the property destroys the resource and creates it again.
- **Sometimes replaces:** it depends on the values, for example when you reduce a size.
- **In place:** the docs mention no replacement.
- **Docs only:** the text changed, but the provider changelog does not report it. It may only be a correction of the docs.

## Where the data comes from

It is read from the docs of every azurerm version since 4.0.0. We compared version 5.16.0 with the provider's own schema, and 99.4% of the properties matched. The docs can still be wrong, and some replacements are decided at plan time, so **always check `terraform plan`** before you apply.
