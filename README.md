<p align="center">
  <img src="media/icon.png" width="128" height="128" alt="The ricochet rabbit">
</p>

<h1 align="center">ricochet for VS Code and Positron</h1>

<p align="center">
  Deploy your Shiny apps, APIs, reports, and scripts to ricochet from your IDE.
</p>

<p align="center">
  <a href="https://docs.ricochet.rs/latest/user/deployment/1a-vs-code-and-positron/">Docs</a>
  ·
  <a href="https://ricochet.rs">Website</a>
  ·
  <a href="https://marketplace.visualstudio.com/items?itemName=ricochet.ricochet-rs">VS Code Marketplace</a>
  ·
  <a href="https://open-vsx.org/extension/ricochet/ricochet-rs">Open VSX</a>
</p>

---

[ricochet](https://ricochet.rs) hosts your R, Julia, and Python apps, APIs, reports, and scripts on the [cloud](https://cloud.ricochet.rs) or your own infrastructure.

The VS Code and Positron extension enables you to deploy to ricochet without ever leaving your IDE.

## Install

1. Search for **ricochet.rs** in the Extensions view and select **Install**.

   <img src="assets/ricochet-rs-extension-marketplace.png" width="411" alt="The ricochet.rs extension in the Extensions view, with its Install button">

2. Open the command palette and run the `Ricochet: Install the ricochet CLI`

   <img src="assets/install-ricochet-cli.png" width="600" alt="The command palette showing the Ricochet: Install the ricochet CLI command">

- Or, install the ricochet CLI, version 1.4.0 or newer.

```sh
curl -fsSL https://raw.githubusercontent.com/ricochet-rs/cli/main/install.sh | sh
```

On Windows, follow the [CLI install guide](https://docs.ricochet.rs/latest/user/deployment/1-ricochet-cli/#installation).

3. Select the rabbit in the activity bar, then select **Add Server** in the **Servers** view and enter your server's URL.
   If you don't have a server, sign in to our public demo instance, [try.ricochet.rs](https://try.ricochet.rs).

   <img src="assets/empty-sidebar.png" width="300" alt="The ricochet sidebar before you add a server, with the Add a server button in the Servers view">

   <img src="assets/add-ricochet-server.png" width="600" alt="The Add a Ricochet server prompt with https://try.ricochet.rs entered as the server URL">

4. Provide a server nickname
   Your browser will open and complete the login flow.

## Deploy

1. Open the root of your project
2. Ensure you have a lockfile (`renv.lock`, `Manifest.toml`, or `uv.lock`)
3. Press **Create \_ricochet.toml** and follow the prompts

   <img src="assets/select-entrypoint.png" width="600" alt="Choosing app.R as the entrypoint to deploy">

   <img src="assets/enter-item-name.png" width="600" alt="Entering jackalope-espresso as the item name">

   <img src="assets/select-item-visibility.png" width="600" alt="Choosing who can open the item: private, internal, or external">

   <img src="assets/ricochet-toml-capture.png" width="352" alt="The new _ricochet.toml with the content, language, and serve settings filled in">

4. Hover over the project section and press the cloud button to deploy

   <img src="assets/deploy-button.png" width="468" alt="The Deploy button in the Project view">

5. View the logs as it deploys

   <img src="assets/deployment-logs.png" width="800" alt="The Ricochet Deploy output showing the deployment logs, next to a notice that the app was deployed">

## What you can do

- Deploy from the **Project** view, watch the package install and startup logs in the **Ricochet Deploy** output, and click any deployment in the **Deployments** view to read its logs.
- Create `_ricochet.toml`, your project's settings file, by choosing your app's main file from a list.
- Catch mistakes in `_ricochet.toml` as you type, and autocomplete any setting.
- Check which files you'll upload in the **Bundle** view before you deploy.
- Run a deployed script or report on demand with the ▶ button in the **Project** view, and watch its output in **Ricochet Task Output** as it runs.

![The ricochet sidebar in VS Code after a deploy, with the Project, Bundle, Deployments, and Servers views](assets/deploy.png)

## Development

```sh
bun install
bun run test
# On a Linux machine without a display, run this under xvfb-run -a
bun run test:host
```

Press <kbd>F5</kbd> in VS Code to try your changes in a new window.

## License

[MIT](LICENSE)
