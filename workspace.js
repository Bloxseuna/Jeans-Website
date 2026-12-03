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
  const qrOutput = document.getElementById('qrcode-output');
  const downloadQrBtn = document.getElementById('download-qr-btn');
  const smsQrLink = document.getElementById('sms-qr-link');
  const proceedScanBtn = document.getElementById('proceed-scan-btn');

  const startCameraBtn = document.getElementById('start-camera-btn');
  const stopCameraBtn = document.getElementById('stop-camera-btn');
  const qrFileInput = document.getElementById('qr-file-input');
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

  const adminQrModal = document.getElementById('admin-qr-modal');
  const closeAdminQrBtn = document.getElementById('close-admin-qr-btn');
  const adminStartCamBtn = document.getElementById('admin-start-cam-btn');
  const adminQrFileInput = document.getElementById('admin-qr-file-input');
  const adminQrStatus = document.getElementById('admin-qr-status');
  const loginQrStatus = document.getElementById('login-qr-status');

  let currentProfile = null;
  let qrVerifiedForSession = false;
  let adminQrUnlocked = false;
  let activeFilter = 'ALL';
  let loginScanner = null;
  let adminScanner = null;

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
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    return 'JSI-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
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
        console.warn('Unable to stop the workspace QR scanner.', error);
      }
      try {
        loginScanner.clear();
      } catch (error) {
        console.warn('Unable to clear the workspace QR scanner.', error);
      }
      loginScanner = null;
      if (stopCameraBtn) stopCameraBtn.classList.add('hidden');
    }
    if (adminScanner) {
      try {
        await adminScanner.stop();
      } catch (error) {
        console.warn('Unable to stop the management QR scanner.', error);
      }
      try {
        adminScanner.clear();
      } catch (error) {
        console.warn('Unable to clear the management QR scanner.', error);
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

  if (!window.QRCode || !window.jsQR) {
    showBanner('QR tools failed to load. Check your internet connection and reload.', true);
    disableAuthForms();
    return;
  }

  if (!window.isSecureContext || !window.crypto?.subtle) {
    showBanner('Secure QR setup requires HTTPS (or localhost) and browser cryptography support.', true);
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

  // Render QR Code for currentProfile
  const renderUserQrPass = (profile) => {
    if (!qrOutput || !profile?.qr_token) return;
    qrOutput.innerHTML = '';
    new QRCode(qrOutput, {
      text: profile.qr_token,
      width: 260,
      height: 260,
      colorDark: '#0f172a',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });

    if (issuedRoleLabel) issuedRoleLabel.textContent = profile.role;
    if (issuedPhoneLabel) issuedPhoneLabel.textContent = profile.phone || '';

    if (smsQrLink && profile.phone) {
      const cleanPhone = profile.phone.replace(/[^+\d]/g, '');
      const text = encodeURIComponent(
        `Jean Strategic Insights Workspace Pass (${profile.role}): ${profile.qr_token} — Open ${window.location.href}`
      );
      smsQrLink.href = `sms:${cleanPhone}?body=${text}`;
    }
  };

  if (smsQrLink) {
    smsQrLink.addEventListener('click', (event) => {
      if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        event.preventDefault();
        showBanner('SMS drafts require a phone with a messaging app. Download the QR image to transfer your pass; this website cannot send SMS directly.', true);
      }
    });
  }

  if (downloadQrBtn) {
    downloadQrBtn.addEventListener('click', () => {
      const canvas = qrOutput.querySelector('canvas');
      const img = qrOutput.querySelector('img');
      const dataUrl = canvas ? canvas.toDataURL('image/png') : img ? img.src : null;
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `JSI-Workspace-QR-${currentProfile ? currentProfile.full_name : 'Pass'}.png`;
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
      currentProfile.qr_token = savedQrToken;
      renderUserQrPass(currentProfile);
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

  // One-Time Phone Number Submission -> Issues Custom QR Code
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
        showBanner(`Could not create a secure QR pass: ${error.message}`, true);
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
      showBanner('Your custom Workspace QR Code has been generated and bound to your phone number.');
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
        showBanner('This device does not have your QR pass. Scan your saved pass or replace it with a new one.', true);
        return;
      }
      renderUserQrPass(currentProfile);
      hideAllSteps();
      qrIssuedStep.classList.remove('hidden');
    });
  }

  // Validate Scanned QR Payload
  const verifyQrPayload = async (decodedText, isAdminCheck = false) => {
    if (!currentProfile?.qr_token_hash) return false;
    let token = String(decodedText).trim();
    try {
      const parsed = JSON.parse(token);
      if (parsed.app !== 'JSI_WORKSPACE' || parsed.uid !== currentProfile.id) return false;
      token = parsed.token;
    } catch {
      // New QR passes contain only the token; older passes contain a JSON payload.
    }
    if (typeof token !== 'string' || !/^JSI-[0-9a-f]{36}$/.test(token)) return false;
    if ((await hashQrToken(token)) !== currentProfile.qr_token_hash) return false;
    return !isAdminCheck || currentProfile.role === 'Management';
  };

  const startCameraQrScanner = async (containerId, onDecoded, onStatus) => {
    const container = document.getElementById(containerId);
    if (!container) throw new Error('QR camera preview is unavailable.');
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
    video.className = 'qr-camera-preview';
    video.srcObject = stream;

    try {
      const guide = document.createElement('div');
      guide.className = 'qr-scan-guide';
      guide.textContent = 'Center the QR code inside the frame';
      guide.setAttribute('aria-hidden', 'true');
      const frameGuide = document.createElement('div');
      frameGuide.className = 'qr-scan-frame';
      frameGuide.setAttribute('aria-hidden', 'true');
      container.classList.add('is-scanning');
      container.replaceChildren(video, frameGuide, guide);
      await video.play();
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Could not initialize the QR camera scanner.');
      onStatus('searching', 'Camera ready. Center the QR code in the frame; scanning every second.');

      let stopped = false;
      let callbackPending = false;
      let lastPayload = null;
      const scanFrame = async () => {
        if (stopped || callbackPending || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = window.jsQR(frame.data, frame.width, frame.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!result) {
          lastPayload = null;
          onStatus('searching', 'Camera ready. No QR code seen yet; center it in the frame.');
          return;
        }
        if (result.data === lastPayload) return;
        lastPayload = result.data;
        callbackPending = true;
        onStatus('detected', 'QR code seen. Checking whether it matches this account…');
        try {
          await onDecoded(result.data);
        } finally {
          callbackPending = false;
        }
      };

      const intervalId = window.setInterval(() => {
        scanFrame().catch((error) => {
          onStatus('error', `Camera scan failed: ${error.message}`);
        });
      }, 1000);
      scanFrame().catch((error) => {
        onStatus('error', `Camera scan failed: ${error.message}`);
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

  const scanQrImage = async (file) => {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Could not prepare the uploaded image.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const frame = context.getImageData(0, 0, canvas.width, canvas.height);
      const result = window.jsQR(frame.data, frame.width, frame.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (!result) throw new Error('No readable QR code was found in the image.');
      return result.data;
    } finally {
      bitmap.close();
    }
  };

  // Login QR Camera & File Scanning
  if (startCameraBtn) {
    startCameraBtn.addEventListener('click', async () => {
      hideBanner();
      await stopAnyScanners();
      setQrStatus(loginQrStatus, 'starting', 'Starting the camera…');
      try {
        loginScanner = await startCameraQrScanner(
          'qr-reader',
          async (decodedText) => {
            if (await verifyQrPayload(decodedText, false)) {
              setQrStatus(loginQrStatus, 'verified', 'QR matched your account. Opening the workspace…');
              await stopAnyScanners();
              qrVerifiedForSession = true;
              showBanner(`QR Verified! Logged in as ${currentProfile.role}.`);
              openDashboard();
            } else {
              setQrStatus(loginQrStatus, 'mismatch', 'QR seen, but it does not match this signed-in account.');
              showBanner('Scanned QR code does not match this account.', true);
            }
          },
          (state, message) => setQrStatus(loginQrStatus, state, message)
        );
        stopCameraBtn.classList.remove('hidden');
      } catch (error) {
        setQrStatus(loginQrStatus, 'error', `Camera unavailable: ${error.message}`);
        showBanner(`Camera unavailable or permission denied. You can scan an image instead. ${error.message}`, true);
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
      setQrStatus(loginQrStatus, 'starting', 'Reading the selected QR image…');
      try {
        const decodedText = await scanQrImage(file);
        if (await verifyQrPayload(decodedText, false)) {
          setQrStatus(loginQrStatus, 'verified', 'QR matched your account. Opening the workspace…');
          qrVerifiedForSession = true;
          showBanner(`QR Verified! Logged in as ${currentProfile.role}.`);
          openDashboard();
        } else {
          setQrStatus(loginQrStatus, 'mismatch', 'QR code read, but it does not match this signed-in account.');
          showBanner('Uploaded QR image does not match this account.', true);
        }
      } catch (error) {
        setQrStatus(loginQrStatus, 'error', `Could not read QR image: ${error.message}`);
        showBanner(`Could not read a valid QR code from that image. ${error.message}`, true);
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

  const openDashboard = () => {
    hideAllSteps();
    dashboardStep.classList.remove('hidden');
    if (dashRolePill) dashRolePill.textContent = `Role: ${currentProfile.role}`;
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
        showBanner('This device does not have your QR pass. Replace it to generate a new pass.', true);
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
        showBanner('Register your phone number before creating a QR pass.', true);
        return;
      }

      let qrToken;
      let qrTokenHash;
      try {
        qrToken = generateQrToken();
        qrTokenHash = await hashQrToken(qrToken);
      } catch (error) {
        showBanner(`Could not create a secure QR pass: ${error.message}`, true);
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
      showBanner('A replacement pass was created. Your previous QR pass no longer works.');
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

  // Management Admin Portal QR Gate
  if (openAdminGateBtn) {
    openAdminGateBtn.addEventListener('click', () => {
      setQrStatus(adminQrStatus, 'idle', 'Camera is off. Start the camera or upload a QR image.');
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
    showBanner('Management QR verified. Admin Portal unlocked.');
    loadWorkspacePosts();
  };

  if (adminStartCamBtn) {
    adminStartCamBtn.addEventListener('click', async () => {
      await stopAnyScanners();
      setQrStatus(adminQrStatus, 'starting', 'Starting the camera…');
      try {
        adminScanner = await startCameraQrScanner(
          'admin-qr-reader',
          async (decodedText) => {
            if (await verifyQrPayload(decodedText, true)) {
              setQrStatus(adminQrStatus, 'verified', 'Management QR matched. Opening the Admin Portal…');
              await unlockAdminPortal();
            } else {
              setQrStatus(adminQrStatus, 'mismatch', 'QR seen, but it does not match this signed-in Management account.');
            }
          },
          (state, message) => setQrStatus(adminQrStatus, state, message)
        );
      } catch (error) {
        setQrStatus(adminQrStatus, 'error', `Camera unavailable: ${error.message}`);
        showBanner(`Camera unavailable. Upload your Management QR image instead. ${error.message}`, true);
      }
    });
  }

  if (adminQrFileInput) {
    adminQrFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      await stopAnyScanners();
      setQrStatus(adminQrStatus, 'starting', 'Reading the selected QR image…');
      try {
        const decodedText = await scanQrImage(file);
        if (await verifyQrPayload(decodedText, true)) {
          setQrStatus(adminQrStatus, 'verified', 'Management QR matched. Opening the Admin Portal…');
          await unlockAdminPortal();
        } else {
          setQrStatus(adminQrStatus, 'mismatch', 'QR code read, but it does not match this signed-in Management account.');
        }
      } catch (error) {
        setQrStatus(adminQrStatus, 'error', `Could not read QR image: ${error.message}`);
        showBanner(`Could not verify QR code from image. ${error.message}`, true);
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
        showBanner('QR verification required to publish.', true);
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

  // Restore Active Session on Reload (still requires QR scan to enter dashboard)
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
