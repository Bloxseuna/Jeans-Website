# LiveKit setup

The Workspace uses LiveKit for real-time audio, video, screen sharing, room chat, raised hands, and shared whiteboard strokes. Camera drawing uses MediaPipe hand tracking in the browser; it requests camera permission separately from the meeting camera. The API secret is used only by the Netlify Function; never add it to `config.js` or browser code.

## 1. Apply the database schema

Run the current `supabase-schema.sql` in the Supabase SQL Editor. It creates the room and meeting-request tables, private scheduled rooms, authorization policies, and RPCs. Existing role grants remain in place.

## 2. Configure Netlify environment variables

Create a LiveKit Cloud project and set these variables under the Netlify site's environment-variable settings:

- `LIVEKIT_URL` — the project's WebSocket URL (usually starts with `wss://`).
- `LIVEKIT_API_KEY` — the LiveKit API key.
- `LIVEKIT_API_SECRET` — the LiveKit API secret.
- `SUPABASE_URL` — the Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEY` — the same public/publishable key used by the site.

In Netlify, open the site, go to **Site configuration → Environment variables**, and add each variable above. The Supabase URL and publishable key are already in `config.js`; copy those values into Netlify. Get the three LiveKit values from your LiveKit Cloud project. Do not add a Supabase service-role key.

Netlify's secret scanner omits only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, because these values are public and are also used by browser code. Secret scanning remains enabled for other values, including the LiveKit API key and secret.

After saving, trigger a new deploy so the function receives the variables. If the Workspace still says the variables are missing, check that they are configured for the correct Netlify site and deploy context.

For local development, install dependencies and use `npx netlify dev`; a plain static preview does not run the token function. Put the same variables in an ignored local `.env` file and do not commit it.

## 3. Schedule a Founder meeting

Signed-in members can request a 30-minute meeting time in their local timezone. The request remains pending until verified Management confirms or declines it. Confirming creates a private scheduled room for the member and the Founder; it can be joined five minutes before the requested start. Members can cancel pending or confirmed requests.

## 4. Use the calls

Signed-in members can create meetings. Tutor and Management accounts can create classes; Management must verify their passcode first. Joining opens an expanded meeting view. Use **Open whiteboard** to draw with a mouse, pen, or touch, or choose camera drawing and pinch your thumb and index finger to draw in the air. Camera hand-tracking assets load from jsDelivr and Google-hosted MediaPipe resources. The meeting camera and screen-share controls can be used alongside the whiteboard; the browser will ask you to choose a screen or window to share. Live calls require the Netlify environment variables above.
