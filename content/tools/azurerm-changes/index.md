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

- **Changes:** what to do, grouped by action. In the list, each resource opens its own changes. On the page of a resource, choose a release on the line to see only that one.
- **In my code:** your own Terraform code, with a note next to each line that changes.

Your choice is remembered in this browser.

## What the marks mean

- **Full, change your code:** something you use may be gone, renamed or now required.
- **Half, be careful:** a new default, or a change that can now recreate the resource.
- **Hollow:** nothing to do. Fewer changes recreate the resource, or there is something new.

The chart compares each release with the one before it. The columns of releases with more than 60 changes are cut, with the number on top.

## What happens when you change a property

- **Replaces:** changing the property destroys the resource and creates it again.
- **Sometimes replaces:** it depends on the values, for example when you reduce a size.
- **In place:** the docs mention no replacement.

## Where the data comes from

From the docs and the changelog of every azurerm version since 4.0.0, and from the official upgrade guides. Each item says which one. **Docs only** means that the text changed but the changelog does not report it, so it may be a correction.

We compared version 5.16.0 with the provider's own schema, and 99.4% of the properties matched. The sources can still be wrong or incomplete, so **always check `terraform plan`** before you apply.
