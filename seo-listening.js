(() => {
 "use strict";
 // Browser-provided voices read only the fixed lesson transcript. No mic or paid API.
 const synth = window.speechSynthesis;
 const supported = Boolean(synth && typeof synth.getVoices === "function" && typeof window.SpeechSynthesisUtterance === "function");
 let current = null;
 const cards = [...document.querySelectorAll(".listening-passage")];
 const update = (card, message, playing = false) => {
   card.querySelector(".audio-status").textContent = message;
   card.querySelector("[data-stop]").disabled = !playing;
   card.querySelector("[data-speak]").textContent = playing ? "Playing Spanish…" : "Play Spanish";
   card.querySelector("[data-speak]").disabled = playing;
 };
 const chooseVoice = () => {
   if (!supported) return null;
   let spanish;
   try { spanish = synth.getVoices().filter(v => /^es(?:[-_]|$)/i.test(v.lang || "")); } catch { return null; }
   const prefer = v => (v.localService ? 10 : 0) + (/^es[-_](CO|MX|US|AR|CL|PE|EC|VE|419)$/i.test(v.lang) ? 20 : 0);
   return spanish.sort((a, b) => prefer(b) - prefer(a))[0] || null;
 };
 function stop(message = "Audio stopped.") {
   if (!current) return;
   const prev = current;
   current = null;
   clearTimeout(prev.timer);
   try { synth.cancel(); } catch {}
   update(prev.card, message);
 }
 function play(card) {
   if (!supported) {
     update(card, "Speech playback isn't available. Open the transcript below for reading practice.");
     return;
   }
   const voice = chooseVoice();
   if (!voice) {
     update(card, "No Spanish voice is available yet. Enable a Spanish system voice, try again, or open the transcript.");
     return;
   }
   stop();
   const utterance = new window.SpeechSynthesisUtterance(card.querySelector(".transcript-es").textContent.trim());
   utterance.voice = voice;
   utterance.lang = voice.lang;
   utterance.rate = card.querySelector("[data-speed]").value === "0.8" ? 0.8 : 1;
   const state = {card, utterance, timer:null};
   current = state;
   update(card, "Preparing Spanish audio…", true);
   const finish = message => {
     if (current !== state) return;
     current = null;
     clearTimeout(state.timer);
     update(card, message);
   };
   state.timer = setTimeout(() => {
     if (current === state) stop("Audio didn't start. Try again or open the transcript.");
   }, 8000);
   utterance.onstart = () => {
     if (current !== state) return;
     clearTimeout(state.timer);
     update(card, "Playing a Spanish device voice (" + voice.lang + ").", true);
   };
   utterance.onend = () => finish("Finished. Answer the questions or play again.");
   utterance.onerror = () => finish("Playback was interrupted. Try again or open the transcript.");
   try { synth.speak(utterance); } catch { finish("Playback unavailable. Open the transcript or try another browser."); }
 }
 if (supported) { try { synth.getVoices(); } catch {} }
 for (const card of cards) {
   card.querySelector("[data-speak]").addEventListener("click", () => play(card));
   card.querySelector("[data-stop]").addEventListener("click", () => stop());
 }
 window.addEventListener("pagehide", () => stop());
 for (const form of document.querySelectorAll(".listening-question")) {
   form.addEventListener("submit", event => {
     event.preventDefault();
     const choice = form.querySelector('input[type="radio"]:checked');
     if (!choice) return;
     const out = form.querySelector(".feedback");
     const correct = choice.value === form.dataset.correct;
     out.dataset.status = correct ? "correct" : "retry";
     out.textContent = correct ? "Correct! " + form.dataset.reason : "Not quite. Listen again or open Show answer for an explanation.";
     window.nahtiveAnalytics?.track("practice_answer_checked");
   });
 }
})();
