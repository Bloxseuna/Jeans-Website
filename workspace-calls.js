document.addEventListener('DOMContentLoaded', () => {
  const context = window.JSI_WORKSPACE_CONTEXT;
  const roomForm = document.getElementById('workspace-room-form');
  const roomTitleInput = document.getElementById('workspace-room-title');
  const roomTypeSelect = document.getElementById('workspace-room-type');
  const roomStatus = document.getElementById('workspace-room-status');
  const roomList = document.getElementById('workspace-room-list');
  const refreshRoomsBtn = document.getElementById('refresh-rooms-btn');
  const activeCallPanel = document.getElementById('active-call-panel');
  const activeCallTitle = document.getElementById('active-call-title');
  const activeCallType = document.getElementById('active-call-type');
  const activeCallStatus = document.getElementById('active-call-status');
  const videoGrid = document.getElementById('call-video-grid');
  const audioBin = document.getElementById('call-audio-bin');
  const participantList = document.getElementById('call-participant-list');
  const chatMessages = document.getElementById('call-chat-messages');
  const chatForm = document.getElementById('call-chat-form');
  const chatInput = document.getElementById('call-chat-input');
  const leaveCallBtn = document.getElementById('leave-call-btn');
  const microphoneBtn = document.getElementById('toggle-microphone-btn');
  const cameraBtn = document.getElementById('toggle-camera-btn');
  const screenShareBtn = document.getElementById('toggle-screen-share-btn');
  const handBtn = document.getElementById('toggle-hand-btn');

  if (!context || !roomForm || !roomList || !activeCallPanel) return;

  const roomEndpoint = '/.netlify/functions/livekit-token';
  const liveKitModuleUrl = 'https://cdn.jsdelivr.net/npm/livekit-client@2.26.2/+esm';
  let liveKitModulePromise = null;
  let activeRoom = null;
  let microphoneEnabled = false;
  let cameraEnabled = false;
  let screenShareEnabled = false;
  let handRaised = false;
  let loadingRooms = false;
  const raisedHands = new Set();
  const videoTiles = new Map();

  const setStatus = (element, message, isError = false) => {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle('is-error', isError);
  };

  const getClient = () => context.getSupabaseClient();
  const getProfile = () => context.getCurrentProfile();
  const getLiveKitModule = () => {
    if (!liveKitModulePromise) liveKitModulePromise = import(liveKitModuleUrl);
    return liveKitModulePromise;
  };

  const refreshRoomPermissions = () => {
    const profile = getProfile();
    const classOption = Array.from(roomTypeSelect?.options || []).find(
      (option) => option.value === 'class'
    );
    if (classOption) {
      classOption.disabled =
        !profile ||
        !['Tutor', 'Management'].includes(profile.role) ||
        (profile.role === 'Management' && !context.isManagementVerified());
    }
    if (roomTypeSelect?.value === 'class' && classOption?.disabled) {
      roomTypeSelect.value = 'meeting';
    }
  };

  const renderRooms = (rooms) => {
    roomList.replaceChildren();
    if (!rooms.length) {
      const empty = document.createElement('p');
      empty.className = 'workspace-empty-state';
      empty.textContent = 'No rooms yet. Create a meeting to get started.';
      roomList.append(empty);
      return;
    }

    const profile = getProfile();
    rooms.forEach((room) => {
      const card = document.createElement('article');
      card.className = 'call-room-card';

      const heading = document.createElement('h4');
      heading.textContent = room.title;
      const meta = document.createElement('p');
      meta.className = 'call-room-meta';
      const scheduledStart = room.scheduled_at ? new Date(room.scheduled_at) : null;
      meta.textContent = scheduledStart
        ? `Meeting · Scheduled ${scheduledStart.toLocaleString()}`
        : `${room.room_type === 'class' ? 'Class' : 'Meeting'} · Created ${new Date(room.created_at).toLocaleString()}`;

      const actions = document.createElement('div');
      actions.className = 'call-room-actions';
      const joinButton = document.createElement('button');
      joinButton.className = 'primary-nav-btn meeting-join-button';
      joinButton.type = 'button';
      const canJoinScheduledRoom =
        !scheduledStart || Date.now() >= scheduledStart.getTime() - 5 * 60 * 1000;
      joinButton.disabled = !canJoinScheduledRoom;
      joinButton.textContent = canJoinScheduledRoom ? 'Join room' : 'Join opens 5 minutes before';
      joinButton.addEventListener('click', () => joinRoom(room));
      actions.append(joinButton);

      if (
        room.created_by === profile?.id &&
        (profile.role !== 'Management' || context.isManagementVerified())
      ) {
        const closeButton = document.createElement('button');
        closeButton.className = 'secondary-btn';
        closeButton.type = 'button';
        closeButton.textContent = 'Close room';
        closeButton.addEventListener('click', () => closeRoom(room));
        actions.append(closeButton);
      }

      card.append(heading, meta, actions);
      roomList.append(card);
    });
  };

  const loadRooms = async () => {
    if (loadingRooms) return;
    const client = getClient();
    if (!client || !getProfile()) {
      setStatus(roomStatus, 'Sign in to see Workspace rooms.');
      return;
    }

    loadingRooms = true;
    setStatus(roomStatus, 'Loading available rooms…');
    const { data, error } = await client
      .from('workspace_rooms')
      .select('id, title, room_type, created_by, created_at, scheduled_at')
      .order('created_at', { ascending: false });
    loadingRooms = false;

    if (error) {
      setStatus(roomStatus, `Could not load rooms: ${error.message}`, true);
      return;
    }
    renderRooms(data || []);
    setStatus(roomStatus, data?.length ? `${data.length} room${data.length === 1 ? '' : 's'} available.` : 'No rooms are open yet.');
    refreshRoomPermissions();
  };

  const renderParticipants = () => {
    if (!activeRoom || !participantList) return;
    participantList.replaceChildren();
    const participants = [
      activeRoom.localParticipant,
      ...activeRoom.remoteParticipants.values()
    ];
    participants.forEach((participant) => {
      const row = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = participant.name || participant.identity;
      row.append(name);
      if (raisedHands.has(participant.identity)) {
        const hand = document.createElement('span');
        hand.className = 'call-hand-status';
        hand.textContent = 'Requested to speak';
        row.append(hand);
      }
      participantList.append(row);
    });
  };

  const createVideoTile = (participant, publication) => {
    const source = String(publication.source || publication.kind || 'video');
    const key = `${participant.identity}:${source}`;
    if (videoTiles.has(key)) return videoTiles.get(key);

    const tile = document.createElement('div');
    tile.className = 'call-video-tile';
    tile.dataset.participant = participant.identity;
    const name = document.createElement('span');
    name.className = 'participant-name';
    const sourceLabel = source.toLowerCase().includes('screen') ? ' · Screen' : '';
    name.textContent = `${participant.name || participant.identity}${sourceLabel}`;
    tile.append(name);
    videoGrid.append(tile);
    videoTiles.set(key, tile);
    return tile;
  };

  const attachTrack = (track, participant, publication, isLocal = false) => {
    if (!track || !participant) return;
    if (track.kind === 'audio') {
      if (isLocal) return;
      const audio = track.attach();
      audio.autoplay = true;
      audio.playsInline = true;
      audioBin.append(audio);
      return;
    }

    if (track.kind === 'video') {
      const tile = createVideoTile(participant, publication);
      const video = track.attach();
      video.autoplay = true;
      video.playsInline = true;
      video.muted = isLocal;
      tile.prepend(video);
    }
  };

  const detachTrack = (track, participant, publication) => {
    track.detach().forEach((element) => element.remove());
    if (track.kind === 'audio') return;
    const source = String(publication.source || publication.kind || 'video');
    const tile = videoTiles.get(`${participant.identity}:${source}`);
    if (tile && !tile.querySelector('video')) {
      tile.remove();
      videoTiles.delete(`${participant.identity}:${source}`);
    }
  };

  const appendChatMessage = (name, message, sentAt = Date.now()) => {
    if (!chatMessages) return;
    const entry = document.createElement('p');
    entry.className = 'call-chat-message';
    const sender = document.createElement('strong');
    sender.textContent = `${name} · `;
    const text = document.createElement('span');
    text.textContent = message;
    const time = document.createElement('time');
    time.dateTime = new Date(sentAt).toISOString();
    time.textContent = new Date(sentAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
    time.className = 'call-message-time';
    entry.append(sender, text, time);
    chatMessages.append(entry);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  };

  const sendRoomData = async (payload) => {
    if (!activeRoom) throw new Error('Join a room first.');
    await activeRoom.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify(payload)),
      { reliable: true, topic: 'workspace' }
    );
  };

  const leaveRoom = async () => {
    if (activeRoom) {
      const room = activeRoom;
      activeRoom = null;
      await room.disconnect();
    }
    microphoneEnabled = false;
    cameraEnabled = false;
    screenShareEnabled = false;
    handRaised = false;
    raisedHands.clear();
    videoTiles.clear();
    videoGrid?.replaceChildren();
    audioBin?.replaceChildren();
    participantList?.replaceChildren();
    chatMessages?.replaceChildren();
    activeCallPanel.classList.add('hidden');
    microphoneBtn.textContent = 'Turn microphone on';
    cameraBtn.textContent = 'Turn camera on';
    screenShareBtn.textContent = 'Share screen';
    handBtn.textContent = 'Request to speak';
    [microphoneBtn, cameraBtn, screenShareBtn, handBtn].forEach((button) => {
      button?.setAttribute('aria-pressed', 'false');
    });
    await loadRooms();
  };

  const joinRoom = async (room) => {
    if (activeRoom) await leaveRoom();
    const client = getClient();
    if (!client) {
      setStatus(roomStatus, 'The Workspace sign-in client is unavailable.', true);
      return;
    }

    setStatus(roomStatus, `Preparing to join ${room.title}…`);
    activeCallTitle.textContent = room.title;
    activeCallType.textContent = room.room_type === 'class' ? 'Class' : 'Meeting';
    activeCallPanel.classList.remove('hidden');
    setStatus(activeCallStatus, 'Requesting a secure room token…');

    try {
      const [{ data: sessionData, error: sessionError }, liveKit] = await Promise.all([
        client.auth.getSession(),
        getLiveKitModule()
      ]);
      if (sessionError) throw sessionError;
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Your Workspace session expired. Sign in again.');

      const response = await fetch(roomEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ roomId: room.id })
      });
      const tokenData = await response.json();
      if (!response.ok) throw new Error(tokenData.error || 'The call service could not issue a room token.');

      const liveRoom = new liveKit.Room({ adaptiveStream: true, dynacast: true });
      activeRoom = liveRoom;
      liveRoom.on(liveKit.RoomEvent.TrackSubscribed, (track, publication, participant) => {
        attachTrack(track, participant, publication);
      });
      liveRoom.on(liveKit.RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
        detachTrack(track, participant, publication);
      });
      liveRoom.on(liveKit.RoomEvent.LocalTrackPublished, (publication, participant) => {
        attachTrack(publication.track, participant, publication, true);
      });
      liveRoom.on(liveKit.RoomEvent.LocalTrackUnpublished, (publication, participant) => {
        if (publication.track) detachTrack(publication.track, participant, publication);
        if (String(publication.source).toLowerCase().includes('screen')) {
          screenShareEnabled = false;
          screenShareBtn.textContent = 'Share screen';
          screenShareBtn.setAttribute('aria-pressed', 'false');
        }
      });
      liveRoom.on(liveKit.RoomEvent.ParticipantConnected, renderParticipants);
      liveRoom.on(liveKit.RoomEvent.ParticipantDisconnected, (participant) => {
        raisedHands.delete(participant.identity);
        renderParticipants();
      });
      liveRoom.on(liveKit.RoomEvent.DataReceived, (payload, participant) => {
        if (!participant) return;
        try {
          const message = JSON.parse(new TextDecoder().decode(payload));
          if (message.type === 'chat' && typeof message.text === 'string') {
            appendChatMessage(participant.name || participant.identity, message.text, message.sentAt);
          } else if (message.type === 'hand' && typeof message.raised === 'boolean') {
            if (message.raised) raisedHands.add(participant.identity);
            else raisedHands.delete(participant.identity);
            renderParticipants();
          }
        } catch {
          setStatus(activeCallStatus, 'A room message could not be decoded.', true);
        }
      });
      liveRoom.on(liveKit.RoomEvent.Disconnected, () => {
        setStatus(activeCallStatus, 'Disconnected from the room.');
      });

      await liveRoom.connect(tokenData.serverUrl, tokenData.token);
      renderParticipants();
      setStatus(activeCallStatus, 'Connected. Your camera and microphone are off until you turn them on.');
      setStatus(roomStatus, `Joined ${room.title}.`);
    } catch (error) {
      if (activeRoom) {
        await activeRoom.disconnect();
        activeRoom = null;
      }
      activeCallPanel.classList.add('hidden');
      setStatus(roomStatus, `Could not join ${room.title}: ${error.message}`, true);
    }
  };

  const closeRoom = async (room) => {
    const client = getClient();
    const { error } = await client.from('workspace_rooms').delete().eq('id', room.id);
    if (error) {
      setStatus(roomStatus, `Could not close the room: ${error.message}`, true);
      return;
    }
    setStatus(roomStatus, `Closed ${room.title}.`);
    await loadRooms();
  };

  roomForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const client = getClient();
    const profile = getProfile();
    if (!client || !profile) {
      setStatus(roomStatus, 'Sign in before creating a room.', true);
      return;
    }

    const title = roomTitleInput.value.trim();
    const roomType = roomTypeSelect.value;
    if (roomType === 'class') {
      if (!['Tutor', 'Management'].includes(profile.role)) {
        setStatus(roomStatus, 'Only Tutors or Management can create class rooms.', true);
        return;
      }
      if (profile.role === 'Management' && !context.isManagementVerified()) {
        setStatus(roomStatus, 'Verify your Management passcode before creating a class room.', true);
        return;
      }
    }

    const { data, error } = await client
      .from('workspace_rooms')
      .insert({
        title,
        room_type: roomType,
        created_by: profile.id
      })
      .select('id, title, room_type, created_by, created_at')
      .single();
    if (error) {
      setStatus(roomStatus, `Could not create the room: ${error.message}`, true);
      return;
    }
    roomForm.reset();
    refreshRoomPermissions();
    await loadRooms();
    await joinRoom(data);
  });

  refreshRoomsBtn?.addEventListener('click', loadRooms);
  leaveCallBtn?.addEventListener('click', leaveRoom);
  microphoneBtn?.addEventListener('click', async () => {
    if (!activeRoom) return;
    try {
      microphoneEnabled = !microphoneEnabled;
      await activeRoom.localParticipant.setMicrophoneEnabled(microphoneEnabled);
      microphoneBtn.textContent = microphoneEnabled ? 'Mute microphone' : 'Turn microphone on';
      microphoneBtn.setAttribute('aria-pressed', String(microphoneEnabled));
      setStatus(activeCallStatus, microphoneEnabled ? 'Microphone is on.' : 'Microphone is muted.');
    } catch (error) {
      microphoneEnabled = false;
      microphoneBtn.textContent = 'Turn microphone on';
      microphoneBtn.setAttribute('aria-pressed', 'false');
      setStatus(activeCallStatus, `Could not change microphone state: ${error.message}`, true);
    }
  });
  cameraBtn?.addEventListener('click', async () => {
    if (!activeRoom) return;
    try {
      cameraEnabled = !cameraEnabled;
      await activeRoom.localParticipant.setCameraEnabled(cameraEnabled);
      cameraBtn.textContent = cameraEnabled ? 'Turn camera off' : 'Turn camera on';
      cameraBtn.setAttribute('aria-pressed', String(cameraEnabled));
      setStatus(activeCallStatus, cameraEnabled ? 'Camera is on.' : 'Camera is off.');
    } catch (error) {
      cameraEnabled = false;
      cameraBtn.textContent = 'Turn camera on';
      cameraBtn.setAttribute('aria-pressed', 'false');
      setStatus(activeCallStatus, `Could not change camera state: ${error.message}`, true);
    }
  });
  screenShareBtn?.addEventListener('click', async () => {
    if (!activeRoom) return;
    try {
      screenShareEnabled = !screenShareEnabled;
      await activeRoom.localParticipant.setScreenShareEnabled(screenShareEnabled);
      screenShareBtn.textContent = screenShareEnabled ? 'Stop sharing screen' : 'Share screen';
      screenShareBtn.setAttribute('aria-pressed', String(screenShareEnabled));
    } catch (error) {
      screenShareEnabled = false;
      screenShareBtn.textContent = 'Share screen';
      screenShareBtn.setAttribute('aria-pressed', 'false');
      setStatus(activeCallStatus, `Could not share the screen: ${error.message}`, true);
    }
  });
  handBtn?.addEventListener('click', async () => {
    if (!activeRoom) return;
    try {
      handRaised = !handRaised;
      await sendRoomData({ type: 'hand', raised: handRaised });
      if (handRaised) raisedHands.add(activeRoom.localParticipant.identity);
      else raisedHands.delete(activeRoom.localParticipant.identity);
      handBtn.textContent = handRaised ? 'Lower hand' : 'Request to speak';
      handBtn.setAttribute('aria-pressed', String(handRaised));
      renderParticipants();
    } catch (error) {
      setStatus(activeCallStatus, `Could not update your speaking request: ${error.message}`, true);
    }
  });
  chatForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = chatInput.value.trim();
    if (!text || !activeRoom) return;
    try {
      const sentAt = Date.now();
      await sendRoomData({ type: 'chat', text, sentAt });
      appendChatMessage(activeRoom.localParticipant.name || 'You', text, sentAt);
      chatInput.value = '';
      chatInput.focus();
    } catch (error) {
      setStatus(activeCallStatus, `Could not send chat message: ${error.message}`, true);
    }
  });

  window.addEventListener('pagehide', () => {
    activeRoom?.disconnect();
  });

  context.profileChanged = refreshRoomPermissions;
  window.JSI_WORKSPACE_CALLS = { loadRooms, leaveRoom, joinRoom, refreshRoomPermissions };
  refreshRoomPermissions();
});
