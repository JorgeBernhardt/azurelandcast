---
title: Azurerm Change Explorer
description: See what changes when you upgrade the azurerm provider, what to edit in your code, and which properties replace your resources.
tool: azurerm-changes
stage: upgrade
pass:
  from_label: From
  to_label: To
  newest_versions: true
  text: See what to edit in your code and which properties replace your resources.
  action: Compare versions
chooser: true
data: azurerm/changes.json
related_tools: [resource-id-explorer]
---
## Choose how to see it

- **What to do:** the changes grouped by action. Start here if you are not sure.
- **In my code:** your own Terraform code, with a note next to each line that changes.
- **Bars:** each property over time, in color.
- **By version** and **Route:** on the page of each resource. The route only stops at the versions where something changes.

Your choice is remembered in this browser.

## What the colors mean

- **Replaces:** changing the property destroys the resource and creates it again.
- **Sometimes replaces:** it depends on the values, for example when you reduce a size.
- **In place:** the docs mention no replacement.

## Where the data comes from

From the docs and the changelog of every azurerm version since 4.0.0, and from the official upgrade guides. Each item says which one. **Docs only** means that the text changed but the changelog does not report it, so it may be a correction.

We compared version 5.16.0 with the provider's own schema, and 99.4% of the properties matched. The sources can still be wrong or incomplete, so **always check `terraform plan`** before you apply.
