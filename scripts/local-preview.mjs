// Package the local production build for offline review in a Chromium browser.
// Keep this file private. Desktop chunks include the local checker.
import fs from 'node:fs';
import path from 'node:path';
const dir='dist-desktop/assets';
const files=fs.readdirSync(dir);
const read=name=>fs.readFileSync(path.join(dir,name));
const find=pattern=>files.find(x=>pattern.test(x));
const data=name=>{
  const type={svg:'image/svg+xml',woff2:'font/woff2',woff:'font/woff',ttf:'font/ttf'}[name.split('.').at(-1)];
  if(!type)throw Error(name);
  return 'data:'+type+';base64,'+read(name).toString('base64');
};
const css=read(find(/^main-.*css$/)).toString().replace(/url\(["']?(?:\.\/)?([^"')]+)["']?\)/g,(full,name)=>name.startsWith('data:')?full:'url('+data(name)+')');
const icon=data(find(/\.svg$/));
const chunks={};
for(const file of files.filter(x=>x.endsWith('.js'))){
  // Use blob URLs for module loading under file://. CSS is already embedded.
  let code=file.startsWith('index-')?'export const t=load=>load();':read(file).toString();
  for(const other of files.filter(x=>x.endsWith('.js')))code=code.replaceAll('./'+other,'sd:'+other);
  chunks['sd:'+file]=code.replace(/new URL\(`scholardraft-[^`]+\.svg`,import\.meta\.url\)\.href/g,JSON.stringify(icon));
}
const main='sd:'+find(/^main-.*js$/);
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; worker-src blob:; connect-src blob: data:">
<title>ScholarDraft · Local preview</title><link rel="icon" href="${icon}"><style>${css}</style></head>
<body class="bg-slate-100 text-slate-900 antialiased"><div id="root"></div>
<script>
const chunks=${JSON.stringify(chunks).replaceAll('<','\\u003c')};
const imports={};
for(const name of Object.keys(chunks)){
 imports[name]=URL.createObjectURL(new Blob([chunks[name]],{type:'text/javascript'}));
 delete chunks[name];
}
const map=document.createElement('script');map.type='importmap';map.textContent=JSON.stringify({imports});document.head.append(map);
import('${main}');
</script></body></html>`;
fs.writeFileSync(process.argv[2],html);
