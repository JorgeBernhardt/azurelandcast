---
title: Terraform State Reader
description: Open your Terraform state and see what it manages, what it exposes, and what happens if you move, change, upgrade or destroy each resource.
tool: state-reader
stage: state
pass:
  from_label: You have
  from: A state file
  to_label: You get
  to: Answers
  text: See what your state manages, where it holds secrets, and what each resource needs before you touch it.
  action: Read my state
data: azurerm/state.json
related_tools: [azurerm-changes, resource-id-explorer]
---
## Your state stays with you

The file is read in your browser. This page cannot send anything: its security policy blocks every network request. Secret values are dropped while reading, so they are never shown, and nothing is saved when you close the page.

Still, a state holds passwords and keys in plain text. Delete the copy you opened when you finish.

## What you can open

- The output of `terraform state pull`, which also works with a remote backend.
- A `terraform.tfstate` file, from Terraform 0.12 or later.

## What a state does not say

- **Your azurerm version.** You choose it when you look at an upgrade.
- **What you wrote in your code.** A state has every value, also the ones that Terraform or Azure filled in.
- **What changed in Azure since the last apply.** Only `terraform plan` can tell.
- **`prevent_destroy`.** It lives in your code.

Secrets are found by the marks Terraform keeps and by the name of the property, so there may be others.
