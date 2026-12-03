const { AccessToken } = require('livekit-server-sdk');

const jsonResponse = (statusCode, body) => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
  },
  body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Use POST to request a room token.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const liveKitUrl = process.env.LIVEKIT_URL;
  const liveKitApiKey = process.env.LIVEKIT_API_KEY;
  const liveKitApiSecret = process.env.LIVEKIT_API_SECRET;
  const missingSettings = [
    ['SUPABASE_URL', supabaseUrl],
    ['SUPABASE_PUBLISHABLE_KEY', supabaseKey],
    ['LIVEKIT_URL', liveKitUrl],
    ['LIVEKIT_API_KEY', liveKitApiKey],
    ['LIVEKIT_API_SECRET', liveKitApiSecret]
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missingSettings.length) {
    return jsonResponse(503, {
      error: `Live calling is not configured. Missing Netlify environment variables: ${missingSettings.join(', ')}.`
    });
  }

  const authorization = event.headers?.authorization || event.headers?.Authorization || '';
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) {
    return jsonResponse(401, { error: 'Sign in before joining a call.' });
  }

  let requestBody;
  try {
    requestBody = JSON.parse(event.body || '');
  } catch {
    return jsonResponse(400, { error: 'The request body must be valid JSON.' });
  }

  const roomId = String(requestBody?.roomId || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) {
    return jsonResponse(400, { error: 'A valid room ID is required.' });
  }

  try {
    const supabaseHeaders = {
      apikey: supabaseKey,
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    };
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: supabaseHeaders
    });
    if (!authResponse.ok) {
      return jsonResponse(401, { error: 'Your Workspace session could not be verified. Sign in again.' });
    }

    const user = await authResponse.json();
    if (!user?.id) {
      return jsonResponse(401, { error: 'Your Workspace session could not be verified. Sign in again.' });
    }
    const queryFor = (table, query) => {
      const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
      url.search = new URLSearchParams(query).toString();
      return url;
    };
    const [profileResponse, roomResponse] = await Promise.all([
      fetch(
        queryFor('profiles', { select: 'id,full_name', id: `eq.${user.id}` }),
        { headers: supabaseHeaders }
      ),
      fetch(
        queryFor('workspace_rooms', {
          select: 'id,title,room_type,scheduled_at',
          id: `eq.${roomId}`
        }),
        { headers: supabaseHeaders }
      )
    ]);

    if (!profileResponse.ok) {
      return jsonResponse(403, { error: 'Your Workspace profile could not be loaded.' });
    }
    if (!roomResponse.ok) {
      return jsonResponse(403, { error: 'You do not have permission to join this room.' });
    }

    const [profiles, rooms] = await Promise.all([
      profileResponse.json(),
      roomResponse.json()
    ]);
    const profile = profiles[0];
    const room = rooms[0];
    if (!profile || !room) {
      return jsonResponse(404, { error: 'The room or Workspace profile no longer exists.' });
    }
    if (
      room.scheduled_at &&
      Date.parse(room.scheduled_at) > Date.now() + 5 * 60 * 1000
    ) {
      return jsonResponse(403, {
        error: 'This scheduled meeting can be joined five minutes before its start time.'
      });
    }

    const token = new AccessToken(liveKitApiKey, liveKitApiSecret, {
      identity: user.id,
      name: profile.full_name,
      ttl: '2h'
    });
    token.addGrant({
      roomJoin: true,
      room: room.id,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true
    });

    return jsonResponse(200, {
      token: await token.toJwt(),
      serverUrl: liveKitUrl,
      room: {
        id: room.id,
        title: room.title,
        type: room.room_type
      },
      participantName: profile.full_name
    });
  } catch (error) {
    console.error('Unable to issue a LiveKit room token.', error);
    return jsonResponse(500, {
      error: `Could not prepare the call: ${error.message}`
    });
  }
};
