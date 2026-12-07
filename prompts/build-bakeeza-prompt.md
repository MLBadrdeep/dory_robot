Build a Vite + React app called Bakeeza: a voice assistant on the
Gemini Live API (@google/genai). Add a tiny Hono backend that issues
short-lived ephemeral tokens so the API key never reaches the browser.
Stream mic audio as 16 kHz PCM, play the 24 kHz audio reply,
and show a glowing orb that reacts to the audio level.