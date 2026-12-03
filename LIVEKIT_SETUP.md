# LiveKit setup

The Workspace uses LiveKit for real-time audio, video, screen sharing, room chat, and raised hands. The API secret is used only by the Netlify Function; never add it to `config.js` or browser code.

## 1. Apply the database schema

Run the current `supabase-schema.sql` in the Supabase SQL Editor. It creates the room table and policies. Existing role grants remain in place.

## 2. Configure Netlify environment variables

Create a LiveKit Cloud project and set these variables under the Netlify site's environment-variable settings:

- `LIVEKIT_URL` — the project's WebSocket URL (usually starts with `wss://`).
- `LIVEKIT_API_KEY` — the LiveKit API key.
- `LIVEKIT_API_SECRET` — the LiveKit API secret.
- `SUPABASE_URL` — the Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEY` — the same public/publishable key used by the site.

Redeploy the Netlify site after changing environment variables so the token function receives them.

For local development, install dependencies and use `npx netlify dev`; a plain static preview does not run the token function. Put the same variables in an ignored local `.env` file and do not commit it.

## 3. Use the calls

Signed-in members can create meetings. Tutor and Management accounts can create classes; Management must verify their passcode first. Open a room from the Workspace to use the microphone, camera, screen sharing, chat, or request-to-speak controls.
