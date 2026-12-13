/**
 * Installing the `ricochet` CLI with the official installers.
 *
 * The commands match the Installation section of the docs' ricochet CLI page. The installers on
 * the CLI's `main` branch are bumped with every release, so they always install the latest one.
 */

export interface InstallCommand {
  /** The shell to run `command` in, or undefined for the user's default shell. */
  readonly shell: string | undefined;
  readonly command: string;
}

const UNIX: InstallCommand = {
  shell: undefined,
  command: "curl -fsSL https://raw.githubusercontent.com/ricochet-rs/cli/main/install.sh | sh",
};

const WINDOWS: InstallCommand = {
  shell: "powershell.exe",
  command:
    "curl.exe -fsSL https://raw.githubusercontent.com/ricochet-rs/cli/main/install.ps1 -o install.ps1; .\\install.ps1; Remove-Item install.ps1",
};

export function installCommand(platform: NodeJS.Platform): InstallCommand {
  return platform === "win32" ? WINDOWS : UNIX;
}
