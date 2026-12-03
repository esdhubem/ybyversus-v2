/**
 * YBY versus — Etapa 1
 * Base limpa: Praça em ordem do tempo, dados em /data/*.json,
 * menu enxuto e Configurações/Documentos.
 */
(function (root) {
  'use strict';

  const STORAGE = {
    THEME: 'yby_v2_theme',
    FONT_SIZE: 'yby_v2_font_size'
  };

  /**
   * Ordena postagens por data decrescente (mais recente primeiro).
   */
  function sortPostsByDateDesc(posts) {
    if (!Array.isArray(posts)) return [];
    return posts.slice().sort((a, b) => {
      const ta = Date.parse(a && a.createdAt ? a.createdAt : 0) || 0;
      const tb = Date.parse(b && b.createdAt ? b.createdAt : 0) || 0;
      return tb - ta;
    });
  }

  /**
   * Agrupa 3 ou mais postagens consecutivas da mesma pessoa em:
   * - primeiro item visível + bloco expansível "mais N posts de @x"
   */
  function groupConsecutivePosts(sortedPosts) {
    if (!Array.isArray(sortedPosts) || sortedPosts.length === 0) return [];
    const blocks = [];
    let i = 0;

    while (i < sortedPosts.length) {
      const current = sortedPosts[i];
      const authorKey = (current.authorHandle || current.authorName || '').toLowerCase();
      let j = i + 1;

      while (
        j < sortedPosts.length &&
        ((sortedPosts[j].authorHandle || sortedPosts[j].authorName || '').toLowerCase() === authorKey)
      ) {
        j++;
      }

      const runLength = j - i;
      if (runLength >= 3 && authorKey) {
        blocks.push({
          type: 'group',
          authorHandle: current.authorHandle || current.authorName,
          lead: current,
          rest: sortedPosts.slice(i + 1, j)
        });
      } else {
        for (let k = i; k < j; k++) {
          blocks.push({ type: 'single', post: sortedPosts[k] });
        }
      }
      i = j;
    }

    return blocks;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { sortPostsByDateDesc, groupConsecutivePosts };
  }

  if (typeof document === 'undefined') return;

  const state = {
    config: { flags: { chipFediverso: false, chipSeguindo: false } },
    documents: [],
    posts: [],
    filter: 'tudo',
    query: '',
    isDev: new URLSearchParams(window.location.search).get('dev') === '1'
  };

  const DEV_SAMPLE_POSTS = [
    {
      id: 'ex-1',
      authorHandle: '@ana_terra',
      authorName: 'Ana Terra (EXEMPLO)',
      origin: 'praca',
      originLabel: 'EXEMPLO • Da Praça',
      title: 'EXEMPLO: Horta comunitária na escola',
      body: 'Registro de exemplo 1 para testar agrupamento de 3+ postagens seguidas.',
      createdAt: '2026-12-03T15:00:00Z'
    },
    {
      id: 'ex-2',
      authorHandle: '@ana_terra',
      authorName: 'Ana Terra (EXEMPLO)',
      origin: 'praca',
      originLabel: 'EXEMPLO • Da Praça',
      title: 'EXEMPLO: Sementes crioulas de milho',
      body: 'Registro de exemplo 2 da mesma pessoa em sequência.',
      createdAt: '2026-12-03T14:30:00Z'
    },
    {
      id: 'ex-3',
      authorHandle: '@ana_terra',
      authorName: 'Ana Terra (EXEMPLO)',
      origin: 'praca',
      originLabel: 'EXEMPLO • Da Praça',
      title: 'EXEMPLO: Mutirão de sábado',
      body: 'Registro de exemplo 3 da mesma pessoa em sequência.',
      createdAt: '2026-12-03T14:00:00Z'
    },
    {
      id: 'ex-4',
      authorHandle: '@carlos_rio',
      authorName: 'Carlos Rio (EXEMPLO)',
      origin: 'praca',
      originLabel: 'EXEMPLO • Da Praça',
      title: 'EXEMPLO: Qualidade da água na bacia',
      body: 'Postagem individual mais antiga para validar a ordem cronológica.',
      createdAt: '2026-12-03T11:00:00Z'
    }
  ];

  async function fetchJson(path, fallback) {
    try {
      const res = await fetch(path, { cache: 'no-cache' });
      if (!res.ok) return fallback;
      return await res.json();
    } catch (_) {
      return fallback;
    }
  }

  function applyTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(STORAGE.THEME, next);
    document.getElementById('icon-moon')?.classList.toggle('hidden', next === 'dark');
    document.getElementById('icon-sun')?.classList.toggle('hidden', next !== 'dark');
    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.setTheme === next);
    });
  }

  function applyFontSize(size) {
    const allowed = ['normal', 'large', 'xlarge'];
    const next = allowed.includes(size) ? size : 'normal';
    document.documentElement.setAttribute('data-font-size', next);
    localStorage.setItem(STORAGE.FONT_SIZE, next);
    document.querySelectorAll('[data-set-font]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.setFont === next);
    });
  }

  function renderChips() {
    const flags = state.config.flags || {};
    document.getElementById('chip-fediverso')?.classList.toggle('hidden', !flags.chipFediverso);
    document.getElementById('chip-seguindo')?.classList.toggle('hidden', !flags.chipSeguindo);
  }

  function renderDocuments() {
    const drawerList = document.getElementById('drawer-list');
    const docList = document.getElementById('documents-list');

    if (drawerList) {
      drawerList.innerHTML = '';
      state.documents
        .filter((doc) => doc && doc.menuTopo)
        .forEach((doc) => {
          const li = document.createElement('li');
          const a = document.createElement('a');
          a.className = 'drawer-link';
          a.href = doc.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = doc.titulo;
          li.appendChild(a);
          drawerList.appendChild(li);
        });
    }

    if (docList) {
      docList.innerHTML = '';
      state.documents.forEach((doc) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.className = 'doc-link';
        a.href = doc.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';

        const titleSpan = document.createElement('span');
        titleSpan.textContent = doc.titulo;

        const metaSpan = document.createElement('span');
        metaSpan.className = 'doc-meta';
        metaSpan.textContent = doc.versao ? `v${doc.versao}` : '';

        a.appendChild(titleSpan);
        a.appendChild(metaSpan);
        li.appendChild(a);
        docList.appendChild(li);
      });
    }
  }

  function createPostCard(post) {
    const card = document.createElement('article');
    card.className = 'saber-card';

    const meta = document.createElement('div');
    meta.className = 'saber-meta';

    const author = document.createElement('span');
    const dateText = post.createdAt ? new Date(post.createdAt).toLocaleString('pt-BR') : '';
    author.textContent = `${post.authorName || post.authorHandle || 'Colaborador(a)'}${dateText ? ' • ' + dateText : ''}`;

    const origin = document.createElement('span');
    origin.className = 'saber-origin';
    origin.textContent = post.originLabel || 'Da Praça';

    meta.appendChild(author);
    meta.appendChild(origin);
    card.appendChild(meta);

    if (post.title) {
      const h2 = document.createElement('h2');
      h2.className = 'saber-title';
      h2.textContent = post.title;
      card.appendChild(h2);
    }

    const body = document.createElement('p');
    body.className = 'saber-body';
    body.textContent = post.body || '';
    card.appendChild(body);

    return card;
  }

  function renderFeed() {
    const feed = document.getElementById('saberes-feed');
    if (!feed) return;

    const sourcePosts = state.isDev && state.posts.length === 0 ? DEV_SAMPLE_POSTS : state.posts;
    document.getElementById('dev-banner')?.classList.toggle('hidden', !(state.isDev && state.posts.length === 0));

    const q = state.query.trim().toLowerCase();
    const filtered = sortPostsByDateDesc(sourcePosts).filter((p) => {
      if (state.filter === 'praca' && p.origin && p.origin !== 'praca') return false;
      if (!q) return true;
      return `${p.title || ''} ${p.body || ''} ${p.authorName || ''} ${p.authorHandle || ''}`.toLowerCase().includes(q);
    });

    feed.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <h2>Praça pronta para começar</h2>
        <p>Ainda não há saberes publicados por aqui.</p>
        <p>Quando as pessoas colaboradoras publicarem, tudo aparecerá em <strong>ordem do tempo</strong>, sem algoritmo.</p>
      `;
      feed.appendChild(empty);
      return;
    }

    const blocks = groupConsecutivePosts(filtered);
    blocks.forEach((block) => {
      if (block.type === 'single') {
        feed.appendChild(createPostCard(block.post));
        return;
      }

      const wrapper = document.createElement('div');
      wrapper.appendChild(createPostCard(block.lead));

      const restContainer = document.createElement('div');
      restContainer.className = 'saberes-feed hidden';
      block.rest.forEach((p) => restContainer.appendChild(createPostCard(p)));

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'saber-group-toggle';
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.textContent = `mais ${block.rest.length} posts de ${block.authorHandle}`;

      toggleBtn.addEventListener('click', () => {
        const expanded = restContainer.classList.toggle('hidden') === false;
        toggleBtn.setAttribute('aria-expanded', String(expanded));
        toggleBtn.textContent = expanded
          ? `ocultar posts extras de ${block.authorHandle}`
          : `mais ${block.rest.length} posts de ${block.authorHandle}`;
      });

      wrapper.appendChild(toggleBtn);
      wrapper.appendChild(restContainer);
      feed.appendChild(wrapper);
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

  function showNotice(title, message) {
    const t = document.getElementById('notice-title');
    const b = document.getElementById('notice-body');
    if (t) t.textContent = title;
    if (b) b.textContent = message;
    openModal('modal-notice');
  }

  function switchView(viewName) {
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('hidden', sec.id !== `view-${viewName}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
  }

  async function refreshData() {
    const [config, docs, posts] = await Promise.all([
      fetchJson('data/config.json', state.config),
      fetchJson('data/documentos.json', []),
      fetchJson('data/posts.json', [])
    ]);
    state.config = config || state.config;
    state.documents = Array.isArray(docs) ? docs : [];
    state.posts = Array.isArray(posts) ? posts : [];
    renderChips();
    renderDocuments();
    renderFeed();
  }

  function setupPullToRefresh() {
    let startY = 0;
    let pulling = false;
    const indicator = document.getElementById('ptr-indicator');
    const ptrText = document.getElementById('ptr-text');

    window.addEventListener('touchstart', (e) => {
      if (window.scrollY === 0 && e.touches.length === 1) {
        startY = e.touches[0].clientY;
        pulling = true;
      }
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (!pulling || !indicator || !ptrText) return;
      const delta = e.touches[0].clientY - startY;
      if (delta > 50) {
        indicator.classList.remove('hidden');
        ptrText.textContent = 'Solte para atualizar';
      }
    }, { passive: true });

    window.addEventListener('touchend', async () => {
      if (!pulling) return;
      pulling = false;
      if (indicator && !indicator.classList.contains('hidden')) {
        if (ptrText) ptrText.textContent = 'Atualizando...';
        await refreshData();
        setTimeout(() => indicator.classList.add('hidden'), 400);
      }
    });
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    applyTheme(localStorage.getItem(STORAGE.THEME) || 'light');
    applyFontSize(localStorage.getItem(STORAGE.FONT_SIZE) || 'normal');
    await refreshData();
    setupPullToRefresh();
    registerSW();

    document.getElementById('btn-theme')?.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme));
    });

    document.querySelectorAll('[data-set-font]').forEach((btn) => {
      btn.addEventListener('click', () => applyFontSize(btn.dataset.setFont));
    });

    document.getElementById('btn-topics')?.addEventListener('click', () => {
      showNotice('Assuntos (#)', 'Os filtros por hashtags dos eixos serão ativados na próxima etapa.');
    });

    document.getElementById('btn-seu-recado')?.addEventListener('click', () => {
      showNotice('Seu recado', 'Em breve: crie seu perfil para postar recados em vídeo de 24h.');
    });

    document.getElementById('btn-search')?.addEventListener('click', () => {
      const bar = document.getElementById('search-bar');
      const isHidden = bar?.classList.toggle('hidden');
      document.getElementById('btn-search')?.setAttribute('aria-expanded', String(!isHidden));
      if (!isHidden) document.getElementById('search-input')?.focus();
    });

    document.getElementById('search-input')?.addEventListener('input', (e) => {
      state.query = e.target.value;
      renderFeed();
    });

    document.getElementById('chips-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn || btn.classList.contains('hidden')) return;
      state.filter = btn.dataset.filter || 'tudo';
      document.querySelectorAll('.chip').forEach((c) => {
        const active = c === btn;
        c.classList.toggle('active', active);
        c.setAttribute('aria-selected', String(active));
      });
      renderFeed();
    });

    document.getElementById('btn-menu')?.addEventListener('click', () => {
      openModal('drawer-backdrop');
      document.getElementById('btn-menu')?.setAttribute('aria-expanded', 'true');
    });
    document.getElementById('btn-close-menu')?.addEventListener('click', () => {
      closeModal('drawer-backdrop');
      document.getElementById('btn-menu')?.setAttribute('aria-expanded', 'false');
    });
    document.getElementById('drawer-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'drawer-backdrop') {
        closeModal('drawer-backdrop');
        document.getElementById('btn-menu')?.setAttribute('aria-expanded', 'false');
      }
    });

    document.getElementById('btn-close-notice')?.addEventListener('click', () => closeModal('modal-notice'));
    document.getElementById('btn-ok-notice')?.addEventListener('click', () => closeModal('modal-notice'));
    document.getElementById('modal-notice')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-notice') closeModal('modal-notice');
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('btn-footer-transparency')?.addEventListener('click', () => {
      switchView('presenca');
      document.getElementById('transparency-section')?.focus();
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
