---
name: create-customer-form-version
description: Create a new Vega customer-form version as an independent copy of a specified existing version. Use only when the user explicitly asks to create a new customer-form version.
---

# Create a customer form version

1. Read the repository's `AGENTS.md` and the customer-form architecture and deployment documentation.
2. Ask the user for the source version if it is not specified. List `apps/customer-form/v*` and propose the next unused integer version.
3. Copy the source version directory into the new version directory, excluding `dist` and `node_modules`. Never overwrite an existing version.
4. Change the copied `package.json` name to `@vega/customer-form-vN` and the Vite base to `/customer-form/vN/`. Preserve the source version's independent code, tests, configuration and dependencies.
5. Run `npm install --ignore-scripts` to update the workspace lockfile. Do not activate the new version: an administrator selects it in the maintenance page after deployment.
6. Follow the repository's required typecheck, lint, test and build instructions. Verify that the new build and version-specific direct link work.
