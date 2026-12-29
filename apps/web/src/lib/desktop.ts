type TauriInternals = {
  invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
};

function internals(): TauriInternals {
  const bridge = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  if (!bridge) throw new Error("Desktop bridge is unavailable");
  return bridge;
}

/** Open a local desktop folder in the system file explorer (permission is scoped to app data). */
export async function openLocalFolder(path: string): Promise<void> {
  await internals().invoke("plugin:opener|open_path", { path, with: null });
}

/** Force-destroy the main window. When the last window is destroyed Tauri exits and stops the local server. */
export async function quitDesktopApp(): Promise<void> {
  await internals().invoke("plugin:window|destroy", { label: "main" });
}
