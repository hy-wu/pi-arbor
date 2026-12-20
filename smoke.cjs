const { app, ipcMain, BrowserWindow } = require("electron");
app
  .whenReady()
  .then(async () => {
    const w = new BrowserWindow({
      show: true,
      width: 1280,
      height: 880,
      webPreferences: { preload: __dirname + "/dist/preload.cjs" },
    });
    ipcMain.handle("preferences", () => ({}));
    ipcMain.handle("sessions", (_, source, id) => ({
      id,
      arbor: {
        warnings: [],
        sessions: [
          {
            cwd: "demo",
            file: "test",
            title: "math",
            id: "demo",
            entries: [
              {
                id: "a",
                role: "user",
                text: "$E=mc^2$\n\n~~~python\ndef f(x): return x\n~~~",
              },
              { id: "b", parentId: "a", role: "assistant", text: "B" },
              { id: "c", parentId: "a", role: "assistant", text: "C" },
            ],
          },
        ],
      },
    }));
    await w.loadFile(__dirname + "/dist/index.html");
    const result = await w.webContents.executeJavaScript(`(async()=>{
 const wait=()=>new Promise(r=>setTimeout(r,400))
 const count=q=>document.querySelectorAll(q).length
 await wait()
 const values=[count('.katex'),count('.hljs-keyword'),count('.card')]
 for(let i=0;i<2;i++){
 document.querySelector('.user .fold')?.click()
 await wait()
 values.push(count('.card'))
 }
 return values
 })()`);
    require("fs").writeFileSync(
      __dirname + "/result.txt",
      JSON.stringify(result),
    );
    app.exit(
      result[0] && result[1] && result.slice(2).join() === "4,2,4" ? 0 : 1,
    );
  })
  .catch((e) => {
    require("fs").writeFileSync(__dirname + "/result.txt", String(e));
    app.exit(1);
  });
