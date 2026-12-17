// Run after npm run build. Exercise the native Help handler and desktop
// renderer without contacting GitHub, installing software or touching user data.
import assert from 'node:assert/strict';
import test from 'node:test';
import { once, EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { chromium } from 'playwright-core';
import express from 'express';

test('Home and Help share checks, progress, recovery and install actions', async t => {
  const server = express().use(express.static(process.env.TEST_DESKTOP === '1' ? 'dist-desktop' : 'dist')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:540,height:420}});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://**/*', r => r.abort());
  const url = 'http://127.0.0.1:' + server.address().port;
  await page.goto(url);
  const button = name => page.getByRole('button',{name,exact:true});
  await button('New Project').waitFor();
  assert.equal(await button('Check for Updates').count(),0);

  const handlers = new Map();
  const updater = new EventEmitter();
  let menu, checks=0, installs=0, disabled=false;
  updater.checkForUpdates = async () => {
    checks++;
    if (disabled) return null;
    updater.emit('update-available',{version:'9.0.0'});
    return {};
  };
  updater.downloadUpdate = async () => updater.emit('download-progress',{percent:42});
  updater.quitAndInstall = () => installs++;
  const ipcMain = {handle:(name,handler)=>handlers.set(name,handler),on(){}};
  const app = {requestSingleInstanceLock:()=>true, on(){}, whenReady:()=>Promise.resolve(), isPackaged:true};
  class BrowserWindow {
    webContents = {on(){},setWindowOpenHandler(){},send:(channel,data)=>{
      void page.evaluate(([name,payload])=>window.events.get(name)?.(payload),[channel,data]);
    }};
    isDestroyed(){return false;}
    on(){}
    loadFile(){}
  }
  const Menu = {buildFromTemplate:t=>t,setApplicationMenu:items=>{menu=items;}};
  const entry = new URL('../electron/main.cjs',import.meta.url);
  const realRequire = createRequire(entry);
  runInNewContext(readFileSync(entry,'utf8'), {
    process:{platform:'win32',env:{},argv:[]}, __dirname:'.', setImmediate,
    require:name=>{
      if(name==='electron')return {ipcMain,app,BrowserWindow,Menu,session:{defaultSession:{flushStorageData(){}}}};
      if(name==='electron-updater')return {autoUpdater:updater};
      if(name==='./spelling.cjs')return {enableSpelling(){}};
      return realRequire(name);
    },
  });
  await page.exposeFunction('invokeUpdate', action => handlers.get('scholardraft:'+action)());
  await page.addInitScript(()=>{
    window.events=new Map();
    window.scholarDesktop={
      getAppInfo:async()=>({version:'1.7.5'}),
      onMenuCommand:(name,cb)=>{window.events.set(name,cb);return ()=>window.events.delete(name);},
      checkForUpdates:()=>window.invokeUpdate('check-updates'),
      downloadUpdate:()=>window.invokeUpdate('download-update'),
      installUpdate:()=>window.invokeUpdate('install-update'),
      saveRecoverySync:()=>{window.saved=true;return true;},
    };
  });
  await page.reload();
  const help=menu.find(m=>m.label==='Help').submenu.find(m=>m.label.startsWith('Check for Updates'));
  await page.getByText('v1.7.5',{exact:true}).waitFor();
  disabled=true;
  help.click();
  await button('Retry').waitFor();
  await button('Releases').waitFor();
  await button('Dismiss update notice').click();
  disabled=false;
  await button('Check for Updates').click();
  await button('Download Update').click();
  await page.getByText(/42%/).waitFor();
  await button('Dismiss update notice').click();
  help.click();
  await page.getByText(/42%/).waitFor();
  updater.emit('update-downloaded',{version:'9.0.0'});
  await button('Restart & Install').waitFor();
  await button('Dismiss update notice').click();
  await button('Check for Updates').click();
  await button('Restart & Install').waitFor();
  await button('Dismiss update notice').click();
  await button('New Project').click();
  await page.getByLabel('Project name').fill('Update test');
  await button('Create Project').click();
  await page.locator('.paper-prose').waitFor();
  help.click();
  await button('Restart & Install').click();
  await page.waitForFunction(()=>window.saved);
  assert.equal(checks,2);
  assert.equal(installs,1);
  assert.deepEqual(errors,[]);
});
