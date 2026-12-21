"""Browser interaction tests on a synthetic origin. No real service requests.
CDN utility CSS and Supabase are stubbed; this is not a visual or provider test.
"""
import os
import pathlib
import unittest
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

ROOT=pathlib.Path(__file__).resolve().parents[2]
ORIGIN="http://nahtive-fixture.invalid"
SUPABASE_FIXTURE="""
(() => {
 let authListener;
 const query = new Proxy({}, {get(_target, key) {
   if (key === 'then') return resolve => Promise.resolve({data:[],error:null}).then(resolve);
   return () => query;
 }});
 window.supabase={createClient:()=>({
   supabaseKey:'offline-fixture',
   from:()=>query,
   auth:{
     onAuthStateChange:fn=>{authListener=fn;return {data:{subscription:{unsubscribe(){}}}}},
     getSession:async()=>({data:{session:null},error:null}),
     signInWithOAuth:async()=>({data:{},error:{message:'Offline fixture: external authentication disabled'}})
   },
   functions:{invoke:async(name)=>{window.__fixtureInvocations.push(name);return {error:{message:'Offline fixture: all AI services disabled'}}}}
 })};
})();
"""
LESSON={
 "id":"offline-lesson-1","level":"A1","title":"Name introduction",
 "blindListening":{"contextEn":"Two people meet.","promptEs":"Hola, me llamo Ana. ¿Cómo te llamas?",
   "questionEn":"What is her name?","options":["María","Ana","José"],"correct":"Ana","explanation":"She says me llamo Ana.","elisionNote":""},
 "chunkDrill":{"chunkEs":"Me llamo Ana.","meaningEn":"My name is Ana.","shadowEs":"Me llamo Ana.","shadowEn":"My name is Ana.","vocabulary":[]},
 "patternDrill":{"promptEn":"Introduce yourself.","baseEs":"Me llamo Ana.","correct":"Me llamo Luis.","options":["Me llamo Luis.","Soy de Luis."],"explanation":"Use me llamo."},
 "assemble":{"targetEs":"Me llamo Ana.","promptEn":"My name is Ana.","tiles":["Me","llamo","Ana."]},
 "opiScenario":{"targetEs":"Me llamo Ana.","situationEn":"Introduce yourself.","hintEn":"Say your name."}
}
class OfflineBrowser(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.pw=sync_playwright().start()
  kwargs={"headless":True,"args":["--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND","--disable-features=WebRtcHideLocalIpsWithMdns"]}
  if os.environ.get("CHROMIUM_EXECUTABLE"):kwargs["executable_path"]=os.environ["CHROMIUM_EXECUTABLE"]
  cls.browser=cls.pw.chromium.launch(**kwargs)

 @classmethod
 def tearDownClass(cls):
  cls.browser.close()
  cls.pw.stop()

 def create_page(self, width, height):
  context=self.browser.new_context(viewport={"width":width,"height":height},service_workers="block")
  self.addCleanup(context.close)
  unexpected=[]
  def route_handler(route):
   req=route.request
   url=urlparse(req.url)
   if url.netloc=="nahtive-fixture.invalid" and url.path=="/":
    route.fulfill(status=200,content_type="text/html",body=(ROOT/"index.html").read_text(encoding="utf-8"))
   elif url.netloc=="nahtive-fixture.invalid" and url.path=="/nahtive-analytics.js":
    route.fulfill(status=200,content_type="application/javascript",body=(ROOT/"nahtive-analytics.js").read_text(encoding="utf-8"))
   elif url.netloc=="nahtive-fixture.invalid" and url.path in ("/src/audio/conversation-audio.js","/src/audio/audio-lifecycle.js","/src/learning/lesson-language.js","/src/learning/lesson-grading.js","/src/learning/lesson-session.js","/src/learning/lesson-progress.js","/src/learning/lesson-view.js","/src/account/learner-storage.js","/src/account/cloud-sync.js"):
    route.fulfill(status=200,content_type="application/javascript",body=(ROOT/url.path.lstrip("/")).read_text(encoding="utf-8"))
   elif url.netloc=="cdn.jsdelivr.net" and "@supabase/supabase-js" in url.path:
    route.fulfill(status=200,content_type="application/javascript",body=SUPABASE_FIXTURE)
   elif url.netloc=="cdn.tailwindcss.com":
    route.fulfill(status=200,content_type="application/javascript",body="window.tailwind={config:{}};")
   elif req.resource_type in ("fetch","xhr","websocket"):
    unexpected.append((req.method,url.hostname,url.path))
    route.abort()
   else:
    # Block fonts, images, trackers, auth scripts and all other remote resources.
    route.abort()
  context.route("**/*",route_handler)
  context.route_web_socket("**/*",lambda ws:ws.close())
  context.add_init_script("""
    window.__fixtureInvocations=[];
    localStorage.setItem('nahtive-analytics-consent-v1','denied');
    // Never allow real browser microphone or WebRTC traffic in this fixture.
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw Error('Fixture microphone disabled')}}});
    window.RTCPeerConnection=class {constructor(){throw Error('Fixture realtime disabled')}};
  """)
  page=context.new_page()
  errors=[]
  page.on("pageerror",lambda error:errors.append(str(error)))
  page.goto(ORIGIN+"/",wait_until="domcontentloaded")
  page.wait_for_function("typeof state!=='undefined' && typeof sbClient!=='undefined' && sbClient!==null && !document.documentElement.classList.contains('nahtive-first-paint')")
  assert page.evaluate("typeof NahtiveAudioLifecycle?.createCaptureGraph === 'function' && typeof NahtiveConversationAudio?.converseWav === 'function' && typeof NahtiveLessonLanguage?.getPronunciationTarget === 'function' && typeof NahtiveLessonSession?.restore === 'function' && typeof NahtiveLessonGrading?.p7GrammarScore === 'function' && typeof NahtiveLessonProgress?.advanceGrammar === 'function' && typeof NahtiveLessonView?.renderListening === 'function' && typeof NahtiveLearnerStorage?.createOwnerScope === 'function' && typeof NahtiveCloudSync?.syncProgress === 'function'")
  return page,unexpected,errors

 def exercise(self,width,height):
  page,unexpected,errors=self.create_page(width,height)
  # Seed a deterministic lesson, then use actual DOM click events and runtime handlers.
  page.evaluate("""lesson=>{
    state.activeLesson=lesson;state.step=1;state.step1Answer=null;state.step1Submitted=false;
    state.step1TranscriptUnlocked=false;state._step1Opts=null;
    state.p7ListeningHelp=false;
    document.getElementById('view-home').classList.add('hidden');
    document.getElementById('view-lesson').classList.remove('hidden');
    renderLessonStep();
  }""",LESSON)
  options=page.locator("[data-stage1-choice]")
  expect(options).to_have_count(3)
  wrong=options.filter(has_text="María")
  right=options.filter(has_text="Ana")
  expect(right).to_be_enabled()
  wrong.click()
  expect(wrong).to_have_attribute("aria-pressed","true")
  right.click()
  expect(right).to_have_attribute("aria-pressed","true")
  expect(wrong).to_have_attribute("aria-pressed","false")
  page.locator("#lesson-primary-btn").click()
  expect(right).to_have_attribute("data-answer-state","correct")
  expect(right).to_be_disabled()
  expect(page.locator("#lesson-stage-card")).to_contain_text("Correct.")
  assert page.evaluate("state.step1Correct") is True
  assert page.evaluate("window.__fixtureInvocations")==[], "Selection must not invoke paid AI"
  self.assertEqual(unexpected,[],"Unexpected network request blocked")
  self.assertEqual(errors,[],"Unhandled browser runtime error")

 def test_desktop_can_change_answer_before_grading(self):
  self.exercise(1280,900)

 def test_mobile_viewport_can_change_answer_before_grading(self):
  self.exercise(390,844)

 def test_saved_listening_answer_restores_without_regrading(self):
  page,unexpected,errors=self.create_page(390,844)
  page.evaluate("""lesson=>{
    allLessons=[lesson];state.activeLesson=lesson;state.step=1;
    state.step1Answer=null;state.step1Submitted=false;state.step1TranscriptUnlocked=false;
    state.p7EvidenceVersion=7;state.p7ListeningHelp=false;state._step1Opts=null;
    document.getElementById('view-home').classList.add('hidden');
    document.getElementById('view-lesson').classList.remove('hidden');
    renderLessonStep();
  }""",LESSON)
  page.locator("[data-stage1-choice]").filter(has_text="Ana").click()
  page.locator("#lesson-primary-btn").click()
  assert page.evaluate("""()=>{
    saveActiveSession();state.activeLesson=null;state.step=99;state.step1Answer=null;
    state.step1Submitted=false;state.step1Correct=false;
    return restoreActiveSessionIfAny();
  }""")
  expect(page.locator("[data-stage1-choice]").filter(has_text="Ana")).to_have_attribute("data-answer-state","correct")
  expect(page.locator("[data-stage1-choice]").filter(has_text="Ana")).to_be_disabled()
  assert page.evaluate("state.step===1 && state.step1Correct && state.step1Submitted")
  self.assertEqual(page.evaluate("window.__fixtureInvocations"),[])
  self.assertEqual(unexpected,[])
  self.assertEqual(errors,[])

 def test_lesson_controls_through_reading_and_sentence_to_speaking(self):
  page,unexpected,errors=self.create_page(390,844)
  lesson={**LESSON,"reading":{"passageEs":"Luis vive en Lima y trabaja en una escuela.","questionEn":"Where does Luis live?","options":["Lima","Bogotá","Quito"],"correct":"Lima","explanation":"Vive en Lima.", "additionalQuestions":[{"questionEn":"Where does he work?","options":["A school","A shop","A hotel"],"correct":"A school","explanation":"Trabaja en una escuela."}]}}
  # Actual controller starts the synthetic lesson; only audio playback/prewarming
  # are stubbed here so no paid service is requested by a stage transition.
  page.evaluate("""lesson=>{
    window.__audioFixtureCalls=[];playNativeAudio=async text=>{window.__audioFixtureCalls.push(text);return true;};prewarmLessonAudio=()=>{};
    allLessons=[lesson];startLesson(lesson.id);
  }""",lesson)
  primary=page.locator("#lesson-primary-btn")
  expect(page.locator("#lesson-step-counter")).to_have_text("1 / 6")
  page.locator("[data-stage1-choice]").filter(has_text="Ana").click()
  primary.click()
  primary.click()
  expect(page.locator("#lesson-step-counter")).to_have_text("2 / 6")
  expect(page.locator("#studio-speak")).to_be_visible()
  page.locator("#studio-type-tab").click()
  expect(page.locator("#studio-type")).to_be_visible()
  page.locator("#studio-written").fill("Me llamo Ana.")
  page.locator("#studio-type").get_by_role("button",name="Check response").click()
  expect(page.locator("#studio-written-result")).to_have_text("Matches the model sentence.")
  page.locator("#studio-speak-tab").click()
  expect(page.locator("#studio-speak")).to_be_visible()
  primary.click()
  expect(page.locator("#lesson-step-counter")).to_have_text("3 / 6")
  tasks=page.evaluate("languageLabTasks(state.activeLesson).map(t=>t.correct)")
  self.assertGreaterEqual(len(tasks),1)
  for answer in tasks:
   page.locator("#pattern-response").fill(answer)
   primary.click()
   expect(page.locator("#language-lab")).to_contain_text("Written assessment")
   expect(page.locator("#pattern-response")).to_be_disabled()
   primary.click()
  expect(page.locator("#lesson-step-counter")).to_have_text("4 / 6")
  for answer in ["Lima","A school"]:
   page.locator(".reading-options").get_by_role("button",name=answer,exact=True).click()
   primary.click()
   expect(page.locator(".reading-feedback-title")).to_have_text("Correct answer")
   primary.click()
  expect(page.locator("#lesson-step-counter")).to_have_text("5 / 6")
  expect(page.locator("#sentence-construction-training")).to_be_visible()
  page.get_by_role("button",name="Try without word bank").click()
  page.locator("#sentence-typed-response").fill("Me llamo Ana.")
  primary.click()
  expect(page.locator("#sentence-construction-feedback")).to_contain_text("Correct response")
  primary.click()
  expect(page.locator("#lesson-step-counter")).to_have_text("6 / 6")
  expect(page.locator("[data-speaking-status-heading]")).to_have_text("Ready to speak")
  expect(primary).to_have_text("Start conversation")
  assert page.evaluate("state.step===5 && state.step4Correct && state.readingResults.every(v=>v===100) && state.labResults.every(v=>v===100)")
  self.assertEqual(page.evaluate("window.__fixtureInvocations"),[])
  self.assertEqual(unexpected,[])
  self.assertEqual(errors,[])

 def test_speaking_feedback_and_retry_views_preserve_microphone_evidence(self):
  page,unexpected,errors=self.create_page(1280,900)
  page.evaluate("""lesson=>{
    allLessons=[lesson];state.activeLesson=lesson;state.step=5;state.step5Passed=true;state.step5ScorePct=87;
    state.liveConversation=[{speaker:'Partner',text:'¿Cómo te llamas?'},{speaker:'You',source:'typed',text:'Typed fixture'},{speaker:'You',source:'microphone',text:'Me llamo Ana.'}];
    state.step5FeedbackHtml='<div><h3>Conversation objective met · 87/100</h3><p><strong>Next focus:</strong> Natural rhythm.</p><p>Clear Spanish.</p></div>';
    document.getElementById('view-home').classList.add('hidden');document.getElementById('view-lesson').classList.remove('hidden');renderLessonStep();
  }""",LESSON)
  expect(page.locator(".speaking-result")).to_contain_text("Objective achieved")
  expect(page.locator(".speaking-result-score")).to_contain_text("87")
  expect(page.locator(".speaking-result-focus")).to_contain_text("Natural rhythm.")
  expect(page.locator("#lesson-primary-btn")).to_have_text("Complete lesson")
  expect(page.locator(".speaking-result-transcript")).to_contain_text("Me llamo Ana.")
  expect(page.locator(".speaking-result-transcript")).not_to_contain_text("Typed fixture")
  page.evaluate("""()=>{
    state.step5Passed=false;state.step5RetrySession={mode:'lesson',level:'A1',ready:false};renderLessonStep();
  }""")
  expect(page.locator("[data-speaking-status-heading]")).to_have_text("Ready to grade")
  expect(page.locator("#lesson-primary-btn")).to_have_text("Retry assessment")
  expect(page.locator("#live-conversation-transcript")).not_to_contain_text("Typed fixture")
  self.assertEqual(page.evaluate("window.__fixtureInvocations"),[])
  self.assertEqual(unexpected,[])
  self.assertEqual(errors,[])

 def test_account_switch_keeps_progress_and_saved_speaking_private(self):
  page,unexpected,errors=self.create_page(390,844)
  result=page.evaluate("""lesson=>{
    const a={id:'fixture-A'},b={id:'fixture-B'};
    switchLearner(a);
    const token=learnerScope.capture();
    allLessons=[{...lesson,generated:true}];state.completedIds=['A-only'];state.selectedLevel='A2';state.skillScore=83;
    persistGeneratedLessons();saveProgress();
    state.activeLesson=allLessons[0];state.step=5;state.step5Passed=false;state.liveConversation=[{speaker:'You',source:'microphone',text:'A private fixture'}];
    const savedA=saveSpeakingDraft();
    switchLearner(b);
    const bClean=state.completedIds.length===0&&allLessons.length===0&&state.activeLesson===null&&pendingSpeakingDraft(lesson.id)===null;
    state.completedIds=['B-only'];state.skillScore=12;saveProgress();
    switchLearner(a);
    const restored=state.completedIds.join(',')==='A-only'&&state.skillScore===83&&state.selectedLevel==='A2'&&allLessons.length===1;
    const draft=pendingSpeakingDraft(lesson.id);
    const oldTokenRejected=!learnerScope.isCurrent(token);
    switchLearner(null);
    return {savedA,bClean,restored,oldTokenRejected,draft: draft?.liveConversation?.[0]?.text,guestClean:state.completedIds.length===0&&pendingSpeakingDraft(lesson.id)===null};
  }""",LESSON)
  self.assertEqual(result,{"savedA":True,"bClean":True,"restored":True,"oldTokenRejected":True,"draft":"A private fixture","guestClean":True})
  self.assertEqual(page.evaluate("window.__fixtureInvocations"),[])
  self.assertEqual(unexpected,[])
  self.assertEqual(errors,[])

 def test_switch_account_cancels_audio_waiting_for_cache(self):
  page,unexpected,errors=self.create_page(390,844)
  result=page.evaluate("""async()=>{
    switchLearner({id:'fixture-A'});
    let release;readCachedVoiceAudio=()=>new Promise(r=>release=r);
    const stopped=[];
    window.Audio=class {
      play(){return Promise.resolve();}
      pause(){stopped.push(true);}
      removeAttribute(){} load(){} addEventListener(){}
    };
    const pending=playNativeAudio('Una frase nueva para esta prueba.');
    if(!release)throw Error('Expected pending audio cache lookup');
    switchLearner({id:'fixture-B'});
    release(null);
    return {played:await pending,cleared:currentAudioObj===null,stopped:stopped.length>0};
  }""")
  self.assertEqual(result,{"played":False,"cleared":True,"stopped":True})
  self.assertEqual(page.evaluate("window.__fixtureInvocations"),[])
  self.assertEqual(unexpected,[])
  self.assertEqual(errors,[])

 def test_signed_out_user_can_open_and_close_account(self):
  page,unexpected,errors=self.create_page(1280,900)
  # Directly activate the visible account control, without performing external sign-in.
  expect(page.locator("#account-status-label")).to_have_text("Sign in")
  page.locator(".reference-start").first.click()
  expect(page.locator("#account-modal")).not_to_have_class(__import__('re').compile(r'\bhidden\b'))
  page.evaluate("closeAccountModal()")
  expect(page.locator("#account-modal")).to_have_class(__import__('re').compile(r'\bhidden\b'))
  self.assertEqual(page.evaluate("window.__fixtureInvocations"),[])
  self.assertEqual(unexpected,[])
  self.assertEqual(errors,[])

if __name__=="__main__":
 unittest.main(verbosity=2)
