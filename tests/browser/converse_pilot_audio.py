"""Offline Chromium worklet and playback test. Fake mic and provider, no credentials."""
import functools, http.server, pathlib, threading, os
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[2]
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-networking']
  kw={'headless':True,'args':args}
  if os.environ.get('CHROMIUM_EXECUTABLE'): kw['executable_path']=os.environ['CHROMIUM_EXECUTABLE']
  browser=p.chromium.launch(**kw)
  ctx=browser.new_context(permissions=['microphone'])
  page=ctx.new_page()
  origin=f'http://127.0.0.1:{server.server_port}'
  page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
  page.route('**/pilot-fixture',lambda route: route.fulfill(content_type='text/html',body='<button id="start">Start</button><script src="/src/audio/converse-pilot-client.js"></script>'))
  page.goto(origin+'/pilot-fixture')
  page.evaluate("""() => {
    const settings={enabled:true,endpoint:'wss://pilot.example.org/v1/converse/pilot',issuer:'https://staging.example.org/auth/v1'};
    const token='fake.'+btoa(JSON.stringify({iss:settings.issuer,exp:Date.now()/1000+3600}))+'.signature';
    const result=window.result={frames:0,playback:false,confirmed:false,events:[]};
    class Mock {
      constructor(){this.readyState=0;this.bufferedAmount=0;setTimeout(()=>{this.readyState=1;this.onopen();},0);}
      close(){this.readyState=3;this.onclose?.();}
      msg(x){this.onmessage?.({data:JSON.stringify(x)});}
      send(data){
        if(typeof data==='string'){
          const m=JSON.parse(data);if(m.type==='authenticate')this.msg({type:'ready',sessionSeconds:30});else if(m.type==='stop')this.msg({type:'ended',confirmed:true});
        }else {
          if(data.byteLength!==960)throw Error('bad frame');result.frames++;
          if(result.frames===10){this.onmessage({data:new ArrayBuffer(9600)});this.msg({type:'transcript',speaker:'partner',delta:'Hola'});}
        }
      }
    }
    document.querySelector('#start').onclick=()=>{window.pilot=NahtiveConversePilot.createClient({settings,level:'A2',getToken:async()=>token,makeSocket:()=>new Mock(),workletUrl:NahtiveConversePilot.workletUrl,
      notify:e=>{result.events.push(e.type);if(e.type==='partner_speaking')result.playback=true;},
      onTranscript:(speaker,delta)=>result.caption=delta,onEnded:r=>result.confirmed=r.confirmed});void pilot.start();};
  }""")
  page.click('#start')
  page.wait_for_function('window.result.frames >= 12 && window.result.playback && window.result.caption === "Hola"',timeout=12000)
  page.evaluate('() => window.pilot.stop()')
  page.wait_for_function('window.result.confirmed === true')
  before=page.evaluate('window.result.frames');page.wait_for_timeout(200);assert page.evaluate('window.result.frames')==before
  print('PASS: Chromium microphone worklet, PCM framing, direct Web Audio playback, captions, confirmed stop, and capture shutdown')
  ctx.close();browser.close()
finally:
 server.shutdown();server.server_close()
