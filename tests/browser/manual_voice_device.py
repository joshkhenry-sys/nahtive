"""Manual Mac browser validation: real candidate with synthetic Auth, DB accounts
and responses; no paid requests. Device recordings never leave the local process.
Optional simulated input is for CI/developer verification, not physical evidence.
"""
import argparse
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from offline_smoke import OfflineBrowser, VoiceBridge

def run(output=None, simulated=None):
    if output and output.exists():
        raise FileExistsError("Choose a new WAV path, not an existing recording.")
    bridge = VoiceBridge()
    original_request = bridge.request
    exported = False
    turn_calls = 0
    def request(payload):
        nonlocal exported, turn_calls
        if payload.get("op") == "request":
            if payload["name"] != "converse-turn":
                raise RuntimeError("Only isolated Converse is enabled in this rehearsal.")
            if payload["body"].get("action") == "turn":
                turn_calls += 1
                if turn_calls > 2:
                    raise RuntimeError("Two-turn rehearsal finished.")
                if output and not exported:
                    raw = base64.b64decode(payload["body"]["wav"], validate=True)
                    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                    with os.fdopen(fd, "wb") as stream:
                        stream.write(raw)
                    exported = True
        return original_request(payload)
    bridge.request = request
    case = OfflineBrowser()
    try:
        with sync_playwright() as pw:
            args = ["--disable-background-networking",
                    "--host-resolver-rules=MAP * ~NOTFOUND"]
            if simulated:
                args += ["--use-fake-device-for-media-stream",
                         "--use-fake-ui-for-media-stream",
                         "--use-file-for-fake-audio-capture="+str(simulated.resolve())]
            options = {"headless": bool(simulated), "args": args}
            if os.getenv("CHROMIUM_EXECUTABLE"):
                options["executable_path"] = os.environ["CHROMIUM_EXECUTABLE"]
            with pw.chromium.launch(**options) as browser:
                case.browser = browser
                page, unexpected, errors = case.create_page(1100, 900, bridge, device_rehearsal=True)
                page.evaluate("""info=>{
                    state.user={id:info.userId};state.selectedLevel='A1';
                    sbClient.auth.getSession=async()=>({data:{session:{access_token:info.token}}});
                    document.getElementById('view-home').classList.remove('hidden');
                    document.getElementById('conversation-workspace').classList.remove('hidden');
                    document.title='Ñahtive — LOCAL device rehearsal (synthetic responses)';
                }""", bridge.info)
                print("Allow microphone access in the running browser. Wait for the opening test tone.")
                print("When it says your turn, say: Hola, me llamo Ana. Pause for 3 seconds. Repeat after the next test tone. Do NOT click Send.", flush=True)
                page.locator("#practice-live-start").click(timeout=15000)
                # Two genuine controller-generated WAVs, with no Send clicks.
                page.wait_for_function("""liveVoiceSession?.phase==='recording' &&
                  state.liveConversation.filter(x=>x.speaker==='You'&&x.source==='microphone').length===2""", timeout=110000)
                assert turn_calls==2
                trace=bridge.request({"op":"trace"})
                assert trace["calls"].count("provider:stt")==2 and not trace["unexpected"]
                track_state=page.evaluate("""()=>{const tracks=liveVoiceSession.webStream.getTracks();
                  converseLeave();return {ended:tracks.every(t=>t.readyState==='ended'),sessionCleared:liveVoiceSession===null}}""")
                assert track_state=={"ended":True,"sessionCleared":True}, track_state
                assert not unexpected and not errors, "Unexpected network request or browser error"
                print("PASS: two hands-free turns, automatic rearm, microphone released, no external requests.", flush=True)
                if output: print("Private recording exported to:", output)
                if simulated:
                    print("SIMULATED INPUT — not physical microphone or speaker evidence.")
                else:
                    print("Playback callback completed. Confirm that you actually heard both fixture tones; this does not verify natural AI voice quality.")
    finally:
        case.doCleanups()
        bridge.close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export-wav", type=Path, help="Optionally save first local turn for a separate opt-in live provider test.")
    parser.add_argument("--simulated-input", type=Path, help="Developer-only simulated microphone WAV. Not device evidence.")
    args=parser.parse_args()
    run(args.export_wav, args.simulated_input)
