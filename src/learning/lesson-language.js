/* Ñahtive lesson language utilities — extracted from the Phase 2 web baseline, behavior unchanged. */
(function (root) {
  'use strict';
    function normalizeText(str) {
      return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[¿?¡!.,;:()"'“”]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function getPronunciationTarget(lesson) {
      const drill = lesson?.chunkDrill || {};
      const text = value => typeof value === 'string' ? value.trim() : '';
      const key = value => text(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const turns = value => {
        const s = text(value);
        if (!s) return [];
        // Spanish dialogue uses a leading raya for every speaker. Preserve ordinary internal punctuation.
        if (/^[—–]\s*/u.test(s)) return s.split(/[—–]/u).map(t => t.trim()).filter(Boolean);
        if (/^-\s+/u.test(s) && /\s+-\s+/u.test(s)) return s.split(/(?:^|\s+)-\s+/u).map(t => t.trim()).filter(Boolean);
        if (/[.!?]\s+[—–]\s*/u.test(s)) return s.split(/(?<=[.!?])\s+[—–]\s*/u).map(t => t.trim()).filter(Boolean);
        const bulleted = s.split(/\r?\n/).filter(t => t.trim());
        if (bulleted.length > 1 && bulleted.every(t => /^\s*[-—–]\s*/u.test(t))) return bulleted.map(t => t.replace(/^\s*[-—–]\s*/u, '').trim()).filter(Boolean);
        // Support labeled turns in older generated lessons, including A/B, names and "Speaker 1".
        const labels = [...s.matchAll(/(?:^|(?<=\n)|(?<=[.!?])\s+)(?:[A-ZÁÉÍÓÚÑ][\p{L}\d_-]*(?:[ \t]+[\p{L}\d_-]+){0,2}|(?:speaker|persona|hablante)\s*\d+)[ \t]*:[ \t]*/gu)];
        if (labels.length >= 2 && labels[0].index === 0) return labels.map((m,i) => s.slice((m.index ?? 0) + m[0].length, labels[i+1]?.index ?? s.length).trim()).filter(Boolean);
        if (labels.length === 1 && labels[0].index === 0) return [s.slice(labels[0][0].length).trim()].filter(Boolean);
        return [s];
      };
      const shadow = text(drill.shadowEs), english = text(drill.shadowEn);
      const sources = [lesson?.blindListening?.promptEs, lesson?._activeBlind?.promptEs].map(text).filter(Boolean);
      const shadowTurns = turns(shadow);
      const core = text(drill.chunkEs);
      const speechKey = value => key(turns(value).join(' '));
      const duplicatesListening = value => sources.some(source => speechKey(source) === speechKey(value));
      const sourceIsDialogue = sources.some(source => turns(source).length > 1);
      const fullDialogue = value => turns(value).length > 1 || (sourceIsDialogue && duplicatesListening(value));
      const sameSource = duplicatesListening(shadow);
      const cleanedShadow = shadowTurns.length === 1 ? shadowTurns[0] : '';
      const safe = (value, avoidSource = true) => {
        const parts = turns(value);
        return parts.length === 1 && !fullDialogue(value) && (!avoidSource || !duplicatesListening(value)) ? parts[0] : '';
      };
      const pair = (es, en, avoidSource = true) => {
        const phrase = safe(es, avoidSource);
        const gloss = turns(en);
        return phrase && gloss.length === 1 ? { es: phrase, en: gloss[0], isolated: true } : null;
      };
      // Normal single-speaker models remain unchanged. Separate a verbatim listening passage
      // from productive practice whenever a shorter, taught expression is available.
      if (cleanedShadow && !fullDialogue(shadow) && !sameSource && turns(english).length <= 1) {
        return { es: cleanedShadow, en: turns(english)[0] || '', isolated: cleanedShadow !== shadow };
      }
      const corePair = pair(core, drill.meaningEn);
      if (corePair) return corePair;
      const englishTurns = turns(english);
      if (shadowTurns.length > 1 && englishTurns.length === shadowTurns.length) {
        for (let i = 0; i < shadowTurns.length; i++) {
          const matched = pair(shadowTurns[i], englishTurns[i]);
          if (matched) return matched;
        }
      }
      for (const item of Array.isArray(drill.vocabulary) ? drill.vocabulary : []) {
        const vocabularyPair = pair(item?.es, item?.en);
        if (vocabularyPair) return vocabularyPair;
      }
      if (shadowTurns.length > 1) {
        const phrase = shadowTurns.map(t => safe(t)).find(Boolean);
        if (phrase) return { es: phrase, en: '', isolated: true };
      }
      if (cleanedShadow && !fullDialogue(shadow) && !sameSource) return { es: cleanedShadow, en: '', isolated: true };
      const fallback = safe(lesson?.opiScenario?.targetEs) || safe(lesson?.assemble?.targetEs);
      if (fallback) return { es: fallback, en: '', isolated: true };
      // A single-speaker listening model can remain if no alternative exists. Never
      // use an identified multi-speaker exchange as the pronunciation reference.
      if (cleanedShadow && !fullDialogue(shadow) && !sourceIsDialogue && !/[.!?]\s+\S/u.test(cleanedShadow) && turns(english).length <= 1) return { es: cleanedShadow, en: turns(english)[0] || '', isolated: false };
      return { es: '', en: '', isolated: true };
    }

    // Reject instructional English accidentally placed in Spanish listening content.
    function validListeningText(value) {
      if (typeof value !== 'string' || !value.trim()) return false;
      if (/^\s*¿[^?]+\?\s*$/.test(value) || /(?:^|[.!?]\s*)(escucha|elige|selecciona|responde|contesta)\b/i.test(value)) return false;
      return !/\b(?:listen before reading|listen to (?:the|this)|choose the|select the|the speaker|what does|where is|read the|answer the|transcript hidden)\b/i.test(value);
    }

  root.NahtiveLessonLanguage = Object.freeze({
    normalizeText,
    getPronunciationTarget,
    validListeningText
  });
})(globalThis);
