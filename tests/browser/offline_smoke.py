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
   elif url.netloc=="nahtive-fixture.invalid" and url.path in ("/src/audio/conversation-audio.js","/src/learning/lesson-language.js","/src/learning/lesson-grading.js","/src/learning/lesson-session.js","/src/learning/lesson-progress.js"):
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
  assert page.evaluate("typeof NahtiveConversationAudio?.converseWav === 'function' && typeof NahtiveLessonLanguage?.getPronunciationTarget === 'function' && typeof NahtiveLessonSession?.restore === 'function' && typeof NahtiveLessonGrading?.p7GrammarScore === 'function' && typeof NahtiveLessonProgress?.advanceGrammar === 'function'")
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
