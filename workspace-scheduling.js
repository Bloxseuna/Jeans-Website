document.addEventListener('DOMContentLoaded', () => {
  const context = window.JSI_WORKSPACE_CONTEXT;
  const requestForm = document.getElementById('founder-meeting-request-form');
  const requestedAtInput = document.getElementById('founder-meeting-time');
  const messageInput = document.getElementById('founder-meeting-message');
  const submitButton = document.getElementById('founder-meeting-submit-btn');
  const statusElement = document.getElementById('founder-meeting-status');
  const myRequestsList = document.getElementById('founder-meeting-my-requests');
  const adminPanel = document.getElementById('founder-meeting-admin-panel');
  const adminRequestsList = document.getElementById('founder-meeting-admin-requests');
  const refreshButton = document.getElementById('refresh-founder-meetings-btn');

  if (!context || !requestForm || !myRequestsList || !adminPanel) return;

  let loading = false;

  const getClient = () => context.getSupabaseClient();
  const getProfile = () => context.getCurrentProfile();

  const setStatus = (message, isError = false) => {
    statusElement.textContent = message;
    statusElement.classList.toggle('is-error', isError);
  };

  const setMinimumRequestTime = () => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    requestedAtInput.min = now.toISOString().slice(0, 16);
  };

  const formatMeetingTime = (value) => new Date(value).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  const createActionButton = (label, className, action, disabled = false) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.disabled = disabled;
    button.addEventListener('click', action);
    return button;
  };

  const addScheduledRoomAction = (actions, request) => {
    if (request.status !== 'confirmed' || !request.room_id) return;
    const roomStart = new Date(request.requested_at).getTime();
    const canJoin = Date.now() >= roomStart - 5 * 60 * 1000;
    const button = createActionButton(
      canJoin ? 'Join scheduled meeting' : 'Join opens 5 minutes before',
      'primary-nav-btn meeting-join-button',
      () => joinScheduledRoom(request.room_id),
      !canJoin
    );
    actions.append(button);
  };

  const createRequestCard = (request, isManagementView = false) => {
    const card = document.createElement('article');
    card.className = 'call-room-card meeting-request-card';

    const heading = document.createElement('h4');
    heading.textContent = isManagementView
      ? request.requester_name || 'Workspace member'
      : 'Founder meeting request';

    const email = document.createElement('p');
    email.className = 'call-room-meta';
    email.textContent = isManagementView ? request.requester_email || '' : '';

    const meetingTime = document.createElement('p');
    meetingTime.className = 'call-room-meta';
    meetingTime.textContent = `Requested: ${formatMeetingTime(request.requested_at)} (your local time)`;

    const status = document.createElement('p');
    status.className = 'meeting-request-status';
    status.textContent = `Status: ${request.status.charAt(0).toUpperCase()}${request.status.slice(1)}`;

    card.append(heading);
    if (email.textContent) card.append(email);
    card.append(meetingTime, status);

    if (request.message) {
      const message = document.createElement('p');
      message.className = 'meeting-request-message';
      message.textContent = request.message;
      card.append(message);
    }

    const actions = document.createElement('div');
    actions.className = 'call-room-actions meeting-request-actions';
    const isFounder =
      String(getProfile()?.email || '').toLowerCase() === 'jean.dommisse@gmail.com';
    if (!isManagementView || isFounder) addScheduledRoomAction(actions, request);

    if (isManagementView && request.status === 'pending') {
      actions.append(
        createActionButton('Confirm', 'primary-nav-btn', () => respondToRequest(request.id, 'confirmed')),
        createActionButton('Decline', 'secondary-btn', () => respondToRequest(request.id, 'declined'))
      );
    } else if (
      !isManagementView &&
      ['pending', 'confirmed'].includes(request.status)
    ) {
      actions.append(
        createActionButton('Cancel request', 'secondary-btn', () => cancelRequest(request.id))
      );
    }

    if (actions.childElementCount) card.append(actions);
    return card;
  };

  const renderRequests = (list, requests, isManagementView = false) => {
    list.replaceChildren();
    if (!requests.length) {
      const empty = document.createElement('p');
      empty.className = 'workspace-empty-state';
      empty.textContent = isManagementView
        ? 'There are no meeting requests to review.'
        : 'You have no meeting requests yet.';
      list.append(empty);
      return;
    }
    requests.forEach((request) => list.append(createRequestCard(request, isManagementView)));
  };

  const joinScheduledRoom = async (roomId) => {
    const client = getClient();
    if (!client || !window.JSI_WORKSPACE_CALLS?.joinRoom) {
      setStatus('The call controls are not ready. Reload Workspace and try again.', true);
      return;
    }
    const { data: room, error } = await client
      .from('workspace_rooms')
      .select('id, title, room_type, created_by, created_at, scheduled_at')
      .eq('id', roomId)
      .single();
    if (error) {
      setStatus(`Could not load the scheduled meeting room: ${error.message}`, true);
      return;
    }
    await window.JSI_WORKSPACE_CALLS.joinRoom(room);
  };

  const cancelRequest = async (requestId) => {
    const client = getClient();
    if (!client) {
      setStatus('Sign in again before cancelling this request.', true);
      return;
    }
    const { error } = await client.rpc('workspace_cancel_founder_meeting_request', {
      requested_request_id: requestId
    });
    if (error) {
      setStatus(`Could not cancel the meeting request: ${error.message}`, true);
      return;
    }
    setStatus('Meeting request cancelled.');
    await refresh();
    await window.JSI_WORKSPACE_CALLS?.loadRooms();
  };

  const respondToRequest = async (requestId, decision) => {
    const client = getClient();
    if (!client) {
      setStatus('Sign in again before reviewing this request.', true);
      return;
    }
    const { error } = await client.rpc('workspace_respond_founder_meeting_request', {
      requested_request_id: requestId,
      requested_decision: decision
    });
    if (error) {
      setStatus(`Could not ${decision} the meeting request: ${error.message}`, true);
      return;
    }
    setStatus(decision === 'confirmed' ? 'Meeting confirmed and scheduled.' : 'Meeting request declined.');
    await refresh();
    await window.JSI_WORKSPACE_CALLS?.loadRooms();
  };

  const refresh = async () => {
    if (loading) return;
    const client = getClient();
    const profile = getProfile();
    if (!client || !profile) {
      adminPanel.classList.add('hidden');
      setStatus('Sign in to request a meeting with the Founder.');
      return;
    }

    loading = true;
    setStatus('Loading meeting requests…');
    const { data: ownRequests, error: ownError } = await client
      .from('workspace_meeting_requests')
      .select('id, requested_at, message, status, room_id, created_at')
      .eq('requester_id', profile.id)
      .order('requested_at', { ascending: true });

    const canReview =
      profile.role === 'Management' && context.isManagementVerified();
    adminPanel.classList.toggle('hidden', !canReview);

    if (ownError) {
      loading = false;
      setStatus(`Could not load your meeting requests: ${ownError.message}`, true);
      return;
    }
    renderRequests(myRequestsList, ownRequests || []);

    if (canReview) {
      const { data: managementRequests, error: managementError } = await client.rpc(
        'workspace_list_founder_meeting_requests'
      );
      if (managementError) {
        loading = false;
        setStatus(`Could not load meeting requests for review: ${managementError.message}`, true);
        return;
      }
      renderRequests(adminRequestsList, managementRequests || [], true);
    } else {
      adminRequestsList.replaceChildren();
    }

    loading = false;
    setStatus('Times are shown in your local timezone. Requests are not confirmed until approved.');
  };

  requestForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const client = getClient();
    const profile = getProfile();
    const requestedAt = new Date(requestedAtInput.value);
    if (!client || !profile) {
      setStatus('Sign in to request a meeting with the Founder.', true);
      return;
    }
    if (!Number.isFinite(requestedAt.getTime()) || requestedAt.getTime() <= Date.now()) {
      setStatus('Choose a date and time in the future.', true);
      requestedAtInput.focus();
      return;
    }

    submitButton.disabled = true;
    setStatus('Submitting your meeting request…');
    const { error } = await client.rpc('workspace_request_founder_meeting', {
      requested_meeting_at: requestedAt.toISOString(),
      requested_message: messageInput.value.trim()
    });
    submitButton.disabled = false;
    if (error) {
      setStatus(`Could not submit the meeting request: ${error.message}`, true);
      return;
    }

    requestForm.reset();
    setMinimumRequestTime();
    setStatus('Your request was sent. It will be scheduled after the Founder or Management confirms it.');
    await refresh();
  });

  refreshButton?.addEventListener('click', refresh);
  setMinimumRequestTime();
  window.JSI_WORKSPACE_SCHEDULING = { refresh };
});
