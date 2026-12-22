import { tasks } from "./rpc";
import { prefs, writePref, setLocation } from "./preferences";
import * as vscode from "vscode";
import { request } from "./remote";
export function activate(ctx: vscode.ExtensionContext) {
  ctx.subscriptions.push(
    vscode.commands.registerCommand("piArbor.open", (target?: string) => {
      const authority = vscode.workspace.workspaceFolders?.[0]?.uri.authority;
      const source =
        target === "server-a" || target === "server-wsl"
          ? target
          : authority === "ssh-remote+server-a"
            ? "server-a"
            : authority === "ssh-remote+server-wsl"
              ? "server-wsl"
              : "local";
      const dir = vscode.Uri.joinPath(ctx.extensionUri, "dist");
      const panel = vscode.window.createWebviewPanel(
        "piArbor",
        "Pi Arbor",
        vscode.ViewColumn.Active,
        {
          enableScripts: true,
          localResourceRoots: [dir],
          retainContextWhenHidden: true,
        },
      );
      const w = panel.webview;
      const uri = (f: string) => w.asWebviewUri(vscode.Uri.joinPath(dir, f));
      const jobs = tasks((v) => w.postMessage(v));
      panel.onDidDispose(() => jobs.dispose());
      w.onDidReceiveMessage(async (m) => {
        if (m?.type === "location") {
          try {
            const pick = m.reset ? undefined : await vscode.window.showOpenDialog({
              canSelectFolders: true, canSelectFiles: false, canSelectMany: false,
              defaultUri: vscode.Uri.file(prefs().location.root),
            });
            if (!m.reset && !pick) return;
            if (pick && pick[0].scheme !== "file") throw Error("Select a local folder");
            w.postMessage({ locationResult: setLocation(pick?.[0].fsPath) });
          } catch (error) { w.postMessage({ locationError: String(error) }); }
          return;
        }
        if (m.type === "run" || m.type === "stop" || m.type === "followUp") {
          if (!vscode.workspace.isTrusted) {
            w.postMessage({
              job: m.id,
              event: { done: true, error: "需要受信任的工作区" },
            });
            return;
          }
          jobs.handle(m);
        }
        if (m?.type === "preferences") w.postMessage({ prefs: prefs() });
        if (m?.type === "save") writePref(m.key, m.value);
        if (m?.type === "sessions")
          request(m.source, m.id).then((r) =>
            w.postMessage({ ...r, slot: m.slot }),
          );
      });
      w.html = `<!doctype html><html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src ${w.cspSource} 'unsafe-inline';font-src ${w.cspSource};script-src ${w.cspSource};"><link rel="stylesheet" href="${uri("ui.css")}"><div id="root" data-source="${source}"></div><script src="${uri("ui.js")}"></script></html>`;
    }),
  );
}
