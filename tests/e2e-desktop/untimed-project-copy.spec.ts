import {test,expect} from '@playwright/test';
import {cpSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {launch,desktopCall,stubFolderDialog,rememberChosenSession,chosenSessionId,documentAction} from './project-flow.fixtures';
import type {Unit} from '../../src/db/desktop/units';
const userBaseline=process.env.JIEYU_1B7_USER_BASELINE;
for(const locale of ['en-US','zh-CN'] as const){
  test(`1b7 project-copy long text media lifecycle and reopen ${userBaseline?'user':'synthetic'} ${locale}`,async()=>{
    const baseline=userBaseline??process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if(!baseline)throw new Error('1b7 project baseline is missing');
    const copy=mkdtempSync(join(tmpdir(),'jieyu-1b7-copy-'));
    cpSync(baseline,copy,{recursive:true});rmSync(join(copy,'.jieyu.lock'),{recursive:true,force:true});
    let app=await launch('1b7-copy',undefined,undefined,[],locale);
    try{
      let page=await app.firstWindow();await page.setViewportSize({width:1600,height:1000});
      await stubFolderDialog(app,copy);await rememberChosenSession(app);
      await page.getByRole('button',{name:/^(Open folder|打开文件夹)$/}).click();
      await expect.poll(()=>chosenSessionId(app).catch(()=>'' )).not.toBe('');
      let session=await chosenSessionId(app);
      const manuscripts=await desktopCall<{id:string;title:Record<string,string>;mediaId:string|null}[]>(page,session,'manuscripts.list',{});
      const selected=manuscripts.find(row=>row.mediaId!==null);if(!selected?.mediaId)throw new Error('copy has no recording manuscript');
      const media=await desktopCall<{id:string;relpath:string}[]>(page,session,'media.list',{});
      const original=media.find(row=>row.id===selected.mediaId)!;
      const hash=(file:string)=>createHash('sha256').update(readFileSync(join(copy,file))).digest('hex');
      const hashes=media.map(row=>[row.relpath,hash(row.relpath)]);
      await page.getByRole('button',{name:Object.values(selected.title)[0]??selected.id,exact:true}).click();
      await page.getByRole('link',{name:/^(Transcription|转写)$/}).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      const layers=await desktopCall<{id:string;tierType:string;contentType:string}[]>(page,session,'layers.list',{manuscriptId:selected.id});
      const layer=layers.find(row=>row.tierType==='time-aligned'&&row.contentType==='transcription');if(!layer)throw new Error('copy has no transcription owner');
      const before=await desktopCall<Unit[]>(page,session,'units.list',{layerId:layer.id});
      const notes=await desktopCall(page,session,'notes.list',{manuscriptId:selected.id});
      const longText=('na mi 𠀀 la ŋe. '.repeat(120))+'\nPreserve this second line.';
      await page.getByRole('button',{name:/^(Paste text|粘贴文字)$/}).click();
      const paste=page.getByRole('dialog');await paste.getByRole('textbox').fill(`${longText}\n\nsecond new paragraph`);
      await paste.getByRole('button',{name:/^(Create 2 paragraphs|新建 2 段)$/}).click();await expect(paste).toHaveCount(0);
      const rows=await desktopCall<Unit[]>(page,session,'units.list',{layerId:layer.id});
      expect(rows.filter(row=>before.some(old=>old.id===row.id))).toEqual(before);
      expect(rows.filter(row=>!before.some(old=>old.id===row.id)).map(row=>({text:row.text,startMs:row.startMs,endMs:row.endMs}))).toEqual([{text:longText,startMs:null,endMs:null},{text:'second new paragraph',startMs:null,endMs:null}]);
      const pending=page.getByRole('button',{name:/^(Pending alignment|待对齐) ·/}).first();
      if(await pending.isVisible())await pending.click();
      for(const theme of ['light','dark']){
        await page.evaluate(value=>{document.documentElement.dataset.theme=value;},theme);
        await page.setViewportSize({width:theme==='dark'?900:1600,height:900});
        await page.screenshot({path:test.info().outputPath(`1b7-project-copy-${locale}-${theme}.png`)});
      }
      await page.setViewportSize({width:1600,height:1000});
      await page.getByRole('button',{name:/^(Manuscripts|稿件)$/}).click();
      await page.locator('.desktop-tx-context').getByRole('button',{name:/^(Unlink recording|解除录音关联)$/}).click();
      await page.getByRole('dialog').getByRole('button',{name:/^(Confirm unlink|确认解除)$/}).click();
      await expect(page.locator('.desktop-tx-workspace')).toHaveClass(/is-no-audio/);
      expect(await desktopCall(page,session,'units.list',{layerId:layer.id})).toEqual(rows);
      await documentAction(page,/^(Attach recording|关联录音)$/);
      const attach=page.getByRole('dialog');await attach.getByLabel(/^(Choose a project recording|选择项目录音)$/).selectOption(original.id);
      await attach.getByRole('button',{name:/^(Confirm|确认)$/}).click();await expect(attach).toHaveCount(0);
      expect(await desktopCall(page,session,'units.list',{layerId:layer.id})).toEqual(rows);
      expect(await desktopCall(page,session,'notes.list',{manuscriptId:selected.id})).toEqual(notes);
      await app.close();app=await launch('1b7-copy-reopen',undefined,undefined,[],locale);
      page=await app.firstWindow();await stubFolderDialog(app,copy);await rememberChosenSession(app);
      await page.getByRole('button',{name:/^(Open folder|打开文件夹)$/}).click();
      await expect.poll(()=>chosenSessionId(app).catch(()=>'' )).not.toBe('');session=await chosenSessionId(app);
      expect(await desktopCall(page,session,'units.list',{layerId:layer.id})).toEqual(rows);
      expect(await desktopCall(page,session,'notes.list',{manuscriptId:selected.id})).toEqual(notes);
      expect(media.map(row=>[row.relpath,hash(row.relpath)])).toEqual(hashes);
    }finally{
      await app.evaluate(main=>{const host=main as unknown as {BrowserWindow:{getAllWindows:()=>{destroy:()=>void}[]}};for(const win of host.BrowserWindow.getAllWindows())win.destroy();}).catch(()=>{});
      await app.close();rmSync(copy,{recursive:true,force:true});
    }
  });
}
