const fs = require('fs');
const path = require('path');

function transform(source) {
  if (source.includes('SERVER_LESSON_QUOTA_V2')) return source;
  const replace = (from, to) => {
    if (source.split(from).length !== 2) throw new Error('Unexpected source; no changes saved. Missing or repeated anchor: ' + from.slice(0, 100));
    source = source.replace(from, to);
  };

  replace("        // Beta preview only: actual paid entitlement must be enforced by the server.\n        if(state.plan==='free'){\n          const day=new Date().toISOString().slice(0,10);\n          if(freeLessonCount(day)>=3){setStatus('');openTrainingUpgrade();return;}\n        }",
    "        // The server is the only authority for the daily generation limit.\n        const generationRequest = getLessonGenerationRequest(generationOwner, requestedLevel, objective.id, reviewMode);");
  replace("            level: requestedLevel,\n            curriculumUnit: {",
    "            requestId: generationRequest.id,\n            level: requestedLevel,\n            curriculumUnit: {");
  replace("            if (details?.error) message = details.error;\n          } catch (_e) {}\n          if(state.plan==='free'&&/daily.{0,40}(?:limit|allowance)|(?:three|3).{0,30}(?:free|lesson)|free.{0,40}(?:limit|allowance)/i.test(message)){setStatus('');openTrainingUpgrade();return;}",
    "            if (details?.error) message = details.error;\n            if(state.user?.id!==generationOwner)return;\n            if(details?.quota)applyLessonQuota(details.quota,generationOwner);\n            if(details?.code==='daily_lesson_limit'){setStatus('');openTrainingUpgrade();return;}\n          } catch (_e) {}");
  replace("        if(state.user?.id!==generationOwner)return;\n        const lesson = data?.lesson;",
    "        if(state.user?.id!==generationOwner)return;\n        if(data?.quota)applyLessonQuota(data.quota,generationOwner);\n        const lesson = data?.lesson;");
  replace("        allLessons.push(lesson);\n        window.nahtiveAnalytics?.track('lesson_generated');\n        if(state.plan==='free'){const day=new Date().toISOString().slice(0,10);localStorage.setItem(learnerStorageKey('nahtive-free-generation-count'),JSON.stringify({day,count:freeLessonCount(day)+1}));}\n        persistGeneratedLessons();",
    "        if(!allLessons.some(item=>item.id===lesson.id)){allLessons.push(lesson);window.nahtiveAnalytics?.track('lesson_generated');}\n        persistGeneratedLessons();\n        try{localStorage.removeItem(generationRequest.key);}catch(_e){}");
  replace("        state.lessonGenerationInProgress = false;\n        if (button) button.classList.remove('opacity-60','cursor-wait');",
    "        state.lessonGenerationInProgress = false;\n        if(state.user?.id===generationOwner)void refreshDailyQuota();\n        if (button) button.classList.remove('opacity-60','cursor-wait');");
  replace("      state.user=user;allLessons=[];", "      state.dailyQuota=null;state.dailyQuotaError=false;state.dailyQuotaRevision=(state.dailyQuotaRevision||0)+1;\n      state.user=user;allLessons=[];");
  replace("      const owner=state.user?.id;if(!owner||!sbClient)return;\n      const {data,error}=await sbClient.from('billing_entitlements')",
    "      const owner=state.user?.id;if(!owner||!sbClient)return;\n      void refreshDailyQuota();\n      const {data,error}=await sbClient.from('billing_entitlements')");
  replace("      if(state.plan==='free'&&state.user){const remaining=Math.max(0,3-freeLessonCount(new Date().toISOString().slice(0,10)));const notice=document.createElement('p');notice.className='completion-allowance';notice.textContent=remaining?remaining+' new free lesson'+(remaining===1?'':'s')+' remaining today.':'Your daily new lesson allowance is complete. Keep training with Premium, or review previous lessons.';document.getElementById('lesson-stage-card').append(notice);if(!remaining){primary.textContent='Explore Premium →';primary.onclick=openTrainingUpgrade;if(lesson.generated)openTrainingUpgrade();}}",
    "      if(state.plan==='free'&&state.user){const remaining=remainingDailyLessons();if(remaining!==null){const notice=document.createElement('p');notice.className='completion-allowance';notice.textContent=remaining?remaining+' new free lesson'+(remaining===1?'':'s')+' remaining today.':'You have used today’s 3 new free lessons. Review previous lessons or unlock Premium.';document.getElementById('lesson-stage-card').append(notice);}}");
  replace("    function renderDailyAllowance(){const el=document.getElementById('daily-free-allowance');if(!el)return;el.textContent=state.user&&state.plan==='free'?Math.max(0,3-freeLessonCount(new Date().toISOString().slice(0,10)))+' of 3 new free lessons available today':'';el.hidden=!el.textContent;}",
    `    // SERVER_LESSON_QUOTA_V2
    function remainingDailyLessons(){
      const q=state.dailyQuota;
      return q?.owner===state.user?.id&&q?.day===new Date().toISOString().slice(0,10)&&Number.isInteger(q.remaining)?q.remaining:null;
    }
    function applyLessonQuota(q,owner){
      if(state.user?.id!==owner||!q||typeof q.is_premium!=='boolean'||!/^\\d{4}-\\d{2}-\\d{2}$/.test(q.day)||(!q.is_premium&&(!Number.isInteger(q.remaining)||q.remaining<0||q.remaining>3)))return false;
      state.dailyQuota={owner,day:q.day,remaining:q.is_premium?null:q.remaining};
      state.dailyQuotaError=false;
      state.dailyQuotaRevision=(state.dailyQuotaRevision||0)+1;
      const plan=q.is_premium?'pro':'free';
      if(state.plan!==plan){state.plan=plan;renderPlanUi();}else renderDailyAllowance();
      return true;
    }
    async function refreshDailyQuota(){
      const owner=state.user?.id;
      if(!owner||!sbClient)return;
      if(state.dailyQuotaFetch?.owner===owner)return state.dailyQuotaFetch.promise;
      const revision=state.dailyQuotaRevision||0;
      const token={owner,promise:null};
      state.dailyQuotaFetch=token;
      token.promise=(async()=>{
        try{
          const {data,error}=await sbClient.functions.invoke('generate-lesson',{body:{action:'quota'}});
          if(state.user?.id!==owner||(state.dailyQuotaRevision||0)!==revision)return;
          if(error||!applyLessonQuota(data?.quota,owner))throw new Error('Quota status unavailable');
        }catch(e){if(state.user?.id===owner&&(state.dailyQuotaRevision||0)===revision){state.dailyQuotaError=true;renderDailyAllowance();}}
        finally{if(state.dailyQuotaFetch===token)state.dailyQuotaFetch=null;}
      })();
      return token.promise;
    }
    function getLessonGenerationRequest(owner,level,objective,reviewMode){
      const key='nahtive-pending-generation-v2:'+owner+':'+level+':'+encodeURIComponent(objective)+':'+String(!!reviewMode);
      try{
        const saved=JSON.parse(localStorage.getItem(key)||'null');
        if(saved?.id&&Date.now()-saved.createdAt<86400000)return {key,id:saved.id};
      }catch(_e){}
      const id=crypto.randomUUID();
      try{localStorage.setItem(key,JSON.stringify({id,createdAt:Date.now()}));}catch(_e){}
      return {key,id};
    }
    function renderDailyAllowance(){
      const el=document.getElementById('daily-free-allowance');if(!el)return;
      const remaining=remainingDailyLessons();
      el.textContent=state.user&&state.plan==='free'?(remaining===null?(state.dailyQuotaError?'Daily allowance unavailable · retry shortly':'Checking daily lesson allowance…'):remaining+' of 3 new free lessons available today'):'';
      el.hidden=!el.textContent;
    }
    window.addEventListener('focus',()=>void refreshDailyQuota());
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refreshDailyQuota();});`);
  replace("    function freeLessonCount(day){try{const saved=JSON.parse(localStorage.getItem(learnerStorageKey('nahtive-free-generation-count'))||'null');if(saved?.day===day)return Math.max(0,Number(saved.count)||0);}catch(e){}return localStorage.getItem(learnerStorageKey('nahtive-free-generation-day'))===day?1:0;}","");
  if(source.includes('freeLessonCount('))throw new Error('Unexpected legacy allowance logic remains.');
  return source;
}

module.exports = {transform};
if(require.main===module){
  const target=path.join(process.cwd(),'www','index.html');
  if(!fs.existsSync(target))throw new Error('Run this from ~/Desktop/nahtive with the existing www/index.html.');
  const before=fs.readFileSync(target,'utf8');
  const after=transform(before);
  if(after!==before){
    fs.writeFileSync(target+'.before-server-quota.bak',before);
    fs.writeFileSync(target,after);
  }
  console.log('Server-enforced lesson quota synced. Existing Android customizations preserved.');
}
