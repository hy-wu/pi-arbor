const { app, BrowserWindow } = require("electron");
require("./dist/main.cjs");
app.on("browser-window-created", (_, w) =>
  w.webContents.once("did-finish-load", async () => {
    try {
      const report = await w.webContents.executeJavaScript(`(async()=>{
 const wait=()=>new Promise(r=>setTimeout(r,450))
 const btn=s=>[...document.querySelectorAll('button')].find(x=>x.innerText===s)
 for(let i=0;i<30&&!document.querySelector('.chunk');i++)await wait()
 const count=()=>document.querySelector('footer')?.innerText
 const out=[count(),!!document.querySelector('.stats')]
 document.querySelector('.chunk').click();await wait();out.push(count())
 btn('精简').click();await wait();out.push(count())
 btn('超会话画布').click();await wait();out.push(document.querySelectorAll('.react-flow__node').length,document.querySelectorAll('.react-flow__edge').length)
 document.querySelector('.react-flow__node[data-id^="server-a:"]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await wait();out.push(count())
 return out
})()`);
      console.log(JSON.stringify(report));
      require("fs").writeFileSync(
        __dirname + "/report.json",
        JSON.stringify(report),
      );
      app.exit(report.at(-1) ? 0 : 1);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  }),
);
