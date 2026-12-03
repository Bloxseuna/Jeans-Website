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
      sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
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
  const showMyQrBtn = document.getElementById('show-my-qr-btn');
  const regenerateQrBtn = document.getElementById('regenerate-qr-btn');

  const dashRolePill = document.getElementById('dash-role-pill');
  const dashWelcome = document.getElementById('dash-welcome');
  const dashMeta = document.getElementById('dash-meta');
  const dashViewQrBtn = document.getElementById('dash-view-qr-btn');
  const openAdminGateBtn = document.getElementById('open-admin-gate-btn');
  const adminStudio = document.getElementById('admin-studio');
  const lockAdminBtn = document.getElementById('lock-admin-btn');
  const adminPostForm = document.getElementById('admin-post-form');
  const workspaceFeed = document.getElementById('workspace-feed');
  const filterChips = document.querySelectorAll('.filter-chip');

  const adminQrModal = document.getElementById('admin-passcode-modal');
  const closeAdminQrBtn = document.getElementById('close-admin-qr-btn');
  const adminStartCamBtn = document.getElementById('admin-start-cam-btn');
  const adminQrFileInput = document.getElementById('admin-passcode-image-input');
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
      if (email === 'bloxseuna@gmail.com') return 'Technical Chairperson';
      if (email === 'jean.dommisse@gmail.com') return 'Founder';
      return 'Management';
    }
    return profile.role === 'Member' ? 'Student' : profile.role;
  };

  const hashQrToken = async (token) => {
    const bytes = new TextEncoder().encode(token);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  };

  const qrTokenStorageKey = (userId) => `jsi_workspace_qr_${userId}`;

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
    logoutBtn.classList.remove('hidden');
    hideAllSteps();

    if (!profile.phone || !profile.qr_token_hash) {
      phoneStep.classList.remove('hidden');
      return;
    }

    const savedQrToken = localStorage.getItem(qrTokenStorageKey(profile.id));
    if (savedQrToken && (await hashQrToken(savedQrToken)) === profile.qr_token_hash) {
      if (/^\d{12}$/.test(savedQrToken)) {
        currentProfile.qr_token = savedQrToken;
        renderUserQrPass(currentProfile);
      } else {
        const replacementCode = generateQrToken();
        const replacementHash = await hashQrToken(replacementCode);
        const { error } = await sb.rpc('rotate_workspace_qr_token', {
          requested_qr_token_hash: replacementHash
        });
        if (error) {
          showBanner(`Could not replace the old QR pass with a numeric passcode: ${error.message}`, true);
          return;
        }
        currentProfile.qr_token_hash = replacementHash;
        currentProfile.qr_token = replacementCode;
        localStorage.setItem(qrTokenStorageKey(profile.id), replacementCode);
        renderUserQrPass(currentProfile);
        qrIssuedStep.classList.remove('hidden');
        showBanner('Your old QR pass has been replaced by a 12-digit passcode. Keep it private.');
        return;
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
      .select('*')
      .eq('id', userId)
      .single();

    if (error) {
      showBanner(`Could not load your workspace profile: ${error.message}`, true);
      return null;
    }

    return data;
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
        showBanner('Account created. Confirm your email, then sign in to continue.');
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
      let qrTokenHash;
      try {
        qrTokenHash = await hashQrToken(qrToken);
      } catch (error) {
        showBanner(`Could not create a secure passcode: ${error.message}`, true);
        return;
      }

      const { error } = await sb.rpc('register_workspace_phone', {
        requested_phone: phone,
        requested_qr_token_hash: qrTokenHash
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

  const verifyPasscode = async (decodedText, isAdminCheck = false) => {
    if (!currentProfile?.qr_token_hash) return false;
    const token = String(decodedText).replace(/\D/g, '');
    if (!/^\d{12}$/.test(token)) return false;
    if ((await hashQrToken(token)) !== currentProfile.qr_token_hash) return false;
    return !isAdminCheck || currentProfile.role === 'Management';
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
              qrVerifiedForSession = true;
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
      hideBanner();
      await stopAnyScanners();
      setQrStatus(loginQrStatus, 'starting', 'Reading the selected passcode image…');
      try {
        const passcode = await scanPasscodeImage(file, (state, message) => setQrStatus(loginQrStatus, state, message));
        if (await verifyPasscode(passcode, false)) {
          setQrStatus(loginQrStatus, 'verified', 'Passcode matched. Opening your workspace…');
          qrVerifiedForSession = true;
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
      }
    });
  }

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
    if (dashRolePill) dashRolePill.textContent = `Role: ${getDisplayRole(currentProfile)}`;
    if (dashWelcome) dashWelcome.textContent = `Welcome, ${currentProfile.full_name}`;
    if (dashMeta) dashMeta.textContent = `${currentProfile.email} • Phone: ${currentProfile.phone}`;

    if (currentProfile.role === 'Management') {
      openAdminGateBtn.classList.remove('hidden');
    } else {
      openAdminGateBtn.classList.add('hidden');
    }
    loadWorkspacePosts();
  };

  if (dashViewQrBtn) {
    dashViewQrBtn.addEventListener('click', () => {
      if (!currentProfile?.qr_token) {
        showBanner('This device does not have your passcode. Replace it to generate a new one.', true);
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
    regenerateQrBtn.addEventListener('click', async () => {
      if (!currentProfile?.phone) {
        showBanner('Register your phone number before creating a passcode.', true);
        return;
      }

      let qrToken;
      let qrTokenHash;
      try {
        qrToken = generateQrToken();
        qrTokenHash = await hashQrToken(qrToken);
      } catch (error) {
        showBanner(`Could not create a secure passcode: ${error.message}`, true);
        return;
      }

      const { error } = await sb.rpc('rotate_workspace_qr_token', {
        requested_qr_token_hash: qrTokenHash
      });
      if (error) {
        showBanner(error.message, true);
        return;
      }

      currentProfile.qr_token_hash = qrTokenHash;
      currentProfile.qr_token = qrToken;
      localStorage.setItem(qrTokenStorageKey(currentProfile.id), qrToken);
      renderUserQrPass(currentProfile);
      hideAllSteps();
      qrIssuedStep.classList.remove('hidden');
      showBanner('A replacement passcode was created. Your previous passcode no longer works.');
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
      }
    });
  }

  if (lockAdminBtn) {
    lockAdminBtn.addEventListener('click', () => {
      adminQrUnlocked = false;
      adminStudio.classList.add('hidden');
      loadWorkspacePosts();
    });
  }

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

  // Sign Out
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await stopAnyScanners();
      const { error } = await sb.auth.signOut();
      if (error) {
        showBanner(`Could not sign out: ${error.message}`, true);
        return;
      }
      currentProfile = null;
      qrVerifiedForSession = false;
      adminQrUnlocked = false;
      adminStudio.classList.add('hidden');
      logoutBtn.classList.add('hidden');
      hideAllSteps();
      authStep.classList.remove('hidden');
      showBanner('Signed out of Workspace Portal.');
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
