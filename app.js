document.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement;
  const themeToggle = document.getElementById('theme-toggle');
  const themeSettingsBtn = document.getElementById('theme-settings-btn');
  const themeSettingsModal = document.getElementById('theme-settings-modal');
  const closeThemeSettingsBtn = document.getElementById('close-theme-settings-btn');
  const doneThemeSettingsBtn = document.getElementById('done-theme-settings-btn');
  const themeModeSelect = document.getElementById('theme-mode-select');
  const themeAccentInput = document.getElementById('theme-accent-input');
  const resetThemeBtn = document.getElementById('reset-theme-btn');
  const sunIcon = document.getElementById('sun-icon');
  const moonIcon = document.getElementById('moon-icon');
  const continueBtn = document.getElementById('continue-btn');
  const backBtn = document.getElementById('back-btn');
  const entryView = document.getElementById('entry-view');
  const academicView = document.getElementById('academic-view');
  const introStage = document.getElementById('intro-stage');
  const yearEl = document.getElementById('year');

  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  const workspaceLoginLinks = document.querySelectorAll('[data-workspace-login-link]');
  const workspaceAccountSummary = document.getElementById('workspace-account-summary');
  const workspaceAccountRole = document.getElementById('workspace-account-role');
  const workspaceAccountEmail = document.getElementById('workspace-account-email');
  let workspaceAccountRequest = 0;
  const setWorkspaceAccountLinks = (isSignedIn) => {
    workspaceLoginLinks.forEach((link) => {
      link.href = isSignedIn ? 'workspace.html' : 'workspace.html?mode=login';
      link.textContent = isSignedIn ? 'Open Workspace' : 'Sign In';
      if (link.hasAttribute('data-tooltip')) {
        link.dataset.tooltip = isSignedIn
          ? 'Open your signed-in Workspace'
          : 'Sign in to your Workspace account';
      }
    });
    workspaceAccountSummary?.classList.toggle('hidden', !isSignedIn);
  };

  const updateWorkspaceAccount = async (session, client) => {
    const requestId = ++workspaceAccountRequest;
    const user = session?.user;
    setWorkspaceAccountLinks(Boolean(user));
    if (!user) return;

    if (workspaceAccountEmail) {
      workspaceAccountEmail.textContent = user.email || 'Email unavailable';
    }
    if (workspaceAccountRole) workspaceAccountRole.textContent = 'Loading role…';

    try {
      const { data: role, error } = await client.rpc('current_workspace_role');
      if (error) throw error;
      if (requestId !== workspaceAccountRequest) return;

      const email = String(user.email || '').toLowerCase();
      const displayRole =
        role === 'Management'
          ? email === 'jean.dommisse@gmail.com'
            ? 'Founder'
            : email === 'bloxseuna@gmail.com'
              ? 'Systems Chief'
              : 'Management'
          : role === 'Member'
            ? 'Student'
            : role || 'Member';
      if (workspaceAccountRole) {
        workspaceAccountRole.textContent = displayRole;
      }
    } catch (error) {
      if (requestId !== workspaceAccountRequest) return;
      if (workspaceAccountRole) workspaceAccountRole.textContent = 'Role unavailable';
      console.error('Could not load the Workspace role on the main site.', error);
    }
  };

  const config = window.JSI_CONFIG || {};
  if (
    workspaceLoginLinks.length &&
    config.SUPABASE_URL &&
    !config.SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
    config.SUPABASE_PUBLISHABLE_KEY &&
    !config.SUPABASE_PUBLISHABLE_KEY.includes('YOUR_SUPABASE_PUBLISHABLE_KEY') &&
    window.supabase?.createClient
  ) {
    try {
      const workspaceAuthClient = window.supabase.createClient(
        config.SUPABASE_URL,
        config.SUPABASE_PUBLISHABLE_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      );
      workspaceAuthClient.auth.onAuthStateChange((_event, session) => {
        window.setTimeout(() => {
          void updateWorkspaceAccount(session, workspaceAuthClient);
        }, 0);
      });
      (async () => {
        try {
          const { data, error } = await workspaceAuthClient.auth.getSession();
          if (error) throw error;
          await updateWorkspaceAccount(data.session, workspaceAuthClient);
        } catch (error) {
          console.error('Could not check Workspace sign-in status on the main site.', error);
        }
      })();
    } catch (error) {
      console.error('Could not initialize Workspace sign-in status on the main site.', error);
    }
  }

  if (introStage) {
    setTimeout(() => {
      introStage.classList.add('hidden');
    }, 3200);
  }

  // Persistent Dark / Light Theme Across Tab Reloads
  const THEME_KEY = 'jsi_theme';
  const ACCENT_KEY = 'jsi_accent';
  const DEFAULT_ACCENT = '#2563eb';
  const THEME_ACCENTS = {
    dark: DEFAULT_ACCENT,
    light: DEFAULT_ACCENT,
    ocean: '#06b6d4',
    forest: '#22c55e',
    violet: '#a78bfa',
    sunset: '#f97316'
  };
  const savedAccent = localStorage.getItem(ACCENT_KEY);
  let activeAccent = savedAccent && /^#[0-9a-f]{6}$/i.test(savedAccent) ? savedAccent : null;

  const syncThemeIcons = (theme) => {
    const isLight = theme === 'light';
    if (sunIcon) sunIcon.classList.toggle('hidden', isLight);
    if (moonIcon) moonIcon.classList.toggle('hidden', !isLight);
    if (themeModeSelect) themeModeSelect.value = theme;
  };

  const mixColor = (channel, target, amount) =>
    Math.round(channel + (target - channel) * amount);

  const applyAccent = (color, persist = true) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    activeAccent = color;
    const channels = color.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16));
    const isDark = root.getAttribute('data-theme') !== 'light';
    const target = isDark ? 255 : 0;
    const amount = isDark ? 0.18 : 0.16;
    const hover = channels
      .map((channel) => mixColor(channel, target, amount).toString(16).padStart(2, '0'))
      .join('');
    root.style.setProperty('--accent', color);
    root.style.setProperty('--accent-hover', `#${hover}`);
    root.style.setProperty(
      '--accent-soft',
      `rgba(${channels.join(', ')}, ${isDark ? 0.18 : 0.12})`
    );
    root.style.setProperty(
      '--cube-face',
      `rgba(${channels.join(', ')}, ${isDark ? 0.08 : 0.06})`
    );
    root.style.setProperty(
      '--cube-edge',
      `rgba(${channels.join(', ')}, ${isDark ? 0.22 : 0.2})`
    );
    if (themeAccentInput) themeAccentInput.value = color;
    if (persist) localStorage.setItem(ACCENT_KEY, color);
  };

  const applyTheme = (theme) => {
    if (!['dark', 'light', 'ocean', 'forest', 'violet', 'sunset'].includes(theme)) return;
    root.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    syncThemeIcons(theme);
    applyAccent(activeAccent || THEME_ACCENTS[theme], false);
  };

  const initialTheme = localStorage.getItem(THEME_KEY) || root.getAttribute('data-theme') || 'dark';
  applyTheme(initialTheme);

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const nextTheme = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      applyTheme(nextTheme);
    });
  }

  if (themeSettingsBtn && themeSettingsModal) {
    themeSettingsBtn.addEventListener('click', () => {
      themeSettingsModal.classList.remove('hidden');
      closeThemeSettingsBtn?.focus();
    });
  }

  [closeThemeSettingsBtn, doneThemeSettingsBtn].forEach((button) => {
    if (button) {
      button.addEventListener('click', () => {
        themeSettingsModal?.classList.add('hidden');
        themeSettingsBtn?.focus();
      });
    }
  });

  if (themeSettingsModal) {
    themeSettingsModal.addEventListener('click', (event) => {
      if (event.target === themeSettingsModal) {
        themeSettingsModal.classList.add('hidden');
        themeSettingsBtn?.focus();
      }
    });
  }

  if (themeModeSelect) {
    themeModeSelect.addEventListener('change', () => applyTheme(themeModeSelect.value));
  }

  if (themeAccentInput) {
    themeAccentInput.addEventListener('input', () => applyAccent(themeAccentInput.value));
  }

  document.querySelectorAll('[data-accent]').forEach((button) => {
    button.addEventListener('click', () => applyAccent(button.getAttribute('data-accent')));
  });

  if (resetThemeBtn) {
    resetThemeBtn.addEventListener('click', () => {
      applyTheme('dark');
      applyAccent(DEFAULT_ACCENT);
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && themeSettingsModal && !themeSettingsModal.classList.contains('hidden')) {
      themeSettingsModal.classList.add('hidden');
      themeSettingsBtn?.focus();
    }
  });

  // Custom UI Update Detector (checks version.json without browser popups)
  const updateToast = document.getElementById('update-toast');
  const updateToastText = document.getElementById('update-toast-text');
  const reloadUpdateBtn = document.getElementById('reload-update-btn');
  const dismissUpdateBtn = document.getElementById('dismiss-update-btn');
  const currentVersion = (window.JSI_CONFIG && window.JSI_CONFIG.APP_VERSION) || '2.0.0';
  let updateDismissed = false;

  const checkForSiteUpdate = async () => {
    if (updateDismissed || !updateToast) return;
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.version && data.version !== currentVersion) {
        if (updateToastText) {
          updateToastText.textContent = `Version ${data.version} is live${data.notes ? `: ${data.notes}` : '.'}`;
        }
        updateToast.classList.remove('hidden');
      }
    } catch (_) {
      // Offline or local file preview
    }
  };

  if (reloadUpdateBtn) {
    reloadUpdateBtn.addEventListener('click', () => {
      window.location.reload();
    });
  }

  if (dismissUpdateBtn) {
    dismissUpdateBtn.addEventListener('click', () => {
      updateDismissed = true;
      if (updateToast) updateToast.classList.add('hidden');
    });
  }

  setTimeout(checkForSiteUpdate, 3000);
  setInterval(checkForSiteUpdate, 45000);

  // Staggered Slide-Up Observer
  const revealElements = document.querySelectorAll('.reveal-up');
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );

  const triggerSlideUps = () => {
    revealElements.forEach((el, index) => {
      el.classList.remove('is-visible');
      el.style.transitionDelay = `${Math.min(index * 70, 420)}ms`;
      revealObserver.observe(el);
    });
  };

  if (!entryView) {
    requestAnimationFrame(triggerSlideUps);
  }

  const showAcademicPage = () => {
    if (!entryView || !academicView) return;
    entryView.classList.add('hidden');
    academicView.classList.remove('hidden');
    document.body.classList.remove('locked');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(triggerSlideUps);
  };

  const showEntryPage = () => {
    if (!entryView || !academicView) return;
    academicView.classList.add('hidden');
    entryView.classList.remove('hidden');
    document.body.classList.add('locked');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  if (continueBtn) continueBtn.addEventListener('click', showAcademicPage);
  if (backBtn) backBtn.addEventListener('click', showEntryPage);

  // Flip Cards for Management & Tutors
  const flipCards = document.querySelectorAll('.flip-card');
  flipCards.forEach((card) => {
    card.addEventListener('click', () => {
      if (window.matchMedia('(hover: hover)').matches) return;
      card.classList.toggle('flipped');
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        card.classList.toggle('flipped');
      }
    });
  });

  // Terms and Conditions Modal
  const termsModal = document.getElementById('terms-modal');
  const openTermsBtn = document.getElementById('open-terms-btn');
  const openTermsBottomBtn = document.getElementById('open-terms-bottom-btn');
  const closeTermsBtn = document.getElementById('close-terms-btn');

  const openTerms = () => {
    if (termsModal) termsModal.classList.remove('hidden');
  };

  const closeTerms = () => {
    if (termsModal) termsModal.classList.add('hidden');
  };

  if (openTermsBtn) openTermsBtn.addEventListener('click', openTerms);
  if (openTermsBottomBtn) openTermsBottomBtn.addEventListener('click', openTerms);
  if (closeTermsBtn) closeTermsBtn.addEventListener('click', closeTerms);

  if (termsModal) {
    termsModal.addEventListener('click', (e) => {
      if (e.target === termsModal) closeTerms();
    });
  }

  // ASMR Floating Cubes Canvas
  const canvas = document.getElementById('cube-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  window.addEventListener('resize', () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  const vertices = [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1]
  ];

  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ];

  const faces = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 3, 7, 4],
    [1, 2, 6, 5]
  ];

  class FloatingCube {
    constructor() {
      this.reset(true);
    }

    reset(initial = false) {
      this.size = Math.random() * 28 + 16;
      this.x = Math.random() * width;
      this.y = initial ? Math.random() * height : height + this.size * 2;
      this.speedY = -(Math.random() * 0.35 + 0.14);
      this.driftX = (Math.random() - 0.5) * 0.24;
      this.angleX = Math.random() * Math.PI * 2;
      this.angleY = Math.random() * Math.PI * 2;
      this.angleZ = Math.random() * Math.PI * 2;
      this.rotSpeedX = (Math.random() - 0.5) * 0.008;
      this.rotSpeedY = (Math.random() - 0.5) * 0.008;
      this.rotSpeedZ = (Math.random() - 0.5) * 0.006;
    }

    update() {
      this.y += this.speedY;
      this.x += this.driftX;
      this.angleX += this.rotSpeedX;
      this.angleY += this.rotSpeedY;
      this.angleZ += this.rotSpeedZ;

      if (this.y < -this.size * 3) {
        this.reset(false);
      }
    }

    project(v) {
      let [x, y, z] = v;

      const cosX = Math.cos(this.angleX);
      const sinX = Math.sin(this.angleX);
      const y1 = y * cosX - z * sinX;
      const z1 = y * sinX + z * cosX;
      y = y1;
      z = z1;

      const cosY = Math.cos(this.angleY);
      const sinY = Math.sin(this.angleY);
      const x2 = x * cosY + z * sinY;
      const z2 = -x * sinY + z * cosY;
      x = x2;
      z = z2;

      const cosZ = Math.cos(this.angleZ);
      const sinZ = Math.sin(this.angleZ);
      const x3 = x * cosZ - y * sinZ;
      const y3 = x * sinZ + y * cosZ;
      x = x3;
      y = y3;

      const fov = 300;
      const scale = fov / (fov + z * this.size + 120);
      return [
        this.x + x * this.size * scale,
        this.y + y * this.size * scale
      ];
    }

    draw(styles) {
      const projected = vertices.map((v) => this.project(v));

      ctx.fillStyle = styles.face;
      for (const face of faces) {
        ctx.beginPath();
        ctx.moveTo(projected[face[0]][0], projected[face[0]][1]);
        for (let i = 1; i < face.length; i++) {
          ctx.lineTo(projected[face[i]][0], projected[face[i]][1]);
        }
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = styles.edge;
      ctx.lineWidth = 1;
      for (const [start, end] of edges) {
        ctx.beginPath();
        ctx.moveTo(projected[start][0], projected[start][1]);
        ctx.lineTo(projected[end][0], projected[end][1]);
        ctx.stroke();
      }
    }
  }

  const cubes = Array.from({ length: 24 }, () => new FloatingCube());

  function animate() {
    ctx.clearRect(0, 0, width, height);
    const computed = getComputedStyle(root);
    const palette = {
      face: computed.getPropertyValue('--cube-face').trim(),
      edge: computed.getPropertyValue('--cube-edge').trim()
    };

    for (const cube of cubes) {
      cube.update();
      cube.draw(palette);
    }
    requestAnimationFrame(animate);
  }

  animate();
});
