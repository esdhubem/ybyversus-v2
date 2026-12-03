/**
 * YBY VersuS v2 — Base inicial enxuta
 * Regras centrais:
 * 1. Todos chegam como Cidadão(ã) e podem ler todos os Saberes.
 * 2. Quem preenche o BioPerfil (foto + links sociais) torna-se Colaborador(a)
 *    para postar Saberes, vídeos instantâneos (24h) e comentar.
 * 3. Saberes são visíveis para todos em ordem cronológica (mais recentes primeiro).
 * 4. Na Rede de Conexão, aparecem apenas "Seu saber" + vídeos instantâneos 24h
 *    de pessoas que você segue.
 */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    THEME: 'yby_v2_theme',
    BIOPERFIL: 'yby_user_biolink',
    FOLLOWING: 'yby_v2_following',
    INSTANT_VIDEOS: 'yby_v2_instant_videos',
    SABERES: 'yby_v2_saberes'
  };

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function hasCompletedBioPerfil() {
    const bio = readJson(STORAGE_KEYS.BIOPERFIL, null);
    if (!bio || typeof bio !== 'object') return false;
    const hasPhoto = typeof bio.avatar === 'string' && bio.avatar.trim() !== '' && !bio.avatar.includes('logo-arara.png');
    const links = Array.isArray(bio.links) ? bio.links : [];
    const hasSocialLink = links.some((l) => l && typeof l.url === 'string' && /^https?:\/\//i.test(l.url.trim()));
    return hasPhoto && hasSocialLink;
  }

  function applyTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(STORAGE_KEYS.THEME, next);
    const icon = document.getElementById('theme-icon');
    if (icon) icon.textContent = next === 'dark' ? '☀️' : '🌙';
  }

  function renderStories() {
    const container = document.getElementById('stories-strip');
    if (!container) return;

    const following = new Set(readJson(STORAGE_KEYS.FOLLOWING, []));
    const now = Date.now();
    const videos = readJson(STORAGE_KEYS.INSTANT_VIDEOS, []).filter(
      (v) => v && following.has(v.authorId) && Number(v.expiresAt) > now
    );

    container.innerHTML = '';

    // Sempre exibe apenas "Seu saber" + pessoas seguidas com vídeo 24h ativo
    const ownBtn = document.createElement('button');
    ownBtn.type = 'button';
    ownBtn.className = 'story-item';
    ownBtn.innerHTML = `
      <span class="story-ring">
        <img src="assets/logo-arara.png" alt="Seu saber" class="story-avatar">
      </span>
      <span class="story-label">Seu saber</span>
    `;
    ownBtn.addEventListener('click', handleInstantVideoAction);
    container.appendChild(ownBtn);

    videos.forEach((video) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'story-item';

      const ring = document.createElement('span');
      ring.className = 'story-ring';
      const img = document.createElement('img');
      img.className = 'story-avatar';
      img.src = video.avatar || 'assets/logo-arara.png';
      img.alt = video.authorName || 'Colaborador';
      ring.appendChild(img);

      const label = document.createElement('span');
      label.className = 'story-label';
      label.textContent = video.authorName || 'Colaborador';

      btn.appendChild(ring);
      btn.appendChild(label);
      container.appendChild(btn);
    });
  }

  function renderSaberes(filterText) {
    const container = document.getElementById('saberes-feed');
    if (!container) return;

    const query = (filterText || '').trim().toLowerCase();
    const posts = readJson(STORAGE_KEYS.SABERES, [])
      .slice()
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .filter((p) => {
        if (!query) return true;
        const hay = `${p.title || ''} ${p.body || ''} ${p.authorName || ''}`.toLowerCase();
        return hay.includes(query);
      });

    container.innerHTML = '';

    if (posts.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <h2>Praça pronta para começar</h2>
        <p>Nenhum saber publicado ainda nesta nova base limpa.</p>
        <p>Todas as postagens de <strong>Saberes e Pensamentos</strong> aparecem aqui para todos, em <strong>ordem cronológica</strong>.</p>
      `;
      container.appendChild(empty);
      return;
    }

    posts.forEach((post) => {
      const card = document.createElement('article');
      card.className = 'saber-card';

      const meta = document.createElement('p');
      meta.className = 'feed-subtitle';
      const dateStr = post.createdAt ? new Date(post.createdAt).toLocaleString('pt-BR') : '';
      meta.textContent = `${post.authorName || 'Colaborador(a)'}${dateStr ? ' • ' + dateStr : ''}`;

      const title = document.createElement('h2');
      title.textContent = post.title || 'Saber compartilhado';

      const body = document.createElement('p');
      body.textContent = post.body || '';

      card.appendChild(meta);
      card.appendChild(title);
      card.appendChild(body);
      container.appendChild(card);
    });
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    el.setAttribute('aria-hidden', 'false');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('hidden');
    el.setAttribute('aria-hidden', 'true');
  }

  function handleInstantVideoAction() {
    if (!hasCompletedBioPerfil()) {
      openModal('modal-bioperfil-gate');
      return;
    }
    alert('BioPerfil completo! Aqui será aberto o gravador de Vídeo Instantâneo (24h).');
  }

  function switchView(viewName) {
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('hidden', sec.id !== `view-${viewName}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
  }

  function updatePresenceText() {
    const el = document.getElementById('presence-status-text');
    if (!el) return;
    el.innerHTML = hasCompletedBioPerfil()
      ? 'Você está atuando como <strong>Colaborador(a)</strong> (BioPerfil completo).'
      : 'Você está navegando como <strong>Cidadão(ã)</strong>.';
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(localStorage.getItem(STORAGE_KEYS.THEME) || 'light');
    renderStories();
    renderSaberes('');
    updatePresenceText();

    document.getElementById('btn-theme')?.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    document.getElementById('btn-menu')?.addEventListener('click', () => openModal('drawer-backdrop'));
    document.getElementById('btn-close-menu')?.addEventListener('click', () => closeModal('drawer-backdrop'));
    document.getElementById('drawer-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'drawer-backdrop') closeModal('drawer-backdrop');
    });

    document.getElementById('btn-quick-note')?.addEventListener('click', handleInstantVideoAction);
    document.getElementById('btn-close-gate')?.addEventListener('click', () => closeModal('modal-bioperfil-gate'));
    document.getElementById('btn-complete-bioperfil')?.addEventListener('click', () => {
      closeModal('modal-bioperfil-gate');
      switchView('presenca');
    });
    document.getElementById('btn-continue-citizen')?.addEventListener('click', () => closeModal('modal-bioperfil-gate'));
    document.getElementById('modal-bioperfil-gate')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-bioperfil-gate') closeModal('modal-bioperfil-gate');
    });

    document.getElementById('btn-search')?.addEventListener('click', () => {
      const bar = document.getElementById('search-bar');
      bar?.classList.toggle('hidden');
      if (bar && !bar.classList.contains('hidden')) {
        document.getElementById('search-input')?.focus();
      }
    });

    document.getElementById('search-input')?.addEventListener('input', (e) => {
      renderSaberes(e.target.value);
    });

    document.getElementById('btn-refresh')?.addEventListener('click', () => {
      renderStories();
      renderSaberes(document.getElementById('search-input')?.value || '');
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
  });
})();
