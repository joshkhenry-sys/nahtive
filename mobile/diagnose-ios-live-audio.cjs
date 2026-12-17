#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
function transform(src) {
  const marker = '/* nahtive-ios-live-diagnostic-v1 */';
  if (src.includes(marker)) return src;
  function replaceOnce(old, next) {
    if (src.split(old).length !== 2) throw Error('Expected live audio anchor not found exactly once: ' + old.slice(0, 90));
    src = src.replace(old, next);
  }
  const ontrack = "pc.ontrack = event => { remoteAudio.srcObject = event.streams[0]; remoteAudio.play().catch(() => {}); };";
  replaceOnce(ontrack, `/* nahtive-ios-live-diagnostic-v1 */
        const iosAudioTest = location.protocol === 'capacitor:' || window.Capacitor?.getPlatform?.() === 'ios';
        let iosAudioPanel, iosAudioLine, iosPlayButton, iosAudioTimer, iosStatsBusy = false, iosMicPeak = null, iosPlaybackError = '';
        const cleanupIosAudioTest = () => { clearInterval(iosAudioTimer); iosAudioPanel?.remove(); };
        if (iosAudioTest && status) {
          document.getElementById('nahtive-ios-audio-test')?.remove();
          iosAudioPanel = document.createElement('div');
          iosAudioPanel.id = 'nahtive-ios-audio-test';
          iosAudioPanel.style.cssText = 'padding:12px;margin:8px 0;border:1px solid #b5bbc4;border-radius:8px;background:#fff;color:#0f172a;font-size:13px;line-height:1.5;overflow-wrap:anywhere';
          iosAudioLine = document.createElement('div');
          iosAudioLine.textContent = 'iOS audio test: joining conversation…';
          iosPlayButton = document.createElement('button');
          iosPlayButton.type = 'button';
          iosPlayButton.textContent = 'Enable conversation sound';
          iosPlayButton.style.cssText = 'display:none;background:#f5b800;color:#0f172a;padding:12px;border:0;border-radius:6px;margin-top:8px;font-weight:700';
          iosPlayButton.addEventListener('click', () => { void playIosConversationAudio(); });
          iosAudioPanel.append(iosAudioLine, iosPlayButton);
          status.after(iosAudioPanel);
        }
        async function playIosConversationAudio() {
          try {
            await remoteAudio.play();
            iosPlaybackError = '';
            if (iosPlayButton) iosPlayButton.style.display = 'none';
          } catch (error) {
            iosPlaybackError = error?.name || 'Playback failed';
            console.warn('Ñahtive iOS conversation playback:', iosPlaybackError);
            if (iosPlayButton) iosPlayButton.style.display = 'inline-block';
          }
        }
        pc.ontrack = event => {
          if (!iosAudioTest) { remoteAudio.srcObject = event.streams[0]; remoteAudio.play().catch(() => {}); return; }
          remoteAudio.srcObject = event.streams[0] || new MediaStream([event.track]);
          void playIosConversationAudio();
        };`);
  replaceOnce("const activeSession = liveVoiceSession;\n        state.liveConversation = [];", `const activeSession = liveVoiceSession;
        if (iosAudioTest) {
          activeSession.cleanupIosAudioTest = cleanupIosAudioTest;
          iosAudioTimer = setInterval(async () => {
            if (liveVoiceSession !== activeSession || activeSession.closing) { cleanupIosAudioTest(); return; }
            if (!iosAudioLine || iosStatsBusy) return;
            iosStatsBusy = true;
            let sent = null, received = null;
            try {
              const stats = await pc.getStats();
              stats.forEach(r => {
                if ((r.kind || r.mediaType) !== 'audio') return;
                if (r.type === 'media-source' && Number.isFinite(r.audioLevel)) iosMicPeak = Math.max(iosMicPeak || 0, r.audioLevel);
                if (r.type === 'outbound-rtp' && Number.isFinite(r.bytesSent)) sent = (sent || 0) + r.bytesSent;
                if (r.type === 'inbound-rtp' && Number.isFinite(r.bytesReceived)) received = (received || 0) + r.bytesReceived;
              });
            } catch (error) { console.warn('Ñahtive iOS voice stats unavailable:', error?.name || 'Error'); }
            finally { iosStatsBusy = false; }
            if (liveVoiceSession !== activeSession || activeSession.closing) return;
            const track = stream.getAudioTracks()[0];
            const mic = !track ? 'missing' : track.readyState !== 'live' ? track.readyState : track.muted ? 'muted' : !track.enabled ? 'disabled' : 'active';
            const peak = iosMicPeak == null ? 'not reported' : (iosMicPeak * 100).toFixed(1) + '%';
            const bytes = n => n == null ? 'not reported' : Math.round(n / 1024) + ' KB';
            const playback = iosPlaybackError || (!remoteAudio.srcObject ? 'waiting' : remoteAudio.paused ? 'paused' : 'playing');
            iosAudioLine.textContent = 'iOS audio test · ' + pc.connectionState + ' · mic ' + mic + ' · peak ' + peak + ' · sent ' + bytes(sent) + ' · received ' + bytes(received) + ' · playback ' + playback;
          }, 1000);
        }
        state.liveConversation = [];`);
  replaceOnce("document.getElementById('nahtive-live-audio')?.remove(); liveVoiceSession = null;", "document.getElementById('nahtive-live-audio')?.remove(); liveVoiceSession?.cleanupIosAudioTest?.(); document.getElementById('nahtive-ios-audio-test')?.remove(); liveVoiceSession = null;");
  // Layout installers can change the statements following session.closing.
  // Scope the optional eager cleanup to the end function; the timer also self-cleans.
  const endStart = src.indexOf('async function endLiveConversation()');
  if (endStart !== -1) {
    const closeStart = src.indexOf('session.closing = true;', endStart);
    if (closeStart !== -1 && closeStart - endStart < 1000) {
      const after = closeStart + 'session.closing = true;'.length;
      src = src.slice(0, after) + '\n      session.cleanupIosAudioTest?.();' + src.slice(after);
    }
  }
  return src;
}
module.exports={transform};
if(require.main===module){
  const file=path.join(process.cwd(),'www','index.html');
  const original=fs.readFileSync(file,'utf8'),next=transform(original);
  if(next===original){console.log('iOS audio diagnostic already installed.');process.exit(0);}
  const backup=path.join(process.cwd(),'.nahtive-ios-live-diagnostic-backup.html');
  if(!fs.existsSync(backup))fs.writeFileSync(backup,original,{flag:'wx'});
  fs.writeFileSync(file+'.diagnostic-tmp',next);
  fs.renameSync(file+'.diagnostic-tmp',file);
  console.log('iOS-only live conversation diagnostics installed.');
}
