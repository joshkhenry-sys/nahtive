(() => {
 "use strict";
 const normalize = s => s.trim().toLocaleLowerCase("es").normalize("NFC").replace(/[.!?¿¡]+$/u,"").trim();
 const plain = s => normalize(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const feedback = (form,status,message) => {
   const out = form.querySelector(".feedback");
   out.dataset.status = status;
   out.textContent = message;
 };
 const updateTranscript = form => {
   const passage = form.closest(".listening-passage");
   if (!passage) return;
   const transcript = passage.querySelector(".transcript");
   const status = passage.querySelector(".transcript-lock");
   if (!transcript || !status || !transcript.hidden) return;
   const questions = [...passage.querySelectorAll(".listening-question")];
   const attempted = questions.filter(q => q.dataset.attempted === "true").length;
   if (questions.length && attempted === questions.length) {
     transcript.hidden = false;
     status.textContent = "Transcript unlocked. Review the passage when you're ready.";
   } else {
     status.textContent = attempted + " of " + questions.length + " questions attempted. Attempt all to unlock the transcript.";
   }
 };
 const lockForm = (form,label) => {
   form.dataset.resolved = "true";
   for (const input of form.querySelectorAll("input")) input.disabled = true;
   const button = form.querySelector('button[type="submit"]');
   if (button) {
     button.disabled = true;
     button.textContent = label;
   }
 };
 for (const form of document.querySelectorAll(".practice-form, .listening-question")) {
   const listening = form.classList.contains("listening-question");
   // Also handle a cached copy of the pre-update HTML without exposing its old answer control.
   const previousDisclosure = form.querySelector("details");
   const previousSolution = previousDisclosure?.querySelector("strong")?.textContent;
   if (previousDisclosure) previousDisclosure.hidden = true;
   let attempts = 0, lastAttempt = null;
   form.addEventListener("submit", event => {
     event.preventDefault();
     if (form.dataset.resolved === "true") return;
     const input = form.querySelector(listening ? 'input[type="radio"]:checked' : "input");
     const actual = input ? (listening ? input.value : normalize(input.value)) : "";
     if (!actual) {
       feedback(form,"retry",listening ? "Choose an answer first." : "Enter an answer first.");
       return;
     }
     if (actual === lastAttempt) {
       feedback(form,"retry","Try a different answer before checking again.");
       return;
     }
     lastAttempt = actual;
     attempts++;
     form.dataset.attempted = "true";
     const solution = listening ? (form.dataset.solution || previousSolution || "") : form.dataset.answer;
     const correct = actual === (listening ? form.dataset.correct : normalize(solution));
     if (correct) {
       feedback(form,"correct",(attempts === 1 ? "Correct! " : "Correct on your second attempt! ") + form.dataset.reason);
       lockForm(form,"Correct");
     } else if (attempts === 1) {
       const hint = listening ? "Not quite. Listen again and choose another answer."
         : plain(actual) === plain(solution) ? "Almost. Check the written accent and try again."
         : "Not quite. Try once more.";
       feedback(form,"retry",hint);
     } else {
       feedback(form,"review","Correct answer: " + solution + " — " + form.dataset.reason);
       lockForm(form,"Reviewed");
     }
     if (listening) updateTranscript(form);
     window.nahtiveAnalytics?.track("practice_answer_checked");
   });
 }
 const search = document.querySelector("#verb-search");
 if (search) {
   const items = [...document.querySelectorAll("#verb-list li")];
   const filter = () => {
     const q = plain(search.value);
     let n = 0;
     for (const item of items) {
       item.hidden = !plain(item.textContent).includes(q);
       if (!item.hidden) n++;
     }
     document.querySelector("#verb-count").textContent = n + " of " + items.length + " verbs";
   };
   search.addEventListener("input",filter);
   filter();
 }
})();
