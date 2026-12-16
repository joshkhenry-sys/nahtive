(() => {
 "use strict";
 // Play only saved lesson recordings. No speech synthesis, microphone or per-play generation.
 let current = null;
 const cards = [...document.querySelectorAll(".listening-passage")];
 const update = (card, message, playing = false) => {
   card.querySelector(".audio-status").textContent = message;
   card.querySelector("[data-stop]").disabled = !playing;
   const button = card.querySelector("[data-speak]");
   button.textContent = playing ? "Playing Spanish…" : "Play Spanish";
   button.disabled = playing;
 };
 const reset = audio => {
   try { audio.pause(); audio.currentTime = 0; } catch {}
 };
 const rate = card => card.querySelector("[data-speed]").value === "0.8" ? 0.8 : 1;
 function allowReading(card) {
   const transcript = card.querySelector(".transcript");
   const status = card.querySelector(".transcript-lock");
   if (!transcript || !status || !transcript.hidden) return;
   transcript.hidden = false;
   status.textContent = "Audio unavailable? You can use the transcript for reading practice instead.";
 }
 function finish(state, message, resetAudio = true, readingFallback = false) {
   if (current !== state) return;
   current = null;
   clearTimeout(state.timer);
   if (resetAudio) reset(state.audio);
   update(state.card, message);
   if (readingFallback) allowReading(state.card);
 }
 function stop(message = "Audio stopped.") {
   if (current) finish(current, message);
 }
 function play(card) {
   const audio = card.querySelector("[data-recording]");
   if (!audio || typeof audio.play !== "function") {
     update(card, "Audio isn't available on this device. Open the transcript for reading practice.");
     allowReading(card);
     return;
   }
   stop();
   if (audio.error) { try { audio.load(); } catch {} }
   reset(audio);
   audio.playbackRate = rate(card);
   if ("preservesPitch" in audio) audio.preservesPitch = true;
   if ("webkitPreservesPitch" in audio) audio.webkitPreservesPitch = true;
   const state = {card, audio, timer: null};
   current = state;
   update(card, "Loading Spanish audio…", true);
   state.timer = setTimeout(() => finish(state, "Audio is taking too long to load. Try again or open the transcript.", true, true), 15000);
   try {
     const promise = audio.play();
     if (promise && typeof promise.catch === "function") promise.catch(() => {
       finish(state, "Playback couldn't start. Try again or open the transcript.", true, true);
     });
   } catch {
     finish(state, "Playback couldn't start. Try again or open the transcript.", true, true);
   }
 }
 for (const card of cards) {
   const audio = card.querySelector("[data-recording]");
   card.querySelector("[data-speak]").addEventListener("click", () => play(card));
   card.querySelector("[data-stop]").addEventListener("click", () => stop());
   card.querySelector("[data-speed]").addEventListener("change", () => {
     if (audio) audio.playbackRate = rate(card);
   });
   if (!audio) continue;
   audio.addEventListener("playing", () => {
     if (current?.audio !== audio) return;
     clearTimeout(current.timer);
     current.timer = null;
     update(card, "Playing Spanish audio.", true);
   });
   audio.addEventListener("waiting", () => {
     if (current?.audio !== audio) return;
     const state = current;
     clearTimeout(state.timer);
     update(card, "Buffering Spanish audio…", true);
     state.timer = setTimeout(() => finish(state, "Audio is taking too long to load. Try again or open the transcript.", true, true), 15000);
   });
   audio.addEventListener("ended", () => {
     if (current?.audio === audio) finish(current, "Finished. Answer the questions or play again.", false);
   });
   audio.addEventListener("error", () => {
     if (current?.audio === audio) finish(current, "Audio is temporarily unavailable. Try again or open the transcript.", true, true);
   });
 }
 window.addEventListener("pagehide", () => stop());
})();
