#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
function transformFooter(source,native=false){
 const marker='id="nahtive-app-footer-v1"';
 const css=`<style id="nahtive-app-footer-v1">
@layer nahtive-app-footer {
  html.nahtive-native #view-home > footer[aria-label="Website information"],
  html[data-nahtive-native-footerless] #view-home > footer[aria-label="Website information"],
  #view-home.learner-signed-in > footer[aria-label="Website information"]{display:none!important}
}
#account-modal .account-analytics-preferences{
  display:block;max-width:100%;background:transparent;color:#0B1D36!important;
  font:inherit;font-weight:600;text-align:left;text-decoration:underline;
  text-underline-offset:3px;border:0;border-radius:4px;padding:7px 0;cursor:pointer;
  min-height:44px;
}
#account-modal .account-analytics-preferences:focus-visible{outline:2px solid #0B1D36;outline-offset:3px}
#account-modal .signin-legal .account-analytics-preferences{margin:4px auto 0;padding:8px 4px;text-align:center;font-size:12px}
</style>
<script id="nahtive-app-footer-detect">(()=>{try{if(location.protocol==='capacitor:'||window.Capacitor?.isNativePlatform?.())document.documentElement.setAttribute('data-nahtive-native-footerless','');}catch{}})();</script>`;
 const button='<button class="account-analytics-preferences" type="button" onclick="window.nahtiveAnalytics?.showPreferences(true)">Analytics preferences</button>';
 if(!source.includes(marker)){
  if(!source.includes('<footer aria-label="Website information"')||!source.includes('</head>'))throw Error("Expected public website footer not found. No changes made.");
  const re=/(<p class="signin-legal"[^>]*>[\s\S]*?)(<\/p>)/;
  const privacy=/(<div class="account-row-body">\s*<a href="\/privacy"[^>]*>[\s\S]*?<\/a>\s*<a href="\/terms"[^>]*>[\s\S]*?<\/a>)/;
  if(!re.test(source)||!privacy.test(source))throw Error("Expected account privacy controls not found. No changes made.");
  // A button is valid phrasing content in the existing legal paragraph.
  source=source.replace(re,(_,body,close)=>body+button+close).replace(privacy,(_,links)=>links+button).replace('</head>',css+'\n</head>');
 }
 if(native&&!/<html\b[^>]*\bdata-nahtive-native-footerless\b/.test(source)){
  if(!/<html\b[^>]*>/.test(source))throw Error("HTML root not found. No changes made.");
  source=source.replace(/<html\b([^>]*)>/,'<html$1 data-nahtive-native-footerless="">');
 }
 return source;
}
module.exports={transform:transformFooter};
if(require.main===module){
 const file=process.argv[2]||path.join(process.cwd(),'www','index.html');
 const source=fs.readFileSync(file,'utf8'),next=transformFooter(source,true);
 if(next===source){console.log('App footer hiding and account privacy links already installed.');process.exit(0);}
 const backup=path.join(process.cwd(),'.nahtive-footer-backup.html');
 if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
 fs.writeFileSync(file+'.footer-tmp',next);fs.renameSync(file+'.footer-tmp',file);
 console.log('Website footer removed from the app; account privacy, terms and analytics preferences retained.');
}
