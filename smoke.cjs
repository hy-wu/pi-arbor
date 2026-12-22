const { app, ipcMain, BrowserWindow } = require("electron");
app
  .whenReady()
  .then(async () => {
    const w = new BrowserWindow({
      show: false,
      width: 1280,
      height: 880,
      webPreferences: { preload: __dirname + "/dist/preload.cjs" },
    });
    const prefs = { location: {root:"/tmp/demo", custom:false} };
    ipcMain.handle("location", (_,reset)=>({root:reset?"/tmp/demo":"/tmp/selected",custom:!reset}));
    const packets = [];
    ipcMain.on("rpc", (_, packet) => packets.push(packet));
    ipcMain.handle("preferences", () => prefs);
    ipcMain.on("save", (_, key, value) => { prefs[key] = value; });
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
                text: "**重点** $E=mc^2$\n\n~~~python\ndef f(x): return x\n~~~",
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
 const density=document.querySelector('select[aria-label="界面密度"]')
 const size=()=>document.querySelector('.card').offsetHeight
 const standard=size()
 density.value='compact'
 density.dispatchEvent(new Event('change',{bubbles:true}))
 await wait()
 if(size()>=standard || count('.card')!==4) throw Error('compact layout')
 const get=q=>document.querySelector(q)
 const style=q=>getComputedStyle(get(q))
 if(size()!==24 || !get('.user svg[aria-label="提问"]') || get('.card b')
    || style('.user').borderTopWidth!=='0px') throw Error('compact node')
 for(const select of document.querySelectorAll('select')){
   if(getComputedStyle(select).borderRadius!=='0px') throw Error('compact select')
   if(CSS.supports('appearance','base-select') && select.options.length){
     const option=getComputedStyle(select.options[0])
     if(option.borderRadius!=='0px'||option.paddingTop!=='2px') throw Error('compact option')
   }
 }
 const row=get('aside button.active')
 if(row.offsetHeight!==22 || !row.title.includes('3 条') ||
    row.querySelector('small').offsetHeight || style('header button').borderRadius!=='0px')
   throw Error('compact explorer')
 const bold=style('article p strong'), body=style('article p')
 if(bold.fontSize!==body.fontSize || bold.color!==body.color || +bold.fontWeight<600)
   throw Error('inline bold')
 const input=get('.composer textarea')
 const original=input.value
 if(!original.includes('重点')) throw Error('branch prompt not restored')
 const type=text=>{
   Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,text)
   input.dispatchEvent(new Event('input',{bubbles:true}))
 }
 type('')
 await wait()
 const key=(opts={})=>input.dispatchEvent(new KeyboardEvent('keydown',{
   key:'Enter',bubbles:true,cancelable:true,...opts
 }))
 if(key() || !key({shiftKey:true}) || !key({isComposing:true})) throw Error('Pi enter')
 if(key({ctrlKey:true,key:'j'}) || input.value!==String.fromCharCode(10)) throw Error('Ctrl+J')
 get('header button:last-child').click()
 get('dialog input[value=ctrl]').click()
 get('dialog form button').click()
 await wait()
 if(!key() || key({ctrlKey:true}) || key({metaKey:true})) throw Error('modified enter')
 type('one')
 key({altKey:true})
 await wait()
 type('two')
 key({altKey:true})
 await wait()
 const select=get('select[aria-label="分支方式"]')
 const choose=async value=>{
   select.value=value
   select.dispatchEvent(new Event('change',{bubbles:true}))
   await wait()
 }
 await choose('custom')
 get('.send').click()
 await wait()
 if(!get('.composer').innerText.includes('请填写摘要提示词')) throw Error('missing validation')
 const prompt=get('[aria-label="摘要提示词"]')
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(prompt,'只保留结论')
 prompt.dispatchEvent(new Event('input',{bubbles:true}))
 type('下一步')
 await wait()
 get('.send').click()
 await wait()
 await choose('summary')
 get('.send').click()
 await wait()
 await choose('arbor')
 get('.send').click()
 await wait()
 await choose('fork')
 if(input.value!==original) throw Error('fork prompt')
 await choose('arborClone')
 if(input.value) throw Error('clone inherited prompt')
 get('.send').click()
 await wait()
 type('/clone')
 get('.send').click()
 await wait()
 if(select.value!=='clone'||input.value) throw Error('clone shortcut')
 get('.send').click()
 await wait()
 type('/fork')
 get('.send').click()
 await wait()
 if(select.value!=='fork'||input.value!==original) throw Error('fork shortcut')
 type('edited draft')
 await choose('branch')
 if(input.value!=='edited draft') throw Error('draft overwritten')
 await choose('fork')
 get('.branch-mode + button').click()
 await wait()
 if(input.value!=='edited draft') throw Error('restore needs confirmation')
 get('.branch-mode + button').click()
 await wait()
 if(input.value!==original) throw Error('explicit restore')
 type('edited draft')
 get('.send').click()
 await wait()
 return values
 })()`);
    if (packets.length !== 8 || packets[0].type !== "run" ||
        packets[1].type !== "followUp" || packets[1].id !== packets[0].id ||
        packets[1].message !== "two") throw Error("Alt+Enter " + JSON.stringify(packets));
    const [custom, plain, arbor] = packets.slice(2).map(p => p.task);
    if (custom.mode !== "summary" || custom.instructions !== "只保留结论" ||
        custom.text !== "下一步" || plain.mode !== "summary" || plain.instructions ||
        plain.text || arbor.mode !== "arbor" || arbor.text) throw Error("summary payload");
    const [selected, active, fork] = packets.slice(5).map(p=>p.task);
    if(selected.mode!=="arborClone" || selected.text || active.mode!=="clone" || active.text ||
      fork.mode!=="fork" || fork.text!=="edited draft" || fork.entry!=="a") throw Error("navigation payloads");
    if (prefs.density !== "compact") throw Error("density not saved");
    await w.loadFile(__dirname + "/dist/index.html");
    await w.webContents.executeJavaScript(`(async()=>{
      await new Promise(r=>setTimeout(r,400))
      const density=document.querySelector('select[aria-label="界面密度"]')
      if(!document.querySelector('dialog input[value=ctrl]').checked) throw Error('restore send mode')
      if(density.value!=='compact') throw Error('restore density')
      density.value='standard'
      density.dispatchEvent(new Event('change',{bubbles:true}))
      await new Promise(r=>setTimeout(r,100))
      if(document.querySelector('.dense')) throw Error('standard layout')
      const get=q=>document.querySelector(q)
      get('header button:last-child').click()
      const change=(name,value)=>{
        const el=get('select[name='+name+']')
        el.value=value
        el.dispatchEvent(new Event('change',{bubbles:true}))
      }
      get('input[value=mono]').click()
      await new Promise(r=>setTimeout(r,150))
      if(getComputedStyle(get('body')).backgroundColor!=='rgb(0, 0, 0)' ||
         getComputedStyle(get('.send')).backgroundColor!=='rgb(255, 255, 255)') throw Error('mono dark')
      change('scheme','light')
      await new Promise(r=>setTimeout(r,150))
      if(getComputedStyle(get('body')).backgroundColor!=='rgb(255, 255, 255)' ||
         getComputedStyle(get('.send')).backgroundColor!=='rgb(0, 0, 0)') throw Error('mono light')
      change('canvasScheme','dark')
      await new Promise(r=>setTimeout(r,120))
      const background=()=>getComputedStyle(get('.react-flow')).backgroundColor
      if(background()!=='rgb(0, 0, 0)'||getComputedStyle(get('body')).backgroundColor!=='rgb(255, 255, 255)') throw Error('independent dark canvas '+background())
      change('canvasScheme','inherit')
      await new Promise(r=>setTimeout(r,120))
      if(background()!=='rgb(255, 255, 255)') throw Error('canvas match')
      change('canvasScheme','dark')
      change('font','serif')
      change('readingSize','18')
      change('language','en')
      get('input[value=iris]').click()
      await new Promise(r=>setTimeout(r,200))
      if(get('dialog h2').textContent!=='Settings'||get('.branch-mode option').textContent!=='pi:Branch · same session') throw Error('language')
      if(getComputedStyle(get('article')).fontSize!=='18px'||getComputedStyle(get('body')).colorScheme!=='light') throw Error('appearance')
      get('.location summary').click()
      get('.location button').click()
      await new Promise(r=>setTimeout(r,400))
      if(get('.location code').textContent!=='/tmp/selected') throw Error('location')
      get('.location button:last-of-type').click()
      await new Promise(r=>setTimeout(r,400))
      if(get('.location code').textContent!=='/tmp/demo') throw Error('location reset')
    })()`);
    if (process.env.ARBOR_PREVIEW) require("fs").writeFileSync(process.env.ARBOR_PREVIEW,(await w.webContents.capturePage()).toPNG());
    await w.loadFile(__dirname + "/dist/index.html");
    await w.webContents.executeJavaScript(`(async()=>{
      await new Promise(r=>setTimeout(r,400))
      const root=document.documentElement
      if(root.dataset.canvasScheme!=='dark'||root.lang!=='en'||root.dataset.font!=='serif'||root.dataset.palette!=='iris'||root.dataset.size!=='18'||root.style.colorScheme!=='light') throw Error('restore appearance')
      const get=q=>document.querySelector(q)
      get('header strong + button').click()
      await new Promise(r=>setTimeout(r,300))
      if(!get('select[aria-label=Board]')) throw Error('board canvas')
      get('header button:last-child').click()
      for(const [name,value] of [['scheme','dark'],['canvasScheme','light']]){
        const field=get('select[name='+name+']')
        field.value=value
        field.dispatchEvent(new Event('change',{bubbles:true}))
      }
      await new Promise(r=>setTimeout(r,200))
      if(getComputedStyle(get('.react-flow')).backgroundColor!=='rgb(243, 246, 250)'||
         getComputedStyle(get('body')).colorScheme!=='dark') throw Error('light board in dark interface')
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
