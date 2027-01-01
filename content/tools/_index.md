---
title: Tools
description: One tool for each moment of managing Azure with Terraform.
stages:
  - id: import
    title: Import
    description: The resource is already in Azure, but not in your code.
  - id: write
    title: Write
    description: You are describing something new.
    next:
      - title: Azurerm Gap Explorer
        description: What Azure already offers and azurerm does not use yet, with the azapi code to cover it.
      - title: Private Endpoint Builder
        description: From an Azure service to the Terraform code for its private endpoint and DNS zone.
  - id: upgrade
    title: Upgrade
    description: A new provider version is out.
  - id: destroy
    title: Destroy
    description: You are about to delete something.
    next:
      - title: Destroy Explorer
        description: What is really deleted, what Azure keeps, and whether you can use the name again.
---
