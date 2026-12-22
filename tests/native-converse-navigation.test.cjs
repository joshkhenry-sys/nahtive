const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {patch}=require('../mobile/install-native-converse-6-1.cjs');
const isolation=fs.readFileSync(path.resolve(__dirname,'../src/audio/converse-pilot-native-isolation.js'),'utf8');
test('navigation and ordinary rendering continue even when voice refresh and leave throw',async()=>{
 const html=patch(fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'));
 const nav=html.slice(html.indexOf('    function showWorkspacePanel(view)'),html.indexOf('    function showCurriculumWorkspace()'));
 assert(nav.includes('function showWorkspacePanel(view)'));assert(!nav.includes('NahtiveConversePilotUI'));
 const warnings=[],idMap=new Map(),classList=()=>({toggle(){},remove(){},add(){}});
 const element=id=>{if(!idMap.has(id))idMap.set(id,{id,classList:classList(),children:[]});return idMap.get(id);};
 const context={
  console:{warn:x=>warnings.push(x)},document:{getElementById:element,querySelector:()=>element('main'),querySelectorAll:()=>[]},
  state:{activeWorkspaceView:'overview'},window:{innerWidth:390,scrollTo(){}},liveVoiceSession:null,phase5SpeakingBusy:false,phase5Session:null,
  syncReviewLocation(){},phase5Stop(){},p6Stop(){},p6RenderFocus(){},p6Refresh(){},openDesktopReview(){},renderNotebook(){},renderLevelTabs(){},renderLessonsGrid(){},renderReadinessBenchmark(){},
  NahtiveConversePilotUI:{refresh(){throw new ReferenceError('missing voice binding');},leave(){throw new Error('bad voice DOM');},end(){throw new Error('bad voice DOM');},startDefault(){throw new Error('bad voice binding');}}
 };
 vm.createContext(context);vm.runInContext(isolation,context);
 vm.runInContext('function renderPlanUi(){NahtiveConversePilotUI.refresh()} function converseLeave(){NahtiveConversePilotUI.leave(liveVoiceSession)} function renderWorkspaceDashboard(){renderPlanUi()}\n'+nav,context);
 for(const view of ['overview','conversation','reinforcement','more','curriculum','notebook','assessment','progress']){
  vm.runInContext('showWorkspacePanel('+JSON.stringify(view)+')',context);assert.equal(context.state.activeWorkspaceView,view);
 }
 await new Promise(r=>setImmediate(r));assert(warnings.some(x=>x.includes('refresh ReferenceError')));assert(warnings.some(x=>x.includes('leave error')));
});
test('voice cleanup failure does not leak an active session and never falls back to the old engine on start error',()=>{
 let abandoned=0;const s={engine:'premium-live-pilot',pilot:{abandon(){abandoned++;}}};
 const c={console:{warn(){}},liveVoiceSession:s,converseStatus(){},NahtiveConversePilotUI:{refresh(){},leave(){throw Error('bad DOM');},end(){throw Error('bad DOM');},startDefault(){throw Error('bad DOM');}}};
 vm.createContext(c);vm.runInContext(isolation,c);
 assert.equal(c.NahtiveConversePilotUI.leave(s),true);assert.equal(abandoned,1);assert.equal(s.closing,true);assert.equal(c.liveVoiceSession,null);
 assert.equal(c.NahtiveConversePilotUI.startDefault(),true);
});
