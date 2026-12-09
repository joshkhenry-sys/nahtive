# Ñahtive lesson generation

## Current architecture
- The browser classroom renders lessons and runs the drills.
- This Edge Function generates new lesson content on demand.
- The generation model follows the fixed Ñahtive instructional and language-quality standard.
- Supabase stores learner progress and attempts; it is not the curriculum author or an instructor persona.
- Generated lesson content is cached in the browser so a learner can revisit it. Progress tracking remains separate.

## Natural-language standard
Generated content must use contemporary, common Latin American Spanish appropriate to the scenario and CEFR level. Each expression must sound natural in the stated relationship and register. Regional forms must be labeled. Grammar is selected to support the communication task, never the other way around.

The generator rejects operational/military/security subject matter. The intensive training method is used for the learning sequence only: listening, noticing, explanation, drills, guided interaction and independent performance.

## Activation
The Edge Function is deployed as `generate-lesson`. Add a Google Gemini API key as a Supabase Edge Function secret named `GEMINI_API_KEY`. Optionally set `GEMINI_MODEL`; default is `gemini-2.5-flash`.

Supabase Dashboard → Edge Functions → Secrets:
- `GEMINI_API_KEY`: your Gemini API key
- `GEMINI_MODEL`: optional model identifier

Never place the Gemini key in browser code, localStorage, GitHub, or Vercel public environment variables.

The browser calls the function through the signed-in Supabase client. The generated lesson is validated, appended to the current CEFR level, and cached locally. Supabase continues to store learner progress separately.
