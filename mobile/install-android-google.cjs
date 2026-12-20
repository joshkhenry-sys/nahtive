#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const runtimeBody="\n  let nahtiveAndroidGoogleInit=null,nahtiveAndroidGoogleBusy=false;\n  function nahtiveAndroidGooglePlatform(){\n    try{return window.Capacitor?.getPlatform?.()==='android';}catch{return false;}\n  }\n  function nahtiveAndroidGooglePrepare(){\n    if(state.user)return;\n    document.getElementById('google-native-signin')?.replaceChildren();\n    const button=document.getElementById('modal-google-sign-in');\n    if(button){button.classList.remove('native-ready','hidden');button.textContent='Continue with Google';}\n  }\n  async function nahtiveAndroidGoogleLogin(){\n    if(nahtiveAndroidGoogleBusy||state.user)return;\n    const button=document.getElementById('modal-google-sign-in'),box=document.getElementById('modal-user-box'),modal=document.getElementById('account-modal');\n    nahtiveAndroidGoogleBusy=true;\n    if(button){button.disabled=true;button.textContent='Connecting to Google…';}\n    if(box)box.textContent='Opening Google sign-in…';\n    try{\n      if(!sbClient)throw new Error('Account connection is unavailable. Please try again.');\n      const social=window.Capacitor?.Plugins?.SocialLogin;\n      if(!social)throw new Error('Native Google sign-in plugin unavailable. Rebuild the Android app.');\n      if(!nahtiveAndroidGoogleInit){\n        nahtiveAndroidGoogleInit=Promise.resolve(social.initialize({google:{webClientId:'1051440693775-i6g725abiqhgkbl82g2n0ml4ruqqjr4i.apps.googleusercontent.com',mode:'online',skipAuthOnlyAuthorizationAfterSignIn:true}})).catch(error=>{nahtiveAndroidGoogleInit=null;throw error;});\n      }\n      await nahtiveAndroidGoogleInit;\n      // Generate a new nonce for each sign-in; Supabase verifies the original against the signed Google token.\n      if(!crypto.subtle)throw new Error('Secure sign-in is unavailable in this app runtime.');\n      const rawNonce=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');\n      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rawNonce));\n      const nonce=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');\n      // Credential Manager supplies default OpenID scopes. No custom Google API authorization or Activity callback is needed.\n      const response=await social.login({provider:'google',options:{nonce,style:'standard'}});\n      const token=response?.result?.idToken;\n      if(typeof token!=='string'||!token)throw new Error('Google did not return an identity token. Please try again.');\n      const {error}=await sbClient.auth.signInWithIdToken({provider:'google',token,nonce:rawNonce});\n      if(error)throw error;\n      modal?.classList.remove('signin-error');\n      window.nahtiveAnalytics?.track('login');\n      closeAccountModal();\n    }catch(error){\n      const message=String(error?.message||'Please try again.').replace(/\\beyJ[A-Za-z0-9._-]+\\b/g,'[redacted]').slice(0,200);\n      if(box)box.textContent='Google sign-in could not complete. '+message;\n      modal?.classList.add('signin-error');\n      console.warn('Ñahtive Android Google sign-in:',message);\n    }finally{\n      nahtiveAndroidGoogleBusy=false;\n      if(button){button.disabled=false;button.textContent='Continue with Google';}\n    }\n  }\n";

function transform(source){
  const marker='/* nahtive-android-google-v1 */';
  if(source.includes(marker))return source;
  const prepare=/async function prepareGoogleNativeSignIn\(\s*\)\s*\{/g,signIn=/async function signInWithGoogleSupabase\(\s*\)\s*\{/g;
  if([...source.matchAll(prepare)].length!==1||[...source.matchAll(signIn)].length!==1||!source.includes('id="modal-google-sign-in"'))throw Error('Expected existing Google sign-in functions not found. No files changed.');
  return source.replace(prepare,matched=>marker+'\n'+runtimeBody+'\n'+matched+'\n      if(nahtiveAndroidGooglePlatform()){nahtiveAndroidGooglePrepare();return;}\n').replace(signIn,matched=>matched+'\n      if(nahtiveAndroidGooglePlatform())return nahtiveAndroidGoogleLogin();\n');
}
module.exports={transform,runtimeBody};
if(require.main===module){
  const root=process.cwd(),html=path.resolve(process.argv[2]||'www/index.html');
  const original=fs.readFileSync(html,'utf8'),next=transform(original);
  if(original===next){console.log('Android Google sign-in already installed.');process.exit(0);}
  let plugin;
  const packagePath=path.join(root,'node_modules/@capgo/capacitor-social-login/package.json');
  if(!fs.existsSync(packagePath))throw Error('Install the existing @capgo/capacitor-social-login plugin first. No files changed.');
  plugin=JSON.parse(fs.readFileSync(packagePath,'utf8'));
  const parts=plugin.version.split('.').map(Number);
  if(!(parts[0]>8||(parts[0]===8&&parts[1]>=8)))throw Error('Google login requires @capgo/capacitor-social-login 8.8.0 or newer. No files changed.');
  for(const m of next.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    if(!/\bsrc\s*=|\btype\s*=\s*["'](?:application\/ld\+json|application\/json|module)["']/i.test(m[1])&&m[2].trim())new vm.Script(m[2]);
  }
  const backup=html+'.android-google-backup';
  if(!fs.existsSync(backup))fs.writeFileSync(backup,original,{flag:'wx'});
  fs.writeFileSync(html+'.android-google-tmp',next);
  fs.renameSync(html+'.android-google-tmp',html);
  console.log('Android native Google sign-in installed. Existing iOS and web authentication unchanged.');
}
