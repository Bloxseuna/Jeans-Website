document.addEventListener('DOMContentLoaded', () => {
  const cfg = window.JSI_CONFIG || {};
  const hasRealSupabase = Boolean(
    cfg.SUPABASE_URL &&
      !cfg.SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
      cfg.SUPABASE_PUBLISHABLE_KEY &&
      !cfg.SUPABASE_PUBLISHABLE_KEY.includes('YOUR_SUPABASE_PUBLISHABLE_KEY') &&
      window.supabase?.createClient
  );

  let sb = null;
  let supabaseInitError = null;
  if (hasRealSupabase) {
    try {
      sb = window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_PUBLISHABLE_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      );
    } catch (error) {
      supabaseInitError = error;
    }
  }

  // DOM Elements
  const banner = document.getElementById('ws-banner');
  const logoutBtn = document.getElementById('ws-logout-btn');
  const authStep = document.getElementById('auth-step');
  const phoneStep = document.getElementById('phone-step');
  const qrIssuedStep = document.getElementById('qr-issued-step');
  const qrGateStep = document.getElementById('qr-gate-step');
  const dashboardStep = document.getElementById('dashboard-step');

  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('signup-form');
  const phoneForm = document.getElementById('phone-form');

  const issuedRoleLabel = document.getElementById('issued-role-label');
  const issuedPhoneLabel = document.getElementById('issued-phone-label');
  const qrOutput = document.getElementById('passcode-output');
  const downloadQrBtn = document.getElementById('download-passcode-btn');
  const smsQrLink = document.getElementById('sms-passcode-link');
  const proceedScanBtn = document.getElementById('proceed-scan-btn');

  const startCameraBtn = document.getElementById('start-camera-btn');
  const stopCameraBtn = document.getElementById('stop-camera-btn');
  const qrFileInput = document.getElementById('passcode-image-input');
  const qrFileName = document.getElementById('passcode-image-name');
  const showMyQrBtn = document.getElementById('show-my-qr-btn');
  const regenerateQrBtn = document.getElementById('regenerate-qr-btn');
  const rotatePasscodePanel = document.getElementById('rotate-passcode-panel');
  const rotatePasscodeForm = document.getElementById('rotate-passcode-form');

  const dashRolePill = document.getElementById('dash-role-pill');
  const dashWelcome = document.getElementById('dash-welcome');
  const dashMeta = document.getElementById('dash-meta');
  const dashAvatar = document.getElementById('dash-avatar');
  const dashViewQrBtn = document.getElementById('dash-view-qr-btn');
  const openAdminGateBtn = document.getElementById('open-admin-gate-btn');
  const adminStudio = document.getElementById('admin-studio');
  const tutorTaskStudio = document.getElementById('tutor-task-studio');
  const lockAdminBtn = document.getElementById('lock-admin-btn');
  const adminPostForm = document.getElementById('admin-post-form');
  const adminAssignmentForm = document.getElementById('admin-assignment-form');
  const tutorAssignmentForm = document.getElementById('tutor-assignment-form');
  const adminTabButtons = document.querySelectorAll('[data-admin-tab]');
  const adminPostPanel = document.getElementById('admin-post-panel');
  const adminAssignmentPanel = document.getElementById('admin-assignment-panel');
  const workspaceFeed = document.getElementById('workspace-feed');
  const personalTaskForm = document.getElementById('personal-task-form');
  const personalTaskList = document.getElementById('personal-task-list');
  const sharedTaskList = document.getElementById('shared-task-list');
  const noteForm = document.getElementById('note-form');
  const workspaceNotesList = document.getElementById('workspace-notes-list');
  const noteAttachmentInput = document.getElementById('note-attachment');
  const noteAttachmentName = document.getElementById('note-attachment-name');
  const filterChips = document.querySelectorAll('.filter-chip');

  const adminQrModal = document.getElementById('admin-passcode-modal');
  const closeAdminQrBtn = document.getElementById('close-admin-qr-btn');
  const adminStartCamBtn = document.getElementById('admin-start-cam-btn');
  const adminQrFileInput = document.getElementById('admin-passcode-image-input');
  const adminQrFileName = document.getElementById('admin-passcode-image-name');
  const adminQrStatus = document.getElementById('admin-passcode-status');
  const loginQrStatus = document.getElementById('login-passcode-status');
  const welcomeModal = document.getElementById('welcome-modal');
  const welcomeModalName = document.getElementById('welcome-modal-name');
  const welcomeModalRole = document.getElementById('welcome-modal-role');
  const closeWelcomeModalBtn = document.getElementById('close-welcome-modal-btn');
  const welcomeContinueBtn = document.getElementById('welcome-continue-btn');

  let currentProfile = null;
  let qrVerifiedForSession = false;
  let adminQrUnlocked = false;
  let activeFilter = 'ALL';
  let loginScanner = null;
  let adminScanner = null;
  let ocrWorkerPromise = null;

  const showBanner = (msg, isError = false) => {
    if (!banner) return;
    banner.textContent = msg;
    banner.classList.toggle('error', isError);
    banner.classList.remove('hidden');
  };

  const hideBanner = () => {
    if (banner) banner.classList.add('hidden');
  };

  const setQrStatus = (element, state, message) => {
    if (!element) return;
    element.dataset.state = state;
    element.textContent = message;
  };

  const generateQrToken = () => {
    const digits = [];
    while (digits.length < 12) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes.forEach((byte) => {
        if (byte < 250 && digits.length < 12) digits.push(String(byte % 10));
      });
    }
    return digits.join('');
  };

  const formatPasscode = (passcode) => String(passcode).match(/.{1,4}/g)?.join(' ') || '';

  const getDisplayRole = (profile) => {
    if (profile.role === 'Management') {
      const email = String(profile.email).toLowerCase();
      if (email === 'bloxseuna@gmail.com') return 'Systems Chief';
      if (email === 'jean.dommisse@gmail.com') return 'Founder';
      return 'Management';
    }
    return profile.role === 'Member' ? 'Student' : profile.role;
  };

  const qrTokenStorageKey = (userId) => `jsi_workspace_qr_${userId}`;
  const qrVerifiedStorageKey = (userId) => `jsi_workspace_verified_${userId}`;
  const rememberPasscodeVerification = (userId) => {
    qrVerifiedForSession = true;
    sessionStorage.setItem(qrVerifiedStorageKey(userId), String(Date.now()));
  };
  const clearPasscodeVerification = (userId) => {
    if (userId) sessionStorage.removeItem(qrVerifiedStorageKey(userId));
    qrVerifiedForSession = false;
  };

  const syncFileInputName = (input, nameElement, emptyText) => {
    if (nameElement) nameElement.textContent = input?.files?.[0]?.name || emptyText;
  };

  window.JSI_WORKSPACE_CONTEXT = {
    getSupabaseClient: () => sb,
    getCurrentProfile: () => currentProfile,
    isManagementVerified: () => adminQrUnlocked
  };

  const hideAllSteps = () => {
    [authStep, phoneStep, qrIssuedStep, qrGateStep, dashboardStep].forEach((el) => {
      if (el) el.classList.add('hidden');
    });
  };

  const stopAnyScanners = async () => {
    if (loginScanner) {
      try {
        await loginScanner.stop();
      } catch (error) {
        console.warn('Unable to stop the workspace passcode scanner.', error);
      }
      try {
        loginScanner.clear();
      } catch (error) {
        console.warn('Unable to clear the workspace passcode scanner.', error);
      }
      loginScanner = null;
      if (stopCameraBtn) stopCameraBtn.classList.add('hidden');
    }
    if (adminScanner) {
      try {
        await adminScanner.stop();
      } catch (error) {
        console.warn('Unable to stop the management passcode scanner.', error);
      }
      try {
        adminScanner.clear();
      } catch (error) {
        console.warn('Unable to clear the management passcode scanner.', error);
      }
      adminScanner = null;
    }
  };

  const disableAuthForms = () => {
    [loginForm, signupForm, phoneForm].forEach((form) => {
      if (!form) return;
      form.querySelectorAll('input, button').forEach((control) => {
        control.disabled = true;
      });
    });
    [tabLogin, tabSignup].forEach((tab) => {
      if (tab) tab.disabled = true;
    });
  };

  if (!sb) {
    const message = supabaseInitError
      ? `Supabase configuration is invalid: ${supabaseInitError.message}`
      : 'Workspace setup is incomplete. Add your Supabase project URL and publishable key to config.js, then reload.';
    showBanner(message, true);
    disableAuthForms();
    return;
  }

  if (!window.isSecureContext || !window.crypto?.subtle) {
    showBanner('Secure passcode verification requires HTTPS (or localhost) and browser cryptography support.', true);
    disableAuthForms();
    return;
  }

  // Tab switching (Sign In vs Create Account)
  if (tabLogin && tabSignup) {
    tabLogin.addEventListener('click', () => {
      tabLogin.classList.add('active');
      tabSignup.classList.remove('active');
      loginForm.classList.remove('hidden');
      signupForm.classList.add('hidden');
      hideBanner();
    });

    tabSignup.addEventListener('click', () => {
      tabSignup.classList.add('active');
      tabLogin.classList.remove('active');
      signupForm.classList.remove('hidden');
      loginForm.classList.add('hidden');
      hideBanner();
    });
  }

  const requestedAuthMode = new URLSearchParams(window.location.search).get('mode');
  if (requestedAuthMode === 'signup') tabSignup?.click();
  if (requestedAuthMode === 'login') tabLogin?.click();

  // Render the numeric passcode for currentProfile
  const renderUserQrPass = (profile) => {
    if (!qrOutput || !profile?.qr_token) return;
    qrOutput.innerHTML = '';
    const passcode = document.createElement('span');
    passcode.className = 'numeric-passcode';
    passcode.textContent = formatPasscode(profile.qr_token);
    qrOutput.appendChild(passcode);

    if (issuedRoleLabel) issuedRoleLabel.textContent = getDisplayRole(profile);
    if (issuedPhoneLabel) issuedPhoneLabel.textContent = profile.phone || '';

    if (smsQrLink && profile.phone) {
      const cleanPhone = profile.phone.replace(/[^+\d]/g, '');
      const text = encodeURIComponent(
        `Jean Strategic Insights Workspace passcode (${getDisplayRole(profile)}): ${formatPasscode(profile.qr_token)}`
      );
      smsQrLink.href = `sms:${cleanPhone}?body=${text}`;
    }
  };

  if (smsQrLink) {
    smsQrLink.addEventListener('click', (event) => {
      if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        event.preventDefault();
        showBanner('SMS drafts require a phone with a messaging app. Download the passcode image to transfer your pass; this website cannot send SMS directly.', true);
      }
    });
  }

  if (downloadQrBtn) {
    downloadQrBtn.addEventListener('click', () => {
      if (!currentProfile?.qr_token) return;
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 360;
      const context = canvas.getContext('2d');
      if (!context) {
        showBanner('Could not create a passcode image in this browser.', true);
        return;
      }
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#0f172a';
      context.textAlign = 'center';
      context.font = '600 34px Arial, sans-serif';
      context.fillText('JEAN STRATEGIC INSIGHTS WORKSPACE PASSCODE', canvas.width / 2, 88);
      context.font = '700 82px Arial, sans-serif';
      context.fillText(formatPasscode(currentProfile.qr_token), canvas.width / 2, 218);
      context.font = '500 24px Arial, sans-serif';
      context.fillText('Center this number line in the camera frame', canvas.width / 2, 300);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `JSI-Workspace-Passcode-${currentProfile.full_name}.png`;
      a.click();
    });
  }

  const routeAfterAuth = async (profile) => {
    currentProfile = profile;
    window.JSI_WORKSPACE_CONTEXT.profileChanged?.(profile);
    logoutBtn.classList.remove('hidden');
    hideAllSteps();

    if (!profile.phone) {
      phoneStep.classList.remove('hidden');
      return;
    }

    const savedQrToken = localStorage.getItem(qrTokenStorageKey(profile.id));
    const savedVerificationTime = Number(
      sessionStorage.getItem(qrVerifiedStorageKey(profile.id))
    );
    if (
      Number.isFinite(savedVerificationTime) &&
      savedVerificationTime > 0 &&
      Date.now() - savedVerificationTime < 12 * 60 * 60 * 1000
    ) {
      qrVerifiedForSession = true;
      if (savedQrToken) currentProfile.qr_token = savedQrToken;
      openDashboard();
      return;
    }
    clearPasscodeVerification(profile.id);

    if (savedQrToken) {
      const savedPasscodeValid = await verifyStoredPasscode(savedQrToken);
      if (savedPasscodeValid === true && /^\d{12}$/.test(savedQrToken)) {
        currentProfile.qr_token = savedQrToken;
        renderUserQrPass(currentProfile);
        rememberPasscodeVerification(profile.id);
        openDashboard();
        return;
      } else if (savedPasscodeValid === true) {
        const replacementCode = generateQrToken();
        const { error } = await sb.rpc('rotate_workspace_passcode_secure', {
          requested_current_passcode: savedQrToken,
          requested_new_passcode: replacementCode
        });
        if (error) {
          showBanner(`Could not replace the legacy passcode: ${error.message}`, true);
          return;
        }
        currentProfile.qr_token = replacementCode;
        localStorage.setItem(qrTokenStorageKey(profile.id), replacementCode);
        renderUserQrPass(currentProfile);
        qrIssuedStep.classList.remove('hidden');
        showBanner('Your old QR pass has been replaced by a 12-digit passcode. Keep it private.');
        return;
      } else if (savedPasscodeValid === false) {
        localStorage.removeItem(qrTokenStorageKey(profile.id));
      }
    }

    if (qrVerifiedForSession) {
      openDashboard();
    } else {
      qrGateStep.classList.remove('hidden');
    }
  };

  const loadProfile = async (userId) => {
    const { data, error } = await sb
      .from('profiles')
      .select('id, email, full_name, phone, created_at')
      .eq('id', userId)
      .single();

    if (error) {
      showBanner(`Could not load your workspace profile: ${error.message}`, true);
      return null;
    }

    const { data: role, error: roleError } = await sb.rpc('current_workspace_role');
    if (roleError) {
      showBanner(`Could not load your workspace role: ${roleError.message}`, true);
      return null;
    }

    return { ...data, role: role || 'Member' };
  };

  // Sign Up Handler
  if (signupForm) {
    signupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner();
      const fullName = document.getElementById('signup-name').value.trim();
      const email = document.getElementById('signup-email').value.trim().toLowerCase();
      const password = document.getElementById('signup-password').value;

      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } }
      });

      if (error) {
        showBanner(error.message, true);
        return;
      }

      if (!data.session || !data.user) {
        showBanner('Account created. Confirm your email, then sign in to continue.', true);
        return;
      }

      const profile = await loadProfile(data.user.id);
      if (!profile) return;
      qrVerifiedForSession = false;
      await routeAfterAuth(profile);
    });
  }

  // Sign In Handler
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner();
      const email = document.getElementById('login-email').value.trim().toLowerCase();
      const password = document.getElementById('login-password').value;

      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        showBanner(error.message, true);
        return;
      }

      const profile = await loadProfile(data.user.id);
      if (!profile) return;
      qrVerifiedForSession = false;
      await routeAfterAuth(profile);
    });
  }

  // One-time phone number submission -> issues a numeric passcode
  if (phoneForm) {
    phoneForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideBanner();
      if (!currentProfile) return;

      const phone = document.getElementById('user-phone').value.trim();
      const qrToken = generateQrToken();
      const { error } = await sb.rpc('register_workspace_phone_secure', {
        requested_phone: phone,
        requested_passcode: qrToken
      });
      if (error) {
        showBanner(error.message, true);
        return;
      }

      const profile = await loadProfile(currentProfile.id);
      if (!profile) return;
      localStorage.setItem(qrTokenStorageKey(profile.id), qrToken);
      profile.qr_token = qrToken;
      currentProfile = profile;
      renderUserQrPass(currentProfile);
      hideAllSteps();
      qrIssuedStep.classList.remove('hidden');
      showBanner('Your 12-digit Workspace passcode has been generated and bound to your phone number.');
    });
  }

  if (proceedScanBtn) {
    proceedScanBtn.addEventListener('click', () => {
      hideAllSteps();
      qrGateStep.classList.remove('hidden');
    });
  }

  if (showMyQrBtn) {
    showMyQrBtn.addEventListener('click', async () => {
      await stopAnyScanners();
      if (!currentProfile?.qr_token) {
        showBanner('This device does not have your numeric passcode. Replace the lost passcode to continue.', true);
        return;
      }
      renderUserQrPass(currentProfile);
      hideAllSteps();
      qrIssuedStep.classList.remove('hidden');
    });
  }

  const verifyStoredPasscode = async (passcode, purpose = 'access') => {
    if (!currentProfile || !passcode) return false;
    const { data, error } = await sb.rpc('verify_workspace_passcode', {
      requested_passcode: passcode,
      requested_purpose: purpose
    });
    if (error) {
      showBanner(`Passcode verification failed: ${error.message}`, true);
      return null;
    }
    return data === true;
  };

  const verifyPasscode = async (decodedText, isAdminCheck = false) => {
    const token = String(decodedText).replace(/\D/g, '');
    if (!/^\d{12}$/.test(token)) return false;
    if (isAdminCheck && currentProfile?.role !== 'Management') return false;
    return verifyStoredPasscode(token, isAdminCheck ? 'management' : 'access');
  };

  const getPasscodeOcrWorker = async (onStatus) => {
    if (!window.Tesseract) throw new Error('The OCR number reader did not load.');
    if (!ocrWorkerPromise) {
      onStatus('starting', 'Loading the number reader; first use may take a little while…');
      ocrWorkerPromise = (async () => {
        const worker = await window.Tesseract.createWorker('eng', 1);
        try {
          await worker.setParameters({
            tessedit_char_whitelist: '0123456789',
            tessedit_pageseg_mode: '7',
          });
          return worker;
        } catch (error) {
          await worker.terminate();
          throw error;
        }
      })().catch((error) => {
        ocrWorkerPromise = null;
        throw error;
      });
    }
    return ocrWorkerPromise;
  };

  const startCameraPasscodeScanner = async (containerId, onDecoded, onStatus) => {
    const container = document.getElementById(containerId);
    if (!container) throw new Error('Passcode camera preview is unavailable.');
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access requires a supported browser on HTTPS.');
    }

    onStatus('starting', 'Requesting camera permission…');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.className = 'passcode-camera-preview';
    video.srcObject = stream;

    try {
      const guide = document.createElement('div');
      guide.className = 'passcode-scan-guide';
      guide.textContent = 'Center the number line inside the frame';
      guide.setAttribute('aria-hidden', 'true');
      const frameGuide = document.createElement('div');
      frameGuide.className = 'passcode-scan-frame';
      frameGuide.setAttribute('aria-hidden', 'true');
      container.classList.add('is-scanning');
      container.replaceChildren(video, frameGuide, guide);
      await video.play();
      const worker = await getPasscodeOcrWorker(onStatus);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Could not initialize the camera image reader.');
      onStatus('searching', 'Camera and number reader ready. Center the 12 digits in the frame.');

      let stopped = false;
      let scanPending = false;
      let lastPasscode = null;
      const scanFrame = async () => {
        if (stopped || scanPending || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
        scanPending = true;
        try {
          const cropWidth = Math.round(video.videoWidth * 0.84);
          const cropHeight = Math.round(video.videoHeight * 0.34);
          const cropLeft = Math.round((video.videoWidth - cropWidth) / 2);
          const cropTop = Math.round((video.videoHeight - cropHeight) / 2);
          canvas.width = cropWidth * 2;
          canvas.height = cropHeight * 2;
          context.drawImage(
            video,
            cropLeft,
            cropTop,
            cropWidth,
            cropHeight,
            0,
            0,
            canvas.width,
            canvas.height
          );
          const { data } = await worker.recognize(canvas);
          if (stopped) return;
          const digits = String(data.text || '').replace(/\D/g, '');
          if (digits.length !== 12) {
            lastPasscode = null;
            onStatus(
              'searching',
              digits.length
                ? `Camera sees ${digits.length} digits. Hold the full 12-digit passcode steady in the frame.`
                : 'Camera ready. No passcode seen yet; center the number line in the frame.'
            );
            return;
          }
          if (digits === lastPasscode) return;
          lastPasscode = digits;
          onStatus('detected', '12 digits read. Checking whether this passcode matches the account…');
          await onDecoded(digits);
        } finally {
          scanPending = false;
        }
      };

      const intervalId = window.setInterval(() => {
        scanFrame().catch((error) => {
          onStatus('error', `Number reading failed: ${error.message}`);
        });
      }, 1000);
      scanFrame().catch((error) => {
        onStatus('error', `Number reading failed: ${error.message}`);
      });

      return {
        async stop() {
          if (stopped) return;
          stopped = true;
          window.clearInterval(intervalId);
          stream.getTracks().forEach((track) => track.stop());
          video.srcObject = null;
        },
        clear() {
          container.replaceChildren();
          container.classList.remove('is-scanning');
        },
      };
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      container.replaceChildren();
      container.classList.remove('is-scanning');
      throw error;
    }
  };

  const scanPasscodeImage = async (file, onStatus) => {
    const worker = await getPasscodeOcrWorker(onStatus);
    const bitmap = await createImageBitmap(file);
    try {
      const { data } = await worker.recognize(bitmap);
      const digits = String(data.text || '').replace(/\D/g, '');
      if (digits.length !== 12) {
        throw new Error(`The image reader found ${digits.length} digits; it needs all 12.`);
      }
      return digits;
    } finally {
      bitmap.close();
    }
  };

  // Login numeric passcode camera and image scanning
  if (startCameraBtn) {
    startCameraBtn.addEventListener('click', async () => {
      hideBanner();
      await stopAnyScanners();
      setQrStatus(loginQrStatus, 'starting', 'Starting the camera…');
      try {
        loginScanner = await startCameraPasscodeScanner(
          'passcode-reader',
          async (passcode) => {
            if (await verifyPasscode(passcode, false)) {
              setQrStatus(loginQrStatus, 'verified', 'Passcode matched. Opening your workspace…');
              await stopAnyScanners();
              rememberPasscodeVerification(currentProfile.id);
              showBanner(`Passcode verified. Welcome, ${currentProfile.full_name}.`);
              openDashboard();
              showWelcomeModal();
            } else {
              setQrStatus(loginQrStatus, 'mismatch', '12 digits read, but this passcode does not match the signed-in account.');
              showBanner('Passcode does not match this account.', true);
            }
          },
          (state, message) => setQrStatus(loginQrStatus, state, message)
        );
        stopCameraBtn.classList.remove('hidden');
      } catch (error) {
        setQrStatus(loginQrStatus, 'error', `Camera unavailable: ${error.message}`);
        showBanner(`Camera or number reader unavailable. You can read an image instead. ${error.message}`, true);
      }
    });
  }

  if (stopCameraBtn) {
    stopCameraBtn.addEventListener('click', async () => {
      await stopAnyScanners();
      setQrStatus(loginQrStatus, 'idle', 'Camera stopped. Select “Scan With Camera” to try again.');
    });
  }

  if (qrFileInput) {
    qrFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      syncFileInputName(qrFileInput, qrFileName, 'No image selected');
      hideBanner();
      await stopAnyScanners();
      setQrStatus(loginQrStatus, 'starting', 'Reading the selected passcode image…');
      try {
        const passcode = await scanPasscodeImage(file, (state, message) => setQrStatus(loginQrStatus, state, message));
        if (await verifyPasscode(passcode, false)) {
          setQrStatus(loginQrStatus, 'verified', 'Passcode matched. Opening your workspace…');
          rememberPasscodeVerification(currentProfile.id);
          showBanner(`Passcode verified. Welcome, ${currentProfile.full_name}.`);
          openDashboard();
          showWelcomeModal();
        } else {
          setQrStatus(loginQrStatus, 'mismatch', '12 digits read, but this passcode does not match the signed-in account.');
          showBanner('Passcode does not match this account.', true);
        }
      } catch (error) {
        setQrStatus(loginQrStatus, 'error', `Could not read passcode image: ${error.message}`);
        showBanner(`Could not read the passcode from that image. ${error.message}`, true);
      } finally {
        qrFileInput.value = '';
        syncFileInputName(qrFileInput, qrFileName, 'No image selected');
      }
    });
  }

  noteAttachmentInput?.addEventListener('change', () => {
    syncFileInputName(noteAttachmentInput, noteAttachmentName, 'No file selected');
  });

  // Workspace Dashboard & Feed
  const loadWorkspacePosts = async () => {
    const { data, error } = await sb
      .from('workspace_posts')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      showBanner(`Could not load the workspace feed: ${error.message}`, true);
      return;
    }
    renderFeed(data || []);
  };

  const renderFeed = (posts) => {
    if (!workspaceFeed) return;
    const filtered =
      activeFilter === 'ALL' ? posts : posts.filter((p) => p.category === activeFilter);

    if (filtered.length === 0) {
      workspaceFeed.innerHTML = `<article class="tutoring-card"><h3>No items yet</h3><p>Nothing has been posted under this category yet.</p></article>`;
      return;
    }

    workspaceFeed.innerHTML = filtered
      .map((post) => {
        const canDelete = currentProfile?.role === 'Management' && adminQrUnlocked;
        return `
          <article class="tutoring-card">
            <div class="post-meta-row">
              <span class="pill">${post.category}</span>
            </div>
            <h3>${escapeHtml(post.title)}</h3>
            <p>${escapeHtml(post.body)}</p>
            <div class="post-author">
              <span>Posted by ${escapeHtml(post.author_name)} (${escapeHtml(post.author_role)})</span>
              ${
                canDelete
                  ? `<button class="delete-post-btn" data-id="${post.id}" type="button">Delete</button>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');

    workspaceFeed.querySelectorAll('.delete-post-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const { error } = await sb.from('workspace_posts').delete().eq('id', id);
        if (error) {
          showBanner(`Could not delete the post: ${error.message}`, true);
          return;
        }
        await loadWorkspacePosts();
      });
    });
  };

  const escapeHtml = (str) =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const formatDueDate = (date) => {
    if (!date) return 'No due date';
    const parsedDate = new Date(`${date}T00:00:00`);
    return `Due ${parsedDate.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    })}`;
  };

  const renderTaskList = (
    list,
    tasks,
    progressByTaskId,
    isAssignment,
    completedByTaskId = new Map()
  ) => {
    if (!list) return;
    if (!tasks.length) {
      list.innerHTML = `<article class="workspace-empty-state">No ${isAssignment ? 'shared assignments' : 'personal tasks'} yet.</article>`;
      return;
    }

    list.innerHTML = tasks
      .map((task) => {
        const isComplete = isAssignment
          ? Boolean(progressByTaskId.get(task.id))
          : Boolean(task.is_complete);
        const canDelete =
          !isAssignment ||
          (task.created_by === currentProfile?.id &&
            ['Tutor', 'Management'].includes(currentProfile?.role) &&
            (currentProfile.role !== 'Management' || adminQrUnlocked));
        const details = task.details
          ? `<p class="workspace-item-description">${escapeHtml(task.details)}</p>`
          : '';
        const canViewCompletions =
          isAssignment &&
          task.created_by === currentProfile?.id &&
          ['Tutor', 'Management'].includes(currentProfile?.role) &&
          (currentProfile.role !== 'Management' || adminQrUnlocked);
        const completedNames = completedByTaskId.get(task.id) || [];
        const completionRoster = canViewCompletions
          ? `<p class="task-completion-roster"><strong>Completed by (${completedNames.length})</strong><span>${completedNames.length ? completedNames.map(escapeHtml).join(', ') : 'No students yet'}</span></p>`
          : '';
        return `
          <article class="workspace-item-card${isComplete ? ' is-complete' : ''}">
            <div class="workspace-item-copy">
              <span class="task-state">${isComplete ? 'Completed' : 'In progress'}</span>
              <h4>${escapeHtml(task.title)}</h4>
              ${details}
              ${completionRoster}
              <span class="workspace-item-date">${escapeHtml(formatDueDate(task.due_at))}</span>
            </div>
            <div class="workspace-item-actions">
              <button
                class="secondary-btn task-toggle-btn"
                type="button"
                data-task-toggle="${task.id}"
                data-task-type="${isAssignment ? 'assignment' : 'personal'}"
                data-complete="${isComplete}"
                aria-pressed="${isComplete}"
              >${isComplete ? 'Reopen' : 'Mark complete'}</button>
              ${canDelete ? `<button class="delete-post-btn task-delete-btn" type="button" data-task-delete="${task.id}">Delete</button>` : ''}
            </div>
          </article>
        `;
      })
      .join('');

    list.querySelectorAll('[data-task-toggle]').forEach((button) => {
      button.addEventListener('click', async () => {
        const taskId = button.getAttribute('data-task-toggle');
        const taskType = button.getAttribute('data-task-type');
        const nextComplete = button.getAttribute('data-complete') !== 'true';
        let error;

        if (taskType === 'personal') {
          ({ error } = await sb
            .from('workspace_tasks')
            .update({ is_complete: nextComplete })
            .eq('id', taskId));
        } else {
          ({ error } = await sb.from('workspace_task_progress').upsert(
            {
              task_id: taskId,
              user_id: currentProfile.id,
              is_complete: nextComplete,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'task_id,user_id' }
          ));
        }

        if (error) {
          showBanner(`Could not update task progress: ${error.message}`, true);
          return;
        }
        await loadWorkspaceTasks();
      });
    });

    list.querySelectorAll('[data-task-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const { error } = await sb
          .from('workspace_tasks')
          .delete()
          .eq('id', button.getAttribute('data-task-delete'));
        if (error) {
          showBanner(`Could not delete the task: ${error.message}`, true);
          return;
        }
        await loadWorkspaceTasks();
      });
    });
  };

  const loadWorkspaceTasks = async () => {
    if (!currentProfile) return;
    const [personalResult, assignmentsResult, progressResult] = await Promise.all([
      sb
        .from('workspace_tasks')
        .select('*')
        .eq('task_type', 'personal')
        .order('created_at', { ascending: false }),
      sb
        .from('workspace_tasks')
        .select('*')
        .eq('task_type', 'assignment')
        .order('created_at', { ascending: false }),
      sb
        .from('workspace_task_progress')
        .select('task_id, is_complete')
        .eq('user_id', currentProfile.id)
    ]);
    const failedResult = [personalResult, assignmentsResult, progressResult].find(
      (result) => result.error
    );
    if (failedResult) {
      showBanner(`Could not load workspace tasks: ${failedResult.error.message}`, true);
      return;
    }
    const progressByTaskId = new Map(
      (progressResult.data || []).map((progress) => [progress.task_id, progress.is_complete])
    );
    const shouldLoadCompletions =
      currentProfile.role === 'Tutor' ||
      (currentProfile.role === 'Management' && adminQrUnlocked);
    const ownedAssignmentIds = shouldLoadCompletions
      ? (assignmentsResult.data || [])
          .filter((task) => task.created_by === currentProfile.id)
          .map((task) => task.id)
      : [];
    let completedByTaskId = new Map();
    if (ownedAssignmentIds.length) {
      const { data: completions, error: completionError } = await sb.rpc(
        'workspace_assignment_completions',
        { requested_task_ids: ownedAssignmentIds }
      );
      if (completionError) {
        showBanner(`Could not load assignment completion names: ${completionError.message}`, true);
      } else {
        completedByTaskId = (completions || []).reduce((groups, completion) => {
          const names = groups.get(completion.task_id) || [];
          names.push(completion.student_name);
          groups.set(completion.task_id, names);
          return groups;
        }, new Map());
      }
    }
    renderTaskList(personalTaskList, personalResult.data || [], progressByTaskId, false);
    renderTaskList(
      sharedTaskList,
      assignmentsResult.data || [],
      progressByTaskId,
      true,
      completedByTaskId
    );
  };

  const renderWorkspaceNotes = async (notes) => {
    if (!workspaceNotesList) return;
    if (!notes.length) {
      workspaceNotesList.innerHTML = '<article class="workspace-empty-state">Your private notes will appear here.</article>';
      return;
    }

    workspaceNotesList.innerHTML = notes
      .map(
        (note) => `
          <article class="workspace-item-card note-item-card">
            <div class="workspace-item-copy">
              <h4>${escapeHtml(note.title)}</h4>
              <p class="workspace-item-description note-content">${escapeHtml(note.content || '')}</p>
              <span class="workspace-item-date">${escapeHtml(new Date(note.created_at).toLocaleDateString())}</span>
              ${
                note.attachment_path
                  ? `<a class="note-file-link hidden" data-note-file-id="${note.id}" target="_blank" rel="noopener noreferrer">Open ${escapeHtml(note.attachment_name || 'attachment')}</a>`
                  : ''
              }
            </div>
            <div class="workspace-item-actions">
              <button class="delete-post-btn" type="button" data-note-delete="${note.id}">Delete note</button>
            </div>
          </article>
        `
      )
      .join('');

    const noteById = new Map(notes.map((note) => [note.id, note]));
    for (const link of workspaceNotesList.querySelectorAll('[data-note-file-id]')) {
      const note = noteById.get(link.getAttribute('data-note-file-id'));
      if (!note) continue;
      const { data, error } = await sb.storage
        .from('workspace-notes')
        .createSignedUrl(note.attachment_path, 300);
      if (error) {
        link.textContent = 'Attachment unavailable';
        link.classList.remove('hidden');
        showBanner(`Could not open note attachment: ${error.message}`, true);
        continue;
      }
      link.href = data.signedUrl;
      link.classList.remove('hidden');
    }

    workspaceNotesList.querySelectorAll('[data-note-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const note = noteById.get(button.getAttribute('data-note-delete'));
        if (!note) return;
        const { error } = await sb.from('workspace_notes').delete().eq('id', note.id);
        if (error) {
          showBanner(`Could not delete the note: ${error.message}`, true);
          return;
        }
        if (note.attachment_path) {
          const { error: storageError } = await sb.storage
            .from('workspace-notes')
            .remove([note.attachment_path]);
          if (storageError) {
            showBanner(
              `The note was deleted, but its uploaded file could not be removed: ${storageError.message}`,
              true
            );
            await loadWorkspaceNotes();
            return;
          }
        }
        showBanner('Private note deleted.');
        await loadWorkspaceNotes();
      });
    });
  };

  const loadWorkspaceNotes = async () => {
    if (!currentProfile) return;
    const { data, error } = await sb
      .from('workspace_notes')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      showBanner(`Could not load private notes: ${error.message}`, true);
      return;
    }
    await renderWorkspaceNotes(data || []);
  };

  const showWelcomeModal = () => {
    if (!welcomeModal || !currentProfile) return;
    if (welcomeModalName) welcomeModalName.textContent = `Welcome, ${currentProfile.full_name}!`;
    if (welcomeModalRole) welcomeModalRole.textContent = `Your role: ${getDisplayRole(currentProfile)}`;
    welcomeModal.classList.remove('hidden');
    welcomeContinueBtn?.focus();
  };

  const closeWelcomeModal = () => {
    if (welcomeModal) welcomeModal.classList.add('hidden');
  };

  [closeWelcomeModalBtn, welcomeContinueBtn].forEach((button) => {
    if (button) button.addEventListener('click', closeWelcomeModal);
  });

  const openDashboard = () => {
    hideAllSteps();
    dashboardStep.classList.remove('hidden');
    if (dashRolePill) dashRolePill.textContent = getDisplayRole(currentProfile);
    if (dashWelcome) dashWelcome.textContent = `Welcome, ${currentProfile.full_name}`;
    if (dashMeta) dashMeta.textContent = `${currentProfile.email} • Phone: ${currentProfile.phone}`;
    if (dashAvatar) {
      dashAvatar.textContent = currentProfile.full_name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('');
    }

    if (currentProfile.role === 'Management') {
      openAdminGateBtn.classList.remove('hidden');
    } else {
      openAdminGateBtn.classList.add('hidden');
    }
    if (tutorTaskStudio) {
      tutorTaskStudio.classList.toggle('hidden', currentProfile.role !== 'Tutor');
    }
    loadWorkspacePosts();
    loadWorkspaceTasks();
    window.JSI_WORKSPACE_CALLS?.refreshRoomPermissions();
    loadWorkspaceNotes();
    window.JSI_WORKSPACE_CALLS?.loadRooms();
    window.JSI_WORKSPACE_SCHEDULING?.refresh();
  };

  if (dashViewQrBtn) {
    dashViewQrBtn.addEventListener('click', () => {
      if (!currentProfile?.qr_token) {
        showBanner('This device does not have your passcode. Rotate it with your current code, or contact a workspace administrator for a verified reset.', true);
        hideAllSteps();
        qrGateStep.classList.remove('hidden');
        return;
      }
      renderUserQrPass(currentProfile);
      hideAllSteps();
      qrIssuedStep.classList.remove('hidden');
    });
  }

  if (regenerateQrBtn) {
    regenerateQrBtn.addEventListener('click', () => {
      if (!currentProfile?.phone) {
        showBanner('Register your phone number before rotating a passcode.', true);
        return;
      }
      rotatePasscodePanel?.classList.remove('hidden');
      document.getElementById('rotate-current-passcode')?.focus();
    });
  }

  if (rotatePasscodeForm) {
    rotatePasscodeForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!currentProfile?.phone) {
        showBanner('Register your phone number before rotating a passcode.', true);
        return;
      }
      const currentInput = document.getElementById('rotate-current-passcode').value.trim();
      const currentPasscode = /^\d[\d\s]*$/.test(currentInput)
        ? currentInput.replace(/\s/g, '')
        : currentInput;
      const newPasscode = generateQrToken();
      const { error } = await sb.rpc('rotate_workspace_passcode_secure', {
        requested_current_passcode: currentPasscode,
        requested_new_passcode: newPasscode
      });
      if (error) {
        showBanner(`Could not rotate your passcode: ${error.message}`, true);
        return;
      }

      currentProfile.qr_token = newPasscode;
      localStorage.setItem(qrTokenStorageKey(currentProfile.id), newPasscode);
      clearPasscodeVerification(currentProfile.id);
      rotatePasscodeForm.reset();
      rotatePasscodePanel?.classList.add('hidden');
      renderUserQrPass(currentProfile);
      hideAllSteps();
      qrIssuedStep.classList.remove('hidden');
      showBanner('Your passcode was rotated. The previous passcode no longer works.');
    });
  }

  filterChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      filterChips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      activeFilter = chip.getAttribute('data-filter');
      loadWorkspacePosts();
    });
  });

  // Management Admin Portal passcode gate
  if (openAdminGateBtn) {
    openAdminGateBtn.addEventListener('click', () => {
      setQrStatus(adminQrStatus, 'idle', 'Camera is off. Start the camera or upload a passcode image.');
      if (adminQrModal) adminQrModal.classList.remove('hidden');
    });
  }

  if (closeAdminQrBtn) {
    closeAdminQrBtn.addEventListener('click', async () => {
      await stopAnyScanners();
      adminQrModal.classList.add('hidden');
    });
  }

  const unlockAdminPortal = async () => {
    await stopAnyScanners();
    adminQrModal.classList.add('hidden');
    adminQrUnlocked = true;
    adminStudio.classList.remove('hidden');
    showBanner('Management passcode verified. Admin Portal unlocked.');
    loadWorkspacePosts();
    loadWorkspaceTasks();
    window.JSI_WORKSPACE_CALLS?.refreshRoomPermissions();
    window.JSI_WORKSPACE_CALLS?.loadRooms();
    window.JSI_WORKSPACE_SCHEDULING?.refresh();
  };

  if (adminStartCamBtn) {
    adminStartCamBtn.addEventListener('click', async () => {
      await stopAnyScanners();
      setQrStatus(adminQrStatus, 'starting', 'Starting the camera…');
      try {
        adminScanner = await startCameraPasscodeScanner(
          'admin-passcode-reader',
          async (passcode) => {
            if (await verifyPasscode(passcode, true)) {
              setQrStatus(adminQrStatus, 'verified', 'Management passcode matched. Opening the Admin Portal…');
              await unlockAdminPortal();
            } else {
              setQrStatus(adminQrStatus, 'mismatch', '12 digits read, but this passcode does not match this signed-in Management account.');
            }
          },
          (state, message) => setQrStatus(adminQrStatus, state, message)
        );
      } catch (error) {
        setQrStatus(adminQrStatus, 'error', `Camera unavailable: ${error.message}`);
        showBanner(`Camera or number reader unavailable. Upload a passcode image instead. ${error.message}`, true);
      }
    });
  }

  if (adminQrFileInput) {
    adminQrFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      syncFileInputName(adminQrFileInput, adminQrFileName, 'No image selected');
      await stopAnyScanners();
      setQrStatus(adminQrStatus, 'starting', 'Reading the selected passcode image…');
      try {
        const passcode = await scanPasscodeImage(file, (state, message) => setQrStatus(adminQrStatus, state, message));
        if (await verifyPasscode(passcode, true)) {
          setQrStatus(adminQrStatus, 'verified', 'Management passcode matched. Opening the Admin Portal…');
          await unlockAdminPortal();
        } else {
          setQrStatus(adminQrStatus, 'mismatch', '12 digits read, but this passcode does not match this signed-in Management account.');
        }
      } catch (error) {
        setQrStatus(adminQrStatus, 'error', `Could not read passcode image: ${error.message}`);
        showBanner(`Could not verify the passcode from that image. ${error.message}`, true);
      } finally {
        adminQrFileInput.value = '';
        syncFileInputName(adminQrFileInput, adminQrFileName, 'No image selected');
      }
    });
  }

  if (lockAdminBtn) {
    lockAdminBtn.addEventListener('click', async () => {
      const { error } = await sb.rpc('revoke_workspace_admin_verification');
      adminQrUnlocked = false;
      adminStudio.classList.add('hidden');
      loadWorkspacePosts();
      loadWorkspaceTasks();
      window.JSI_WORKSPACE_CALLS?.refreshRoomPermissions();
      window.JSI_WORKSPACE_CALLS?.loadRooms();
      window.JSI_WORKSPACE_SCHEDULING?.refresh();
      if (error) {
        showBanner(
          `Admin Studio is locked in this browser, but server-side verification could not be revoked and will expire within five minutes: ${error.message}`,
          true
        );
      } else {
        showBanner('Admin Studio locked and server-side verification revoked.');
      }
    });
  }

  adminTabButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const selectedTab = button.getAttribute('data-admin-tab');
      adminTabButtons.forEach((tab) => {
        const isSelected = tab === button;
        tab.classList.toggle('active', isSelected);
        tab.setAttribute('aria-selected', String(isSelected));
      });
      adminPostPanel?.classList.toggle('hidden', selectedTab !== 'posts');
      adminAssignmentPanel?.classList.toggle('hidden', selectedTab !== 'assignments');
    });
  });

  // Publish Announcement / Task / Info / Note
  if (adminPostForm) {
    adminPostForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!adminQrUnlocked || currentProfile?.role !== 'Management') {
        showBanner('Passcode verification required to publish.', true);
        return;
      }

      const category = document.getElementById('post-category').value;
      const title = document.getElementById('post-title').value.trim();
      const body = document.getElementById('post-body').value.trim();

      const newPost = {
        category,
        title,
        body,
        author_name: currentProfile.full_name,
        author_role: currentProfile.role
      };

      const { error } = await sb.from('workspace_posts').insert(newPost);
      if (error) {
        showBanner(error.message, true);
        return;
      }

      adminPostForm.reset();
      showBanner(`${category} published to the Workspace Portal.`);
      await loadWorkspacePosts();
    });
  }

  if (personalTaskForm) {
    personalTaskForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!currentProfile) return;
      const title = document.getElementById('personal-task-title').value.trim();
      const details = document.getElementById('personal-task-details').value.trim();
      const dueAt = document.getElementById('personal-task-due').value || null;
      const { error } = await sb.from('workspace_tasks').insert({
        task_type: 'personal',
        title,
        details,
        due_at: dueAt,
        created_by: currentProfile.id
      });
      if (error) {
        showBanner(`Could not save your task: ${error.message}`, true);
        return;
      }
      personalTaskForm.reset();
      showBanner('Personal task added.');
      await loadWorkspaceTasks();
    });
  }

  const connectAssignmentForm = (form, canAssign) => {
    if (!form) return;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!currentProfile || !canAssign()) {
        showBanner('Tutor or verified Management access is required to assign tasks.', true);
        return;
      }
      const title = form.querySelector('[name="title"]').value.trim();
      const details = form.querySelector('[name="details"]').value.trim();
      const dueAt = form.querySelector('[name="due_at"]').value || null;
      const { error } = await sb.from('workspace_tasks').insert({
        task_type: 'assignment',
        title,
        details,
        due_at: dueAt,
        created_by: currentProfile.id
      });
      if (error) {
        showBanner(`Could not assign the task: ${error.message}`, true);
        return;
      }
      form.reset();
      showBanner('Shared task assigned to students.');
      await loadWorkspaceTasks();
    });
  };

  connectAssignmentForm(
    tutorAssignmentForm,
    () => currentProfile?.role === 'Tutor'
  );
  connectAssignmentForm(
    adminAssignmentForm,
    () => currentProfile?.role === 'Management' && adminQrUnlocked
  );

  if (noteForm) {
    noteForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!currentProfile) return;
      const title = document.getElementById('note-title').value.trim();
      const content = document.getElementById('note-content').value;
      const file = noteAttachmentInput?.files?.[0] || null;
      if (!content.trim() && !file) {
        showBanner('Add note content or attach a file before saving.', true);
        return;
      }
      if (file && file.size > 10 * 1024 * 1024) {
        showBanner('Attachments must be 10 MB or smaller.', true);
        return;
      }

      const mimeByExtension = {
        pdf: 'application/pdf',
        doc: 'application/msword',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        txt: 'text/plain'
      };
      const extension = file?.name.split('.').pop()?.toLowerCase();
      const expectedMime = extension ? mimeByExtension[extension] : null;
      if (file && (!expectedMime || (file.type && file.type !== expectedMime))) {
        showBanner('Attach a PDF, Word document, PNG, JPG, or plain-text file.', true);
        return;
      }

      const noteId = crypto.randomUUID();
      let attachmentPath = null;
      if (file && expectedMime) {
        const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'attachment';
        attachmentPath = `${currentProfile.id}/${noteId}-${safeFileName}`;
        const { error } = await sb.storage
          .from('workspace-notes')
          .upload(attachmentPath, file, {
            cacheControl: '3600',
            contentType: expectedMime,
            upsert: false
          });
        if (error) {
          showBanner(`Could not upload the note attachment: ${error.message}`, true);
          return;
        }
      }

      const { error } = await sb.from('workspace_notes').insert({
        id: noteId,
        user_id: currentProfile.id,
        title,
        content,
        attachment_path: attachmentPath,
        attachment_name: file?.name || null
      });
      if (error) {
        let cleanupMessage = '';
        if (attachmentPath) {
          const { error: cleanupError } = await sb.storage
            .from('workspace-notes')
            .remove([attachmentPath]);
          if (cleanupError) cleanupMessage = ` Uploaded file cleanup also failed: ${cleanupError.message}`;
        }
        showBanner(`Could not save the note: ${error.message}.${cleanupMessage}`, true);
        return;
      }
      noteForm.reset();
      syncFileInputName(noteAttachmentInput, noteAttachmentName, 'No file selected');
      showBanner('Private note saved.');
      await loadWorkspaceNotes();
    });
  }

  // Sign Out
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await stopAnyScanners();
      await window.JSI_WORKSPACE_CALLS?.leaveRoom();
      const { error: revokeError } = await sb.rpc('revoke_workspace_admin_verification');
      const { error } = await sb.auth.signOut();
      if (error) {
        showBanner(`Could not sign out: ${error.message}`, true);
        return;
      }
      clearPasscodeVerification(currentProfile?.id);
      currentProfile = null;
      window.JSI_WORKSPACE_CONTEXT.profileChanged?.(null);
      qrVerifiedForSession = false;
      adminQrUnlocked = false;
      window.JSI_WORKSPACE_SCHEDULING?.refresh();
      adminStudio.classList.add('hidden');
      logoutBtn.classList.add('hidden');
      hideAllSteps();
      authStep.classList.remove('hidden');
      if (revokeError) {
        showBanner(
          `Signed out, but server-side Management verification could not be revoked and will expire within five minutes: ${revokeError.message}`,
          true
        );
      } else {
        showBanner('Signed out of Workspace Portal.');
      }
    });
  }

  // Restore active session on reload; passcode verification is still required.
  (async () => {
    const { data, error } = await sb.auth.getSession();
    if (error) {
      showBanner(`Could not restore your workspace session: ${error.message}`, true);
      return;
    }

    if (!data.session?.user) return;
    const profile = await loadProfile(data.session.user.id);
    if (profile) await routeAfterAuth(profile);
  })();
});
