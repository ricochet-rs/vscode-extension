import { describe, expect, it } from "vitest";
import { installCommand } from "./install.js";

describe("installCommand", () => {
  it("pipes the shell installer to sh in the default shell on macOS and Linux", () => {
    for (const platform of ["darwin", "linux"] as const) {
      const install = installCommand(platform);
      expect(install.shell).toBeUndefined();
      expect(install.command).toBe(
        "curl -fsSL https://raw.githubusercontent.com/ricochet-rs/cli/main/install.sh | sh",
      );
    }
  });

  it("runs the PowerShell installer in PowerShell on Windows", () => {
    const install = installCommand("win32");
    expect(install.shell).toBe("powershell.exe");
    expect(install.command).toBe(
      "curl.exe -fsSL https://raw.githubusercontent.com/ricochet-rs/cli/main/install.ps1 -o install.ps1; .\\install.ps1; Remove-Item install.ps1",
    );
  });

  it("installs from the main branch, which always carries the latest release", () => {
    for (const platform of ["darwin", "linux", "win32"] as const) {
      expect(installCommand(platform).command).toContain("/ricochet-rs/cli/main/");
    }
  });
});
