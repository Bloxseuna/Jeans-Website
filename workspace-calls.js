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
  const toggleCallSizeBtn = document.getElementById('toggle-call-size-btn');
  const openWhiteboardBtn = document.getElementById('open-whiteboard-btn');
  const closeWhiteboardBtn = document.getElementById('close-whiteboard-btn');
  const whiteboard = document.getElementById('call-whiteboard');
  const whiteboardModePicker = document.getElementById('whiteboard-mode-picker');
  const whiteboardWorkspace = document.getElementById('whiteboard-workspace');
  const whiteboardStandardBtn = document.getElementById('whiteboard-standard-btn');
  const whiteboardCameraBtn = document.getElementById('whiteboard-camera-btn');
  const whiteboardCanvas = document.getElementById('whiteboard-canvas');
  const whiteboardColor = document.getElementById('whiteboard-color');
  const whiteboardWidth = document.getElementById('whiteboard-width');
  const whiteboardClearBtn = document.getElementById('whiteboard-clear-btn');
  const whiteboardStatus = document.getElementById('whiteboard-status');
  const whiteboardCameraVideo = document.getElementById('whiteboard-camera-preview');
  const whiteboardStopCameraBtn = document.getElementById('whiteboard-stop-camera-btn');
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
  let boardContext = whiteboardCanvas?.getContext('2d') || null;
  let boardSegments = [];
  let pendingBoardSegments = [];
  let boardPublishTimer = null;
  let drawingPointerId = null;
  let lastPointerPoint = null;
  let cameraStream = null;
  let handLandmarker = null;
  let cameraDrawFrame = null;
  let lastCameraPoint = null;
  let lastDetectionTime = -1;
  let callPanelPlaceholder = null;
  const raisedHands = new Set();
  const videoTiles = new Map();
  const handTrackingVersion = '0.10.35';
  const handTrackingModuleUrl = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${handTrackingVersion}/+esm`;
  const handTrackingWasmUrl = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${handTrackingVersion}/wasm`;
  const handTrackingModelUrl = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  let handTrackingModulePromise = null;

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

  const validBoardSegment = (segment) =>
    segment &&
    [segment.x1, segment.y1, segment.x2, segment.y2, segment.width].every(Number.isFinite) &&
    [segment.x1, segment.y1, segment.x2, segment.y2].every((point) => point >= 0 && point <= 1) &&
    typeof segment.color === 'string' &&
    /^#[0-9a-f]{6}$/i.test(segment.color) &&
    segment.width >= 1 &&
    segment.width <= 24;

  const drawBoardSegment = (segment) => {
    if (!boardContext || !whiteboardCanvas) return;
    const rect = whiteboardCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    boardContext.beginPath();
    boardContext.moveTo(segment.x1 * rect.width, segment.y1 * rect.height);
    boardContext.lineTo(segment.x2 * rect.width, segment.y2 * rect.height);
    boardContext.strokeStyle = segment.color;
    boardContext.lineWidth = segment.width;
    boardContext.lineCap = 'round';
    boardContext.lineJoin = 'round';
    boardContext.stroke();
  };

  const redrawWhiteboard = () => {
    if (!boardContext || !whiteboardCanvas) return;
    const rect = whiteboardCanvas.getBoundingClientRect();
    const pixelRatio = window.devicePixelRatio || 1;
    whiteboardCanvas.width = Math.round(rect.width * pixelRatio);
    whiteboardCanvas.height = Math.round(rect.height * pixelRatio);
    boardContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    boardSegments.forEach(drawBoardSegment);
  };

  const flushBoardSegments = async () => {
    if (boardPublishTimer) {
      clearTimeout(boardPublishTimer);
      boardPublishTimer = null;
    }
    if (!pendingBoardSegments.length || !activeRoom) return;
    const segments = pendingBoardSegments;
    pendingBoardSegments = [];
    for (let index = 0; index < segments.length; index += 50) {
      await sendRoomData({
        type: 'board',
        action: 'segments',
        segments: segments.slice(index, index + 50)
      });
    }
  };

  const queueBoardSegment = (segment) => {
    if (!validBoardSegment(segment)) return;
    boardSegments.push(segment);
    if (boardSegments.length > 4000) boardSegments.splice(0, boardSegments.length - 4000);
    drawBoardSegment(segment);
    pendingBoardSegments.push(segment);
    if (!boardPublishTimer) {
      boardPublishTimer = window.setTimeout(() => {
        void flushBoardSegments().catch((error) => {
          setStatus(whiteboardStatus, `Could not share the drawing: ${error.message}`, true);
        });
      }, 35);
    }
  };

  const clearWhiteboard = async (publish = true) => {
    if (publish) await flushBoardSegments();
    boardSegments = [];
    pendingBoardSegments = [];
    if (boardContext && whiteboardCanvas) {
      boardContext.clearRect(0, 0, whiteboardCanvas.width, whiteboardCanvas.height);
    }
    if (publish && activeRoom) await sendRoomData({ type: 'board', action: 'clear' });
  };

  const drawBetween = (start, end) => {
    const rect = whiteboardCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    queueBoardSegment({
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      color: whiteboardColor.value,
      width: Number(whiteboardWidth.value)
    });
  };

  const handleBoardMessage = (message) => {
    if (message.action === 'clear') {
      void clearWhiteboard(false);
      return;
    }
    if (message.action === 'sync-request') {
      const segments = boardSegments.slice();
      for (let index = 0; index < segments.length; index += 50) {
        void sendRoomData({
          type: 'board',
          action: 'sync-segments',
          segments: segments.slice(index, index + 50)
        }).catch((error) => {
          setStatus(whiteboardStatus, `Could not sync the whiteboard: ${error.message}`, true);
        });
      }
      return;
    }
    if (!['segments', 'sync-segments'].includes(message.action) || !Array.isArray(message.segments)) return;
    message.segments.slice(0, 100).forEach((segment) => {
      if (!validBoardSegment(segment)) return;
      boardSegments.push(segment);
      if (boardSegments.length > 4000) boardSegments.shift();
      drawBoardSegment(segment);
    });
  };

  const stopCameraDrawing = () => {
    if (cameraDrawFrame !== null) cancelAnimationFrame(cameraDrawFrame);
    cameraDrawFrame = null;
    lastCameraPoint = null;
    handLandmarker?.close();
    handLandmarker = null;
    cameraStream?.getTracks().forEach((track) => track.stop());
    cameraStream = null;
    if (whiteboardCameraVideo) {
      whiteboardCameraVideo.pause();
      whiteboardCameraVideo.srcObject = null;
      whiteboardCameraVideo.classList.add('hidden');
    }
    whiteboardStopCameraBtn?.classList.add('hidden');
  };

  const getHandTrackingModule = () => {
    if (!handTrackingModulePromise) handTrackingModulePromise = import(handTrackingModuleUrl);
    return handTrackingModulePromise;
  };

  const trackCameraDrawing = () => {
    if (!handLandmarker || !whiteboardCameraVideo || whiteboardCameraVideo.readyState < 2) {
      cameraDrawFrame = requestAnimationFrame(trackCameraDrawing);
      return;
    }
    if (whiteboardCameraVideo.currentTime !== lastDetectionTime) {
      try {
        lastDetectionTime = whiteboardCameraVideo.currentTime;
        const result = handLandmarker.detectForVideo(whiteboardCameraVideo, performance.now());
        const landmarks = result.landmarks?.[0];
        if (landmarks) {
          const indexTip = landmarks[8];
          const thumbTip = landmarks[4];
          const pinching = Math.hypot(indexTip.x - thumbTip.x, indexTip.y - thumbTip.y) < 0.055;
          if (pinching) {
            const point = { x: 1 - indexTip.x, y: indexTip.y };
            if (lastCameraPoint) drawBetween(lastCameraPoint, point);
            lastCameraPoint = point;
          } else {
            lastCameraPoint = null;
          }
        } else {
          lastCameraPoint = null;
        }
      } catch (error) {
        stopCameraDrawing();
        setStatus(whiteboardStatus, `Hand tracking stopped: ${error.message}`, true);
        return;
      }
    }
    cameraDrawFrame = requestAnimationFrame(trackCameraDrawing);
  };

  const startCameraDrawing = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera drawing requires a supported browser and a secure connection.');
    }
    setStatus(whiteboardStatus, 'Requesting camera permission for hand tracking…');
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user' }
    });
    try {
      const vision = await getHandTrackingModule();
      const fileset = await vision.FilesetResolver.forVisionTasks(handTrackingWasmUrl);
      const options = {
        baseOptions: { modelAssetPath: handTrackingModelUrl, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1
      };
      try {
        handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, options);
      } catch {
        handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          ...options,
          baseOptions: { modelAssetPath: handTrackingModelUrl, delegate: 'CPU' }
        });
      }
      whiteboardCameraVideo.srcObject = cameraStream;
      whiteboardCameraVideo.classList.remove('hidden');
      await whiteboardCameraVideo.play();
      whiteboardStopCameraBtn.classList.remove('hidden');
      setStatus(whiteboardStatus, 'Camera drawing is on. Pinch your thumb and index finger, then move your hand to draw.');
      cameraDrawFrame = requestAnimationFrame(trackCameraDrawing);
    } catch (error) {
      stopCameraDrawing();
      throw error;
    }
  };

  const closeWhiteboard = () => {
    stopCameraDrawing();
    whiteboard.classList.add('hidden');
    openWhiteboardBtn.setAttribute('aria-expanded', 'false');
  };

  const moveCallPanelToViewport = () => {
    if (!callPanelPlaceholder) {
      callPanelPlaceholder = document.createComment('active-call-panel');
      activeCallPanel.parentNode.insertBefore(callPanelPlaceholder, activeCallPanel);
    }
    document.body.append(activeCallPanel);
  };

  const restoreCallPanel = () => {
    if (!callPanelPlaceholder?.parentNode) return;
    callPanelPlaceholder.replaceWith(activeCallPanel);
    callPanelPlaceholder = null;
  };

  const leaveRoom = async () => {
    stopCameraDrawing();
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
    activeCallPanel.classList.remove('is-expanded');
    document.body.classList.remove('call-expanded');
    restoreCallPanel();
    toggleCallSizeBtn?.setAttribute('aria-expanded', 'false');
    toggleCallSizeBtn.textContent = 'Expand meeting';
    closeWhiteboard();
    boardSegments = [];
    pendingBoardSegments = [];
    boardPublishTimer = null;
    if (whiteboardCanvas && boardContext) {
      boardContext.clearRect(0, 0, whiteboardCanvas.width, whiteboardCanvas.height);
    }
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
    moveCallPanelToViewport();
    activeCallPanel.classList.remove('hidden');
    activeCallPanel.classList.add('is-expanded');
    document.body.classList.add('call-expanded');
    toggleCallSizeBtn?.setAttribute('aria-expanded', 'true');
    if (toggleCallSizeBtn) toggleCallSizeBtn.textContent = 'Minimize meeting';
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
          } else if (message.type === 'board') {
            handleBoardMessage(message);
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
      try {
        await sendRoomData({ type: 'board', action: 'sync-request' });
      } catch (error) {
        setStatus(whiteboardStatus, `Could not sync the whiteboard yet: ${error.message}`, true);
      }
      setStatus(activeCallStatus, 'Connected. Your camera and microphone are off until you turn them on.');
      setStatus(roomStatus, `Joined ${room.title}.`);
    } catch (error) {
      if (activeRoom) {
        await activeRoom.disconnect();
        activeRoom = null;
      }
      activeCallPanel.classList.add('hidden');
      activeCallPanel.classList.remove('is-expanded');
      document.body.classList.remove('call-expanded');
      restoreCallPanel();
      toggleCallSizeBtn?.setAttribute('aria-expanded', 'false');
      if (toggleCallSizeBtn) toggleCallSizeBtn.textContent = 'Expand meeting';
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
  toggleCallSizeBtn?.addEventListener('click', () => {
    const expanded = !activeCallPanel.classList.contains('is-expanded');
    if (expanded) moveCallPanelToViewport();
    else restoreCallPanel();
    activeCallPanel.classList.toggle('is-expanded', expanded);
    document.body.classList.toggle('call-expanded', expanded);
    toggleCallSizeBtn.setAttribute('aria-expanded', String(expanded));
    toggleCallSizeBtn.textContent = expanded ? 'Minimize meeting' : 'Expand meeting';
  });
  openWhiteboardBtn?.addEventListener('click', () => {
    whiteboard.classList.remove('hidden');
    whiteboardModePicker.classList.remove('hidden');
    whiteboardWorkspace.classList.add('hidden');
    openWhiteboardBtn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(redrawWhiteboard);
  });
  closeWhiteboardBtn?.addEventListener('click', closeWhiteboard);
  whiteboardStandardBtn?.addEventListener('click', () => {
    whiteboardModePicker.classList.add('hidden');
    whiteboardWorkspace.classList.remove('hidden');
    setStatus(whiteboardStatus, 'Whiteboard ready. Draw with your mouse, pen, or touch.');
    requestAnimationFrame(redrawWhiteboard);
  });
  whiteboardCameraBtn?.addEventListener('click', async () => {
    whiteboardModePicker.classList.add('hidden');
    whiteboardWorkspace.classList.remove('hidden');
    requestAnimationFrame(redrawWhiteboard);
    try {
      await startCameraDrawing();
    } catch (error) {
      setStatus(whiteboardStatus, `Could not start camera drawing: ${error.message}`, true);
    }
  });
  whiteboardStopCameraBtn?.addEventListener('click', () => {
    stopCameraDrawing();
    setStatus(whiteboardStatus, 'Camera drawing stopped. Use the board with mouse, pen, or touch.');
  });
  whiteboardClearBtn?.addEventListener('click', async () => {
    try {
      await clearWhiteboard();
    } catch (error) {
      setStatus(whiteboardStatus, `Could not clear the shared board: ${error.message}`, true);
    }
  });
  whiteboardCanvas?.addEventListener('pointerdown', (event) => {
    if (whiteboardWorkspace.classList.contains('hidden')) return;
    const rect = whiteboardCanvas.getBoundingClientRect();
    drawingPointerId = event.pointerId;
    whiteboardCanvas.setPointerCapture(event.pointerId);
    lastPointerPoint = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
    drawBetween(lastPointerPoint, { x: lastPointerPoint.x + 0.001, y: lastPointerPoint.y });
  });
  whiteboardCanvas?.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drawingPointerId || !lastPointerPoint) return;
    const rect = whiteboardCanvas.getBoundingClientRect();
    const point = {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
    };
    drawBetween(lastPointerPoint, point);
    lastPointerPoint = point;
  });
  const finishPointerDrawing = (event) => {
    if (event.pointerId !== drawingPointerId) return;
    drawingPointerId = null;
    lastPointerPoint = null;
  };
  whiteboardCanvas?.addEventListener('pointerup', finishPointerDrawing);
  whiteboardCanvas?.addEventListener('pointercancel', finishPointerDrawing);
  window.addEventListener('resize', () => requestAnimationFrame(redrawWhiteboard));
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
