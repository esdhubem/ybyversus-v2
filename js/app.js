/**
 * YBY versus — Etapa 1 + Etapa 2
 * Praça em ordem do tempo, Supabase Auth, BioPerfil e Configurações.
 */
(function (root) {
  'use strict';

  const STORAGE = {
    THEME: 'yby_v2_theme',
    FONT_SIZE: 'yby_v2_font_size',
    HIDDEN_WORDS: 'yby_v2_hidden_words',
    FOLLOWED_HANDLES: 'yby_v2_followed_handles'
  };

  function getFollowedHandles() {
    try {
      const raw = localStorage.getItem(STORAGE.FOLLOWED_HANDLES);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch (_) {
      return new Set();
    }
  }

  function toggleFollowedHandle(handle) {
    if (!handle) return false;
    const key = handle.toLowerCase();
    const set = getFollowedHandles();
    const nowFollowing = !set.has(key);
    if (nowFollowing) set.add(key);
    else set.delete(key);
    localStorage.setItem(STORAGE.FOLLOWED_HANDLES, JSON.stringify(Array.from(set)));
    return nowFollowing;
  }

  function sortPostsByDateDesc(posts) {
    if (!Array.isArray(posts)) return [];
    return posts.slice().sort((a, b) => {
      const ta = Date.parse(a && a.createdAt ? a.createdAt : 0) || 0;
      const tb = Date.parse(b && b.createdAt ? b.createdAt : 0) || 0;
      return tb - ta;
    });
  }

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
    config: { flags: { chipFediverso: false, chipSeguindo: false }, limites: { postsPorDiaContaFediverso: 3 } },
    fediversoConfig: null,
    documents: [],
    sections: [],
    posts: [],
    dbPosts: [],
    fediversoPosts: [],
    noticiasYby: [],
    noticiasFediverso: [],
    filter: 'tudo',
    newsFilter: 'todas',
    feedLimit: 20,
    query: '',
    isDev: new URLSearchParams(window.location.search).get('dev') === '1',
    user: null,
    profile: null,
    features: new Set(),
    editingPostId: null,
    citingPost: null,
    repostingNews: null,
    activityTab: 'notifications',
    visitorPreview: false,
    reportTarget: null,
    pendingBlockPost: null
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
      state.sections.forEach((sec) => {
        if (!sec || !sec.titulo) return;
        const li = document.createElement('li');
        if (sec.url) {
          const a = document.createElement('a');
          a.className = 'drawer-link';
          a.href = sec.url;
          if (!sec.url.startsWith('#')) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
          } else {
            a.addEventListener('click', () => closeModal('drawer-backdrop'));
          }
          a.textContent = sec.titulo;
          li.appendChild(a);
        } else {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'drawer-link drawer-btn';
          const titleSpan = document.createElement('span');
          titleSpan.textContent = sec.titulo;
          const soonSpan = document.createElement('span');
          soonSpan.className = 'doc-meta';
          soonSpan.textContent = 'Em breve';
          btn.appendChild(titleSpan);
          btn.appendChild(soonSpan);
          btn.addEventListener('click', () => {
            closeModal('drawer-backdrop');
            showNotice(sec.titulo, `A seção "${sec.titulo}" será ativada nas próximas etapas.`);
          });
          li.appendChild(btn);
        }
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

  const BLOCKED_NEWS_KEY = 'yby_blocked_news_sources_v2';
  try { localStorage.removeItem('yby_blocked_news_sources_v1'); } catch (_) {}
  const NEWS_MARKER = '[yby-noticia]';

  function getBlockedNewsSources() {
    try {
      const raw = JSON.parse(localStorage.getItem(BLOCKED_NEWS_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch (_) {
      return new Set();
    }
  }

  function blockNewsSource(key) {
    if (!key) return;
    const set = getBlockedNewsSources();
    set.add(String(key).toLowerCase());
    try { localStorage.setItem(BLOCKED_NEWS_KEY, JSON.stringify([...set])); } catch (_) {}
  }

  function parseNewsAttachment(rawBody) {
    const text = String(rawBody || '');
    const idx = text.indexOf(NEWS_MARKER);
    if (idx === -1) return { cleanBody: text, newsAttachment: null };
    const cleanBody = text.slice(0, idx).trim();
    const jsonPart = text.slice(idx + NEWS_MARKER.length).trim();
    try {
      const parsed = JSON.parse(jsonPart);
      if (parsed && parsed.title) return { cleanBody, newsAttachment: parsed };
    } catch (_) {}
    return { cleanBody: text, newsAttachment: null };
  }

  function checkDailyRepostLimit() {
    if (!state.profile) return { ok: true };
    const obsUntil = state.profile.observation_until ? Date.parse(state.profile.observation_until) : 0;
    const dailyLimit = obsUntil > Date.now() ? 1 : 3;
    const todayStr = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const countToday = (state.dbPosts || []).filter((p) => {
      if (p.authorId !== state.profile.id) return false;
      const pDay = p.createdAt ? new Date(p.createdAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
      if (pDay !== todayStr) return false;
      return Boolean(p.citedPost || parseNewsAttachment(p.body).newsAttachment);
    }).length;
    if (countToday >= dailyLimit) {
      return {
        ok: false,
        error: `Limite diário de ${dailyLimit} repostagem(ns)/citação(ões) atingido.`
      };
    }
    return { ok: true };
  }

  function createPostCard(post, opts = {}) {
    const isNewsFeed = Boolean(opts && opts.isNewsFeed);
    const { cleanBody, newsAttachment } = parseNewsAttachment(post.body);
    const card = document.createElement('article');
    card.className = 'saber-card';

    // 1. Cabeçalho: avatar redondo + nome do autor + selo da origem
    const head = document.createElement('div');
    head.className = 'saber-card-head';

    const authorWrap = document.createElement('div');
    authorWrap.className = 'saber-author-wrap';

    const avatar = document.createElement('img');
    avatar.className = 'saber-author-avatar';
    avatar.src = post.authorAvatar || 'assets/logo-arara.png';
    avatar.alt = post.authorName || 'Autor';
    avatar.loading = 'lazy';
    avatar.addEventListener('error', () => { avatar.src = 'assets/logo-arara.png'; });

    const authorName = document.createElement('strong');
    authorName.className = 'saber-author-name';
    authorName.textContent = post.authorName || post.authorHandle || 'Colaborador(a)';

    authorWrap.appendChild(avatar);
    authorWrap.appendChild(authorName);
    if (post.isDbPost && post.authorHandle) {
      authorWrap.style.cursor = 'pointer';
      authorWrap.addEventListener('click', () => {
        window.location.hash = `#/u/${post.authorHandle.replace(/^@/, '')}`;
      });
    }

    const headRight = document.createElement('div');
    headRight.className = 'saber-head-right';

    const authorKey = (post.authorHandle || post.authorName || '').toLowerCase();
    if (authorKey) {
      const followingNow = getFollowedHandles().has(authorKey);
      const followPill = document.createElement('button');
      followPill.type = 'button';
      followPill.className = followingNow ? 'btn-follow-pill is-following' : 'btn-follow-pill';
      followPill.textContent = followingNow ? 'Seguindo' : 'Seguir';
      followPill.addEventListener('click', () => {
        toggleFollowedHandle(authorKey);
        renderFeed();
        renderNoticiasFeed();
      });
      headRight.appendChild(followPill);
    }

    let originEl;
    if (post.origin === 'fediverso') {
      originEl = document.createElement('span');
      originEl.className = 'saber-network-icon';
      originEl.title = post.originLabel || 'Fediverso';
      originEl.setAttribute('aria-label', post.originLabel || 'Fediverso');
      originEl.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="#6364FF" aria-hidden="true"><path d="M21.327 8.566c0-4.339-2.843-5.61-2.843-5.61C16.924 2.215 13.9 2 12.012 2h-.024c-1.888 0-4.912.215-6.472.956 0 0-2.843 1.271-2.843 5.61 0 .993-.019 2.18.049 3.466.232 4.383 1.543 8.656 6.012 9.055 2.146.19 4.108-.094 5.61-.486.077.568.106 1.096.082 1.574-.082 1.637-1.127 1.83-2.316 1.875-1.503.056-2.905-.36-2.905-.36l-.082 1.875s1.439.467 3.328.467c1.393 0 3.824-.316 4.283-3.084.234-1.42.274-3.66.274-5.228 0-1.286-.019-2.473-.049-3.466-.188-3.535-.747-7.25-6.287-7.25z"/></svg>';
    } else {
      originEl = document.createElement('span');
      originEl.className = 'saber-origin';
      originEl.textContent = post.originLabel || 'Da Praça';
    }

    headRight.appendChild(originEl);
    head.appendChild(authorWrap);
    head.appendChild(headRight);
    card.appendChild(head);

    // Conteúdo (recolhido se houver Aviso de Conteúdo CW)
    const contentWrap = document.createElement('div');

    if (isNewsFeed) {
      const compactRow = document.createElement('div');
      compactRow.className = 'news-compact-body';

      const excerptText = post.title || (cleanBody ? (cleanBody.length > 150 ? cleanBody.slice(0, 147) + '...' : cleanBody) : '');
      const linkTitle = document.createElement('button');
      linkTitle.type = 'button';
      linkTitle.className = 'saber-headline-btn news-compact-title';
      linkTitle.textContent = excerptText;
      linkTitle.addEventListener('click', () => {
        openReaderModal(post);
      });
      compactRow.appendChild(linkTitle);

      if (post.imageUrl) {
        const thumb = document.createElement('img');
        thumb.className = 'news-compact-thumb';
        thumb.src = post.imageUrl;
        thumb.alt = post.imageAlt || post.title || 'Miniatura da notícia';
        thumb.loading = 'lazy';
        thumb.addEventListener('error', () => { thumb.remove(); });
        compactRow.appendChild(thumb);
      }

      contentWrap.appendChild(compactRow);
    } else {
      if (post.videoUrl) {
        const mediaWrap = document.createElement('div');
        mediaWrap.className = 'saber-media-wrap';
        const vid = document.createElement('video');
        vid.className = 'saber-media-video';
        vid.controls = true;
        vid.playsInline = true;
        vid.preload = 'metadata';
        if (post.videoPoster) vid.poster = post.videoPoster;
        vid.src = post.videoUrl;
        mediaWrap.appendChild(vid);
        contentWrap.appendChild(mediaWrap);
      } else if (post.imageUrl && !newsAttachment) {
        const mediaWrap = document.createElement('div');
        mediaWrap.className = 'saber-media-wrap';
        const img = document.createElement('img');
        img.className = post.sensitive ? 'saber-media-img is-blurred' : 'saber-media-img';
        img.src = post.imageUrl;
        img.alt = post.imageAlt || 'Mídia da postagem';
        img.loading = 'lazy';
        mediaWrap.appendChild(img);

        if (post.sensitive) {
          const revealBtn = document.createElement('button');
          revealBtn.type = 'button';
          revealBtn.className = 'saber-sensitive-btn';
          revealBtn.textContent = 'Mídia sensível • Ver imagem';
          revealBtn.addEventListener('click', () => {
            img.classList.remove('is-blurred');
            revealBtn.remove();
          });
          mediaWrap.appendChild(revealBtn);
        }
        contentWrap.appendChild(mediaWrap);
      }

      if (post.linkUrl && !newsAttachment && root.YbySaberes) {
        const facade = root.YbySaberes.buildVideoFacade(post.linkUrl);
        if (facade) {
          contentWrap.appendChild(facade);
        } else {
          const extLink = document.createElement('a');
          extLink.className = 'saber-origin-link';
          extLink.href = post.linkUrl;
          extLink.target = '_blank';
          extLink.rel = 'noopener noreferrer';
          extLink.textContent = 'Abrir referência externa ↗';
          contentWrap.appendChild(extLink);
        }
      }

      const rawTitle = (post.title || '').trim();
      const hasDistinctTitle = Boolean(rawTitle && cleanBody && rawTitle !== cleanBody && rawTitle.length <= 120);
      if (hasDistinctTitle) {
        const subTitle = document.createElement('div');
        subTitle.className = 'saber-card-kicker';
        subTitle.textContent = rawTitle;
        subTitle.addEventListener('click', () => {
          openReaderModal({ ...post, body: cleanBody });
        });
        contentWrap.appendChild(subTitle);
      }

      let bodyText = cleanBody || rawTitle;
      if (hasDistinctTitle && bodyText.startsWith(rawTitle)) {
        bodyText = bodyText.slice(rawTitle.length).trim();
      }
      if (bodyText) {
        const bodyP = document.createElement('p');
        bodyP.className = 'saber-body-text';
        bodyP.textContent = bodyText;
        bodyP.addEventListener('click', () => {
          openReaderModal({ ...post, body: cleanBody });
        });
        contentWrap.appendChild(bodyP);
      }

      if (newsAttachment) {
        const attachCard = document.createElement('div');
        attachCard.className = 'saber-cited-card saber-news-attach';
        const info = document.createElement('div');
        info.className = 'saber-news-attach-info';
        const srcEl = document.createElement('div');
        srcEl.className = 'doc-meta';
        srcEl.textContent = newsAttachment.source || 'Notícia';
        const linkEl = document.createElement('a');
        linkEl.className = 'saber-news-attach-link';
        linkEl.href = newsAttachment.url || post.linkUrl || '#';
        linkEl.target = '_blank';
        linkEl.rel = 'noopener noreferrer';
        linkEl.textContent = newsAttachment.title;
        info.appendChild(srcEl);
        info.appendChild(linkEl);
        attachCard.appendChild(info);

        const thumbSrc = newsAttachment.image || post.imageUrl;
        if (thumbSrc) {
          const thumbEl = document.createElement('img');
          thumbEl.className = 'saber-news-attach-thumb';
          thumbEl.src = thumbSrc;
          thumbEl.alt = newsAttachment.title || 'Notícia';
          thumbEl.loading = 'lazy';
          thumbEl.addEventListener('error', () => { thumbEl.remove(); });
          attachCard.appendChild(thumbEl);
        }
        contentWrap.appendChild(attachCard);
      }
    }

    if (post.citedPost) {
      const citedBox = document.createElement('div');
      citedBox.className = post.citedPost.unavailable
        ? 'saber-cited-card saber-cited-unavailable'
        : 'saber-cited-card';
      if (post.citedPost.unavailable) {
        citedBox.textContent = 'Postagem original indisponível';
      } else {
        const cHead = document.createElement('div');
        cHead.className = 'saber-cited-head';
        const cAuthor = document.createElement('strong');
        cAuthor.textContent = `${post.citedPost.authorName} (${post.citedPost.axis})`;
        cHead.appendChild(cAuthor);
        if (state.profile && post.citedPost.authorId === state.profile.id) {
          const detachBtn = document.createElement('button');
          detachBtn.type = 'button';
          detachBtn.className = 'link-btn';
          detachBtn.textContent = 'Retirar citação';
          detachBtn.addEventListener('click', async () => {
            const sb = root.YbySupabase.getClient();
            const { error } = await sb.rpc('detach_my_citation', { p_citation_post_id: post.id });
            if (error) showNotice('Retirar citação', root.YbySaberes.translateDbError(error));
            else await loadDbPosts();
          });
          cHead.appendChild(detachBtn);
        }
        const cBody = document.createElement('p');
        const txt = post.citedPost.body || '';
        cBody.textContent = txt.length > 180 ? `${txt.slice(0, 177)}...` : txt;
        citedBox.appendChild(cHead);
        citedBox.appendChild(cBody);
      }
      contentWrap.appendChild(citedBox);
    }

    if (post.spoilerText) {
      const cwBox = document.createElement('div');
      cwBox.className = 'saber-cw-box';
      const cwLabel = document.createElement('p');
      cwLabel.className = 'saber-cw-label';
      cwLabel.textContent = `Aviso de conteúdo: ${post.spoilerText}`;
      const cwBtn = document.createElement('button');
      cwBtn.type = 'button';
      cwBtn.className = 'btn-secondary small-btn';
      cwBtn.textContent = 'Ver conteúdo';
      contentWrap.classList.add('hidden');
      cwBtn.addEventListener('click', () => {
        const shown = contentWrap.classList.toggle('hidden') === false;
        cwBtn.textContent = shown ? 'Ocultar conteúdo' : 'Ver conteúdo';
      });
      cwBox.appendChild(cwLabel);
      cwBox.appendChild(cwBtn);
      card.appendChild(cwBox);
    }

    card.appendChild(contentWrap);

    // 2. Rodapé de ícones com largura total (sem data apertando no celular)
    const foot = document.createElement('div');
    foot.className = 'saber-card-footer-row saber-card-actions-only';

    const dateSpan = document.createElement('span');
    dateSpan.className = 'doc-meta';
    const baseDate = post.createdAt ? new Date(post.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    dateSpan.textContent = post.editedAt ? `${baseDate} (editado)` : baseDate;

    const iconActions = document.createElement('div');
    iconActions.className = 'saber-icon-actions';

    const heartBtn = document.createElement('button');
    heartBtn.type = 'button';
    heartBtn.className = post.isAppreciated ? 'card-icon-btn card-heart-btn is-liked' : 'card-icon-btn card-heart-btn';
    heartBtn.title = 'Apreciar';
    heartBtn.setAttribute('aria-label', 'Apreciar');
    heartBtn.setAttribute('aria-pressed', String(Boolean(post.isAppreciated)));
    heartBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="${post.isAppreciated ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`;
    heartBtn.addEventListener('click', async () => {
      if (post.isDbPost) {
        if (!state.user) return openModal('modal-auth');
        if (!state.profile) return openProfileEditor();
        const sb = root.YbySupabase.getClient();
        const wasLiked = heartBtn.classList.contains('is-liked');
        const { error } = wasLiked
          ? await sb.from('appreciations').delete().eq('user_id', state.profile.id).eq('post_id', post.id)
          : await sb.from('appreciations').insert({ user_id: state.profile.id, post_id: post.id });
        if (error) {
          showNotice('Apreciar', root.YbySaberes.translateDbError(error));
          return;
        }
        post.isAppreciated = !wasLiked;
      }
      const liked = heartBtn.classList.toggle('is-liked');
      heartBtn.setAttribute('aria-pressed', String(liked));
      const svg = heartBtn.querySelector('svg');
      if (svg) svg.setAttribute('fill', liked ? 'currentColor' : 'none');
    });

    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'card-icon-btn';
    hideBtn.title = 'Ocultar esta postagem';
    hideBtn.setAttribute('aria-label', 'Ocultar esta postagem');
    hideBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
    hideBtn.addEventListener('click', () => card.remove());

    const commentBtn = document.createElement('button');
    commentBtn.type = 'button';
    commentBtn.className = 'card-icon-btn card-comment-btn';
    commentBtn.title = 'Comentar';
    commentBtn.setAttribute('aria-label', 'Comentar');
    commentBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = post.isSaved ? 'card-icon-btn is-saved' : 'card-icon-btn';
    saveBtn.title = 'Salvar';
    saveBtn.setAttribute('aria-label', 'Salvar');
    saveBtn.setAttribute('aria-pressed', String(Boolean(post.isSaved)));
    saveBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="${post.isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
    saveBtn.addEventListener('click', async () => {
      if (!post.isDbPost) {
        showNotice('Salvos', 'Postagens da Praça criadas no banco podem ser salvas na sua conta.');
        return;
      }
      if (!state.user) return openModal('modal-auth');
      if (!state.profile) return openProfileEditor();
      const sb = root.YbySupabase.getClient();
      const wasSaved = saveBtn.classList.contains('is-saved');
      const { error } = wasSaved
        ? await sb.from('saved_posts').delete().eq('user_id', state.profile.id).eq('post_id', post.id)
        : await sb.from('saved_posts').insert({ user_id: state.profile.id, post_id: post.id });
      if (error) {
        showNotice('Salvos', root.YbySaberes.translateDbError(error));
        return;
      }
      post.isSaved = !wasSaved;
      const saved = saveBtn.classList.toggle('is-saved');
      saveBtn.setAttribute('aria-pressed', String(saved));
      const svg = saveBtn.querySelector('svg');
      if (svg) svg.setAttribute('fill', saved ? 'currentColor' : 'none');
      loadMyActivityUI();
    });

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'card-icon-btn';
    shareBtn.title = 'Compartilhar';
    shareBtn.setAttribute('aria-label', 'Compartilhar');
    shareBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>';
    shareBtn.addEventListener('click', () => {
      const shareUrl = post.originUrl || window.location.href;
      if (navigator.share) navigator.share({ title: post.authorName, url: shareUrl }).catch(() => {});
      else if (navigator.clipboard) navigator.clipboard.writeText(shareUrl).catch(() => {});
    });

    iconActions.appendChild(heartBtn);
    const isOwnPost = Boolean(state.profile && post.authorId && post.authorId === state.profile.id);
    if (isNewsFeed || (!isOwnPost && !post.citedPost)) {
      const repostBtn = document.createElement('button');
      repostBtn.type = 'button';
      repostBtn.className = 'card-icon-btn';
      repostBtn.title = 'Repostar em Saberes e Pensamentos';
      repostBtn.setAttribute('aria-label', 'Repostar em Saberes e Pensamentos');
      repostBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';
      repostBtn.addEventListener('click', () => {
        if (!state.user) return openModal('modal-auth');
        if (!state.profile) return openProfileEditor();
        const limCheck = checkDailyRepostLimit();
        if (!limCheck.ok) {
          showNotice('Limite diário', limCheck.error);
          return;
        }
        if (post.isDbPost && post.origin === 'praca') {
          if (post.allowCitations === false || post.authorAllowCitations === false) {
            showNotice('Citar na Praça', 'A autora optou por não permitir citações nesta postagem.');
            return;
          }
          if (!canCitePraca()) {
            showNotice('Citar na Praça', 'Este recurso ainda está em testes e não foi liberado para esta conta.');
            return;
          }
          openPublishModal(null, post);
        } else {
          openPublishModal(null, null, post);
        }
      });
      iconActions.appendChild(repostBtn);
    }
    iconActions.appendChild(hideBtn);
    iconActions.appendChild(commentBtn);
    iconActions.appendChild(saveBtn);
    iconActions.appendChild(shareBtn);

    foot.appendChild(iconActions);
    card.appendChild(foot);

    // 3. Barra de comentário estilo Facebook + lista cronológica sem contador público
    const commentsListEl = document.createElement('div');
    commentsListEl.className = 'saber-comments-list hidden';

    async function refreshCommentsList() {
      if (!post.isDbPost || !root.YbySaberes) return;
      const sb = root.YbySupabase.getClient();
      const items = await root.YbySaberes.loadCommentsForPost(sb, post.id);
      commentsListEl.innerHTML = '';
      commentsListEl.classList.toggle('hidden', items.length === 0);
      items.forEach((c) => {
        const item = document.createElement('div');
        item.className = 'saber-comment-item';
        const author = c.profiles ? c.profiles.display_name : 'Colaborador(a)';
        const strong = document.createElement('strong');
        strong.textContent = author;
        const text = document.createElement('p');
        text.textContent = c.body;
        item.appendChild(strong);
        item.appendChild(text);
        if (state.profile && c.author_id === state.profile.id) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'link-btn';
          del.textContent = 'Apagar';
          del.addEventListener('click', async () => {
            await sb.from('comments').update({ deleted_at: new Date().toISOString() }).eq('id', c.id);
            refreshCommentsList();
          });
          item.appendChild(del);
        }
        commentsListEl.appendChild(item);
      });
    }

    const commentForm = document.createElement('form');
    commentForm.className = 'saber-comment-bar';
    const commentInput = document.createElement('input');
    commentInput.type = 'text';
    commentInput.placeholder = 'Escreva um comentário...';
    commentInput.setAttribute('aria-label', 'Escreva um comentário');
    commentBtn.addEventListener('click', () => {
      if (post.isDbPost) refreshCommentsList();
      commentInput.focus();
    });
    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'saber-comment-send';
    sendBtn.setAttribute('aria-label', 'Enviar comentário');
    sendBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';

    commentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.user) return openModal('modal-auth');
      if (!state.profile) return openProfileEditor();
      if (!post.isDbPost) {
        showNotice('Comentários', 'Comentários nesta lista são para postagens criadas na Praça.');
        return;
      }
      if (!canCommentSaberes()) {
        showNotice('Comentários em testes', 'O envio de comentários ainda está em liberação gradual para contas de teste.');
        return;
      }
      const bodyText = commentInput.value.trim();
      if (!bodyText) return;
      const sb = root.YbySupabase.getClient();
      const { error } = await sb.from('comments').insert({
        post_id: post.id,
        author_id: state.profile.id,
        body: bodyText
      });
      if (error) {
        showNotice('Comentários', root.YbySaberes.translateDbError(error));
        return;
      }
      commentInput.value = '';
      await refreshCommentsList();
      loadMyActivityUI();
    });

    commentForm.appendChild(commentInput);
    commentForm.appendChild(sendBtn);
    card.appendChild(commentForm);
    card.appendChild(commentsListEl);

    if (post.isDbPost && state.profile) {
      const extraActions = document.createElement('div');
      extraActions.className = 'saber-card-extra-actions';
      if (post.authorId === state.profile.id) {
        const editLimitMs = ((state.config?.limites?.minutosEdicao) || 15) * 60000;
        const canEdit = (Date.now() - Date.parse(post.createdAt)) <= editLimitMs;
        if (canEdit) {
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'link-btn';
          editBtn.textContent = 'Editar';
          editBtn.addEventListener('click', () => openPublishModal(post));
          extraActions.appendChild(editBtn);
        }
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'link-btn danger-text';
        delBtn.textContent = 'Apagar';
        delBtn.addEventListener('click', async () => {
          const sb = root.YbySupabase.getClient();
          const { error } = await sb.from('posts').update({ deleted_at: new Date().toISOString() }).eq('id', post.id);
          if (error) showNotice('Apagar postagem', root.YbySaberes.translateDbError(error));
          else {
            await loadDbPosts();
            loadMyActivityUI();
          }
        });
        extraActions.appendChild(delBtn);
      } else if (post.authorId) {
        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = 'link-btn';
        muteBtn.textContent = 'Silenciar';
        muteBtn.addEventListener('click', async () => {
          await toggleMute(post.authorId, false);
          await loadDbPosts();
        });
        extraActions.appendChild(muteBtn);
      }
      card.appendChild(extraActions);
    }

    // 4. Data e hora discretas à esquerda e Denunciar discreto à direita
    const dateRow = document.createElement('div');
    dateRow.className = 'saber-date-bottom';
    dateRow.appendChild(dateSpan);

    if (!isOwnPost) {
      const rightFooter = document.createElement('div');
      rightFooter.className = 'saber-footer-actions-right';

      const blockBtn = document.createElement('button');
      blockBtn.type = 'button';
      blockBtn.className = 'saber-report-discrete';
      blockBtn.title = 'Bloquear este perfil';
      blockBtn.setAttribute('aria-label', 'Bloquear este perfil');
      blockBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg><span>Bloquear</span>';
      blockBtn.addEventListener('click', () => {
        openBlockConfirmModal(post);
      });
      rightFooter.appendChild(blockBtn);

      const reportBtn = document.createElement('button');
      reportBtn.type = 'button';
      reportBtn.className = 'saber-report-discrete';
      reportBtn.title = 'Denunciar esta postagem';
      reportBtn.setAttribute('aria-label', 'Denunciar esta postagem');
      reportBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg><span>Denunciar</span>';
      reportBtn.addEventListener('click', () => {
        if (!state.user) return openModal('modal-auth');
        if (!state.profile) return openProfileEditor();
        const targetId = String(post.id || post.originUrl || post.authorHandle || 'post');
        openReportModal(post.citedPost ? 'citation' : 'post', targetId);
      });
      rightFooter.appendChild(reportBtn);
      dateRow.appendChild(rightFooter);
    }

    card.appendChild(dateRow);

    return card;
  }

  function getHiddenWords() {
    return (localStorage.getItem(STORAGE.HIDDEN_WORDS) || '')
      .split(',')
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean);
  }

  function renderFeed() {
    const feed = document.getElementById('saberes-feed');
    if (!feed) return;

    const combinedPosts = [...state.dbPosts, ...state.posts, ...state.fediversoPosts];
    const sourcePosts = state.isDev && combinedPosts.length === 0 ? DEV_SAMPLE_POSTS : combinedPosts;
    document.getElementById('dev-banner')?.classList.toggle('hidden', !(state.isDev && combinedPosts.length === 0));

    const q = state.query.trim().toLowerCase();
    const hiddenWords = getHiddenWords();

    const followedSet = getFollowedHandles();
    const blockedSources = getBlockedNewsSources();
    const filtered = sortPostsByDateDesc(sourcePosts).filter((p) => {
      const sourceKey = (p.authorHandle || p.authorName || '').toLowerCase();
      if (!p.isDbPost && sourceKey && blockedSources.has(sourceKey)) return false;
      if (state.filter === 'praca' && p.origin && p.origin !== 'praca') return false;
      if (state.filter === 'fediverso' && p.origin !== 'fediverso') return false;
      if (state.filter === 'seguindo') {
        const key = (p.authorHandle || p.authorName || '').toLowerCase();
        if (!followedSet.has(key)) return false;
      }
      const hay = `${p.title || ''} ${p.body || ''} ${p.authorName || ''} ${p.authorHandle || ''}`.toLowerCase();
      if (hiddenWords.some((w) => hay.includes(w))) return false;
      if (!q) return true;
      return hay.includes(q);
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

    const visibleItems = filtered.slice(0, state.feedLimit);
    const blocks = groupConsecutivePosts(visibleItems);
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

    if (filtered.length > state.feedLimit) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'btn-secondary';
      moreBtn.textContent = 'Ver mais';
      moreBtn.addEventListener('click', () => {
        state.feedLimit += 20;
        renderFeed();
      });
      feed.appendChild(moreBtn);
    }
  }

  function renderNoticiasFeed() {
    const feed = document.getElementById('noticias-feed');
    if (!feed) return;

    const blockedNews = getBlockedNewsSources();
    const combined = sortPostsByDateDesc([...state.noticiasYby, ...state.noticiasFediverso]).filter((p) => {
      const sourceKey = (p.authorHandle || p.authorName || '').toLowerCase();
      if (sourceKey && blockedNews.has(sourceKey)) return false;
      if (state.newsFilter === 'blog') return p.origin === 'blog';
      if (state.newsFilter === 'fediverso') return p.origin === 'fediverso';
      return true;
    });

    feed.innerHTML = '';
    if (combined.length === 0) {
      feed.innerHTML = '<div class="empty-state"><h2>Nenhuma notícia carregada</h2><p>Puxe para atualizar ou tente novamente em instantes.</p></div>';
      return;
    }

    combined.slice(0, 30).forEach((item) => {
      feed.appendChild(createPostCard(item, { isNewsFeed: true }));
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

  function openReaderModal(post) {
    const avatar = document.getElementById('reader-avatar');
    const author = document.getElementById('reader-author');
    const meta = document.getElementById('reader-meta');
    const media = document.getElementById('reader-media');
    const title = document.getElementById('reader-title');
    const body = document.getElementById('reader-body');
    const originLink = document.getElementById('reader-origin-link');

    if (avatar) {
      avatar.src = post.authorAvatar || 'assets/logo-arara.png';
      avatar.onerror = () => { avatar.src = 'assets/logo-arara.png'; };
    }
    if (author) author.textContent = post.authorName || post.authorHandle || 'Colaborador(a)';
    if (meta) {
      const dateStr = post.createdAt ? new Date(post.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
      meta.textContent = `${post.originLabel || 'Da Praça'}${dateStr ? ' • ' + dateStr : ''}`;
    }

    if (media) {
      media.innerHTML = '';
      if (post.videoUrl) {
        const vid = document.createElement('video');
        vid.className = 'reader-media-el';
        vid.controls = true;
        vid.playsInline = true;
        vid.preload = 'metadata';
        if (post.videoPoster) vid.poster = post.videoPoster;
        vid.src = post.videoUrl;
        media.appendChild(vid);
      } else if (post.imageUrl) {
        const img = document.createElement('img');
        img.className = 'reader-media-el';
        img.src = post.imageUrl;
        img.alt = post.imageAlt || 'Mídia da postagem';
        media.appendChild(img);
      }
    }

    if (title) {
      if (post.title) {
        title.textContent = post.title;
        title.classList.remove('hidden');
      } else {
        title.classList.add('hidden');
      }
    }

    if (body) {
      if (post.htmlBody) {
        body.innerHTML = root.YbyFediverso
          ? root.YbyFediverso.sanitizeFediverseHtml(post.htmlBody)
          : (post.body || '');
        body.querySelectorAll('a').forEach((a) => {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        });
      } else {
        body.textContent = post.body || '';
      }
    }

    if (originLink) {
      if (post.originUrl) {
        originLink.href = post.originUrl;
        originLink.classList.remove('hidden');
      } else {
        originLink.classList.add('hidden');
      }
    }

    openModal('modal-reader');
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

  function canPublishSaberes() {
    return Boolean(state.profile && (state.config?.flags?.publicarSaberes || state.features.has('publicarSaberes')));
  }

  function canCommentSaberes() {
    return Boolean(state.profile && (state.config?.flags?.comentar || state.features.has('comentar')));
  }

  function canCitePraca() {
    return Boolean(state.profile && (state.config?.flags?.citarNaPraca || state.features.has('citarNaPraca')));
  }

  function populateAxisSelect() {
    const sel = document.getElementById('pub-axis');
    if (!sel) return;
    const eixos = Array.isArray(state.config?.eixos) && state.config.eixos.length
      ? state.config.eixos
      : ['Geral'];
    sel.innerHTML = '';
    eixos.forEach((ax) => {
      const opt = document.createElement('option');
      opt.value = ax;
      opt.textContent = ax;
      sel.appendChild(opt);
    });
  }

  function openPublishModal(postToEdit, postToCite, newsToRepost) {
    if (!state.user) return openModal('modal-auth');
    if (!state.profile) return openProfileEditor();
    populateAxisSelect();

    const form = document.getElementById('form-publish-saber');
    const titleEl = document.getElementById('publish-title');
    const bodyEl = document.getElementById('pub-body');
    const citedPreview = document.getElementById('pub-cited-preview');
    const allowWrap = document.getElementById('pub-allow-citations-wrap');
    const allowEl = document.getElementById('pub-allow-citations');
    const fb = document.getElementById('publish-feedback');
    if (fb) fb.classList.add('hidden');
    form?.reset();
    if (citedPreview) {
      citedPreview.innerHTML = '';
      citedPreview.classList.add('hidden');
    }

    if (newsToRepost) {
      state.editingPostId = null;
      state.citingPost = null;
      state.repostingNews = newsToRepost;
      if (titleEl) titleEl.textContent = 'Repostar em Saberes e Pensamentos';
      if (bodyEl) bodyEl.placeholder = 'O que isto te fez pensar? (mín. 4 palavras e 40 caracteres)';
      if (allowWrap) allowWrap.classList.add('hidden');
      if (citedPreview) {
        const strong = document.createElement('strong');
        strong.textContent = newsToRepost.authorName || 'Notícia';
        const p = document.createElement('p');
        p.textContent = newsToRepost.title || newsToRepost.body || '';
        citedPreview.appendChild(strong);
        citedPreview.appendChild(p);
        citedPreview.classList.remove('hidden');
      }
      const linkInput = document.getElementById('pub-link');
      if (linkInput && newsToRepost.originUrl) linkInput.value = newsToRepost.originUrl;
    } else if (postToCite) {
      state.editingPostId = null;
      state.citingPost = postToCite;
      state.repostingNews = null;
      if (titleEl) titleEl.textContent = 'Citar na Praça';
      if (bodyEl) bodyEl.placeholder = 'O que isto te fez pensar?';
      if (allowWrap) allowWrap.classList.add('hidden');
      if (citedPreview) {
        const strong = document.createElement('strong');
        strong.textContent = `${postToCite.authorName || 'Colaborador(a)'} (${postToCite.axis || 'Da Praça'})`;
        const p = document.createElement('p');
        const txt = postToCite.body || '';
        p.textContent = txt.length > 180 ? `${txt.slice(0, 177)}...` : txt;
        citedPreview.appendChild(strong);
        citedPreview.appendChild(p);
        citedPreview.classList.remove('hidden');
      }
      if (postToCite.spoilerText) {
        document.getElementById('pub-cw').value = postToCite.spoilerText;
      }
    } else if (postToEdit) {
      state.editingPostId = postToEdit.id;
      state.citingPost = null;
      state.repostingNews = null;
      if (titleEl) titleEl.textContent = 'Editar Saber';
      if (bodyEl) bodyEl.placeholder = 'Compartilhe uma reflexão, prática ou conhecimento...';
      if (allowWrap) allowWrap.classList.toggle('hidden', Boolean(postToEdit.citedPost));
      if (allowEl) allowEl.checked = postToEdit.allowCitations !== false;
      document.getElementById('pub-body').value = postToEdit.body || '';
      document.getElementById('pub-axis').value = postToEdit.axis || 'Geral';
      document.getElementById('pub-link').value = postToEdit.linkUrl || '';
      document.getElementById('pub-cw').value = postToEdit.spoilerText || '';
      document.getElementById('pub-license').value = postToEdit.license || 'CC BY-NC-SA';
    } else {
      state.editingPostId = null;
      state.citingPost = null;
      state.repostingNews = null;
      if (titleEl) titleEl.textContent = 'Publicar em Saberes';
      if (bodyEl) bodyEl.placeholder = 'Compartilhe uma reflexão, prática ou conhecimento...';
      if (allowWrap) allowWrap.classList.remove('hidden');
      if (allowEl) allowEl.checked = true;
    }
    openModal('modal-publish-saber');
  }

  async function submitPublishForm(e) {
    e.preventDefault();
    const sb = root.YbySupabase.getClient();
    const fb = document.getElementById('publish-feedback');
    if (!sb || !state.profile) return;
    if (fb) fb.classList.add('hidden');

    const body = document.getElementById('pub-body').value.trim();
    const axis = document.getElementById('pub-axis').value;
    const linkUrl = document.getElementById('pub-link').value.trim() || null;
    const cwText = document.getElementById('pub-cw').value.trim() || null;
    const license = document.getElementById('pub-license').value;
    const allowCitations = document.getElementById('pub-allow-citations')?.checked !== false;
    const fileInput = document.getElementById('pub-image');

    if ((state.citingPost || state.repostingNews) && root.YbySaberes) {
      const limCheck = checkDailyRepostLimit();
      if (!limCheck.ok) {
        if (fb) {
          fb.textContent = limCheck.error;
          fb.classList.remove('hidden');
        }
        return;
      }
      const lim = state.config?.limites || {};
      const check = root.YbySaberes.validateCitationReflection(
        body,
        lim.minPalavrasCitacao || 4,
        lim.minCaracteresCitacao || 40
      );
      if (!check.ok) {
        if (fb) {
          fb.textContent = check.error;
          fb.classList.remove('hidden');
        }
        return;
      }
    }

    try {
      let imagePath;
      if (fileInput?.files && fileInput.files[0]) {
        const cleanBlob = await root.YbySupabase.stripExifAndCompress(fileInput.files[0]);
        const path = `${state.user.id}/post-${Date.now()}.jpg`;
        const { error: upErr } = await sb.storage.from('post-images').upload(path, cleanBlob, {
          contentType: 'image/jpeg',
          upsert: false
        });
        if (upErr) throw upErr;
        imagePath = path;
      }

      if (state.editingPostId) {
        const patch = {
          body,
          axis,
          link_url: linkUrl,
          cw_text: cwText,
          license,
          allow_citations: allowCitations,
          edited_at: new Date().toISOString()
        };
        if (imagePath) patch.image_path = imagePath;
        const { error } = await sb.from('posts').update(patch).eq('id', state.editingPostId);
        if (error) throw error;
      } else {
        let finalBody = body;
        let finalLink = linkUrl;
        let finalImage = imagePath || null;
        if (state.repostingNews) {
          const n = state.repostingNews;
          const newsUrl = finalLink || n.originUrl || '';
          const newsImg = /^https?:\/\//i.test(n.imageUrl || '') ? n.imageUrl : '';
          const meta = {
            title: n.title || (n.body ? n.body.slice(0, 140) : 'Notícia'),
            source: n.authorName || 'Notícia',
            url: newsUrl,
            image: newsImg
          };
          finalBody = `${body.trim()}\n\n${NEWS_MARKER}${JSON.stringify(meta)}`;
          finalLink = newsUrl || null;
          if (!finalImage && newsImg) finalImage = newsImg;
        }
        const payload = {
          author_id: state.profile.id,
          body: finalBody,
          image_path: finalImage,
          link_url: finalLink,
          axis,
          cw_text: cwText,
          license,
          allow_citations: (state.citingPost || state.repostingNews) ? false : allowCitations
        };
        if (state.citingPost) {
          payload.cited_post_id = state.citingPost.id;
        }
        const { error } = await sb.from('posts').insert(payload);
        if (error) throw error;
      }

      const wasNewsRepost = Boolean(state.repostingNews);
      closeModal('modal-publish-saber');
      state.editingPostId = null;
      state.citingPost = null;
      state.repostingNews = null;
      await loadDbPosts();
      await loadMyActivityUI();
      if (wasNewsRepost) {
        showNotice('Repostado!', 'Sua reflexão com a notícia foi publicada em Saberes e Pensamentos.');
      }
    } catch (err) {
      if (fb) {
        fb.textContent = root.YbySaberes ? root.YbySaberes.translateDbError(err) : (err.message || 'Erro ao publicar.');
        fb.classList.remove('hidden');
      }
    }
  }

  async function loadDbPosts() {
    const sb = root.YbySupabase.getClient();
    const sbUrl = state.config?.supabase?.url;
    if (!sb || !sbUrl || !root.YbySaberes) return;
    try {
      state.dbPosts = await root.YbySaberes.loadPracaPosts(sb, sbUrl, state.profile?.id || null);
      renderFeed();
    } catch (err) {
      console.error('Erro ao carregar saberes do Supabase:', err);
    }
  }

  async function loadMyActivityUI() {
    const card = document.getElementById('my-activity-card');
    const content = document.getElementById('activity-content');
    const sb = root.YbySupabase.getClient();
    const sbUrl = state.config?.supabase?.url;
    if (!card || !content) return;

    card.classList.toggle('hidden', !state.profile);
    if (!state.profile || !sb || !sbUrl || !root.YbySaberes) return;

    try {
      const data = await root.YbySaberes.loadMyActivityData(sb, sbUrl, state.profile.id);
      content.innerHTML = '';

      if (state.activityTab === 'notifications') {
        if (!data.notifications.length) {
          content.innerHTML = '<p class="doc-meta">Nenhuma notificação por enquanto.</p>';
          return;
        }
        data.notifications.forEach((n) => {
          const row = document.createElement('div');
          row.className = n.read_at ? 'activity-item' : 'activity-item is-unread';
          const who = n.actor ? n.actor.display_name : 'Alguém';
          const text = document.createElement('span');
          text.textContent = n.type === 'citacao'
            ? `${who} citou sua postagem na Praça.`
            : `${who} comentou na sua postagem.`;
          row.appendChild(text);
          if (!n.read_at) {
            const markBtn = document.createElement('button');
            markBtn.type = 'button';
            markBtn.className = 'link-btn';
            markBtn.textContent = 'Marcar como lida';
            markBtn.addEventListener('click', async () => {
              await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
              loadMyActivityUI();
            });
            row.appendChild(markBtn);
          }
          content.appendChild(row);
        });
      } else if (state.activityTab === 'saved') {
        if (!data.saved.length) {
          content.innerHTML = '<p class="doc-meta">Você ainda não salvou postagens.</p>';
          return;
        }
        data.saved.forEach((s) => {
          if (!s.post) return;
          const row = document.createElement('div');
          row.className = 'activity-item';
          const txt = document.createElement('span');
          txt.textContent = `${s.post.profiles?.display_name || 'Colaborador(a)'}: ${(s.post.body || '').slice(0, 90)}`;
          row.appendChild(txt);
          content.appendChild(row);
        });
      } else if (state.activityTab === 'posts') {
        if (!data.myPosts.length) {
          content.innerHTML = '<p class="doc-meta">Você ainda não publicou saberes.</p>';
          return;
        }
        for (const p of data.myPosts) {
          const row = document.createElement('div');
          row.className = 'activity-item';
          const txt = document.createElement('span');
          const { data: privCount } = await sb.rpc('get_my_post_appreciation_count', { p_post_id: p.id });
          txt.textContent = `${p.axis}: ${(p.body || '').slice(0, 75)} • Apreciações (privado): ${privCount ?? 0}`;
          row.appendChild(txt);
          content.appendChild(row);
        }
      } else if (state.activityTab === 'comments') {
        if (!data.myComments.length) {
          content.innerHTML = '<p class="doc-meta">Você ainda não comentou.</p>';
          return;
        }
        data.myComments.forEach((c) => {
          const row = document.createElement('div');
          row.className = 'activity-item';
          const txt = document.createElement('span');
          txt.textContent = c.body;
          row.appendChild(txt);
          content.appendChild(row);
        });
      }
    } catch (err) {
      console.error('Erro ao carregar Minha atividade:', err);
    }
  }

  async function syncAuthState() {
    const sb = root.YbySupabase.getClient();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    state.user = data?.session?.user || null;
    state.profile = null;
    state.features = new Set();

    if (state.user) {
      const { data: prof } = await sb
        .from('profiles')
        .select('*')
        .eq('id', state.user.id)
        .maybeSingle();
      state.profile = prof || null;
      if (root.YbySaberes) {
        state.features = await root.YbySaberes.fetchUserFeatures(sb, state.user.id);
      }
    }

    document.getElementById('btn-open-publish')?.classList.toggle('hidden', !canPublishSaberes());
    updatePresenceUI();
    try {
      await loadMutesAndBlocksUI();
      await loadAdminPanelUI();
      await loadDbPosts();
      await loadMyActivityUI();
    } catch (err) {
      console.error('Erro ao carregar painéis secundários:', err);
    }
  }

  function updatePresenceUI() {
    const citizenCard = document.getElementById('citizen-auth-card');
    const onboardingCard = document.getElementById('onboarding-card');
    const summaryCard = document.getElementById('my-profile-summary');
    const accountCard = document.getElementById('account-settings-card');
    const logoutBtn = document.getElementById('btn-logout');
    const mutesPanel = document.getElementById('mutes-blocks-panel');
    const recadoSub = document.getElementById('seu-recado-sublabel');
    const recadoAvatar = document.getElementById('seu-recado-avatar');

    citizenCard?.classList.toggle('hidden', Boolean(state.user));
    onboardingCard?.classList.toggle('hidden', !state.user || Boolean(state.profile));
    summaryCard?.classList.toggle('hidden', !state.profile);
    accountCard?.classList.toggle('hidden', !state.user);
    logoutBtn?.classList.toggle('hidden', !state.user);
    mutesPanel?.classList.toggle('hidden', !state.profile);

    if (state.user) {
      const emailEl = document.getElementById('account-email-label');
      if (emailEl) emailEl.textContent = `E-mail da conta: ${state.user.email || ''}`;
    }

    if (state.profile) {
      const avatarUrl = root.YbySupabase.getPublicAvatarUrl(state.profile.photo_path);
      const sumAvatar = document.getElementById('summary-avatar');
      const sumName = document.getElementById('summary-name');
      const sumSlug = document.getElementById('summary-slug');
      if (sumAvatar) sumAvatar.src = avatarUrl;
      if (sumName) sumName.textContent = state.profile.display_name;
      if (sumSlug) sumSlug.textContent = `@${state.profile.slug}`;
      if (recadoSub) recadoSub.textContent = 'Recados em vídeo na Etapa 4';
      if (recadoAvatar) recadoAvatar.src = avatarUrl;
    } else {
      if (recadoSub) recadoSub.textContent = 'Crie seu perfil para postar';
      if (recadoAvatar) recadoAvatar.src = 'assets/logo-arara.png';
    }
  }

  async function loadMutesAndBlocksUI() {
    const sb = root.YbySupabase.getClient();
    const mutedUl = document.getElementById('muted-profiles-list');
    const blockedUl = document.getElementById('blocked-profiles-list');
    if (!sb || !state.profile || !mutedUl || !blockedUl) return;

    const [{ data: mutes }, { data: blocks }] = await Promise.all([
      sb.from('mutes').select('muted_id, profiles!mutes_muted_id_fkey(slug, display_name)').eq('muter_id', state.profile.id),
      sb.from('blocks').select('blocked_id, profiles!blocks_blocked_id_fkey(slug, display_name)').eq('blocker_id', state.profile.id)
    ]);

    mutedUl.innerHTML = (mutes || []).length ? '' : '<li class="doc-meta">Nenhum perfil silenciado.</li>';
    (mutes || []).forEach((m) => {
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = m.profiles ? `${m.profiles.display_name} (@${m.profiles.slug})` : m.muted_id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'link-btn';
      btn.textContent = 'Desfazer';
      btn.addEventListener('click', async () => {
        await sb.from('mutes').delete().eq('muter_id', state.profile.id).eq('muted_id', m.muted_id);
        loadMutesAndBlocksUI();
      });
      li.appendChild(label);
      li.appendChild(btn);
      mutedUl.appendChild(li);
    });

    blockedUl.innerHTML = (blocks || []).length ? '' : '<li class="doc-meta">Nenhum perfil bloqueado.</li>';
    (blocks || []).forEach((b) => {
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = b.profiles ? `${b.profiles.display_name} (@${b.profiles.slug})` : b.blocked_id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'link-btn';
      btn.textContent = 'Desbloquear';
      btn.addEventListener('click', async () => {
        await sb.from('blocks').delete().eq('blocker_id', state.profile.id).eq('blocked_id', b.blocked_id);
        loadMutesAndBlocksUI();
      });
      li.appendChild(label);
      li.appendChild(btn);
      blockedUl.appendChild(li);
    });
  }

  async function loadAdminPanelUI() {
    const sb = root.YbySupabase.getClient();
    const card = document.getElementById('admin-panel-card');
    const list = document.getElementById('admin-reports-list');
    if (!card || !list) return;

    const isAdmin = Boolean(state.profile && state.profile.role === 'admin');
    card.classList.toggle('hidden', !isAdmin);
    if (!isAdmin || !sb) return;

    const { data: reports } = await sb
      .from('reports')
      .select('id, target_type, target_id, category, details, status, created_at')
      .order('created_at', { ascending: false });

    list.innerHTML = (reports || []).length ? '' : '<li class="doc-meta">Nenhuma denúncia na fila.</li>';
    (reports || []).forEach((r) => {
      const li = document.createElement('li');
      li.className = 'admin-report-item';

      const info = document.createElement('div');
      info.innerHTML = `<strong>${r.category}</strong> (${r.target_type})<br><span class="doc-meta">${r.details || 'Sem detalhes'}</span>`;

      const select = document.createElement('select');
      ['pendente', 'em_analise', 'resolvida', 'descartada'].forEach((st) => {
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = st;
        opt.selected = r.status === st;
        select.appendChild(opt);
      });
      select.addEventListener('change', async () => {
        await sb.from('reports').update({ status: select.value }).eq('id', r.id);
      });

      li.appendChild(info);
      li.appendChild(select);
      if (r.target_type === 'post' || r.target_type === 'comment' || r.target_type === 'citation') {
        const modWrap = document.createElement('div');
        modWrap.className = 'admin-mod-btns';
        [
          ['ocultar', 'Ocultar'],
          ['restaurar', 'Restaurar'],
          ['rejeitar', 'Rejeitar']
        ].forEach(([action, label]) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn-secondary small-btn';
          b.textContent = label;
          b.addEventListener('click', async () => {
            await sb.rpc('admin_moderate_target', { p_report_id: r.id, p_action: action });
            await loadAdminPanelUI();
            await loadDbPosts();
          });
          modWrap.appendChild(b);
        });
        li.appendChild(modWrap);
      }
      list.appendChild(li);
    });
  }

  async function openProfileEditor() {
    const sb = root.YbySupabase.getClient();
    if (!state.user || !sb) return;

    const nameEl = document.getElementById('prof-name');
    const slugEl = document.getElementById('prof-slug');
    const bioEl = document.getElementById('prof-bio');
    const tagsEl = document.getElementById('prof-tags');
    const linksEl = document.getElementById('prof-links');
    const termsBox = document.getElementById('terms-accept-box');
    const acceptEl = document.getElementById('prof-accept-terms');

    if (state.profile) {
      nameEl.value = state.profile.display_name || '';
      slugEl.value = state.profile.slug || '';
      bioEl.value = state.profile.bio || '';
      const allowCitEl = document.getElementById('prof-allow-citations');
      if (allowCitEl) allowCitEl.checked = state.profile.allow_citations !== false;
      tagsEl.value = (state.profile.tags || []).join(', ');
      termsBox.classList.add('hidden');
      acceptEl.required = false;

      const [{ data: links }, { data: contacts }] = await Promise.all([
        sb.from('profile_links').select('label, url').eq('profile_id', state.profile.id).order('position'),
        sb.from('profile_contacts').select('channel, value, visible').eq('profile_id', state.profile.id)
      ]);
      linksEl.value = (links || []).map((l) => `${l.label} | ${l.url}`).join('\n');
      ['whatsapp', 'telefone', 'email', 'site'].forEach((ch) => {
        const found = (contacts || []).find((c) => c.channel === ch);
        document.getElementById(`contact-${ch}`).value = found ? found.value : '';
        document.getElementById(`vis-${ch}`).checked = found ? Boolean(found.visible) : false;
      });
    } else {
      document.getElementById('form-profile-editor')?.reset();
      termsBox.classList.remove('hidden');
      acceptEl.required = true;
    }

    openModal('modal-profile-editor');
  }

  async function saveProfileForm(e) {
    e.preventDefault();
    const sb = root.YbySupabase.getClient();
    const fb = document.getElementById('editor-feedback');
    if (!sb || !state.user) return;

    fb.classList.add('hidden');

    const displayName = document.getElementById('prof-name').value.trim();
    const slug = document.getElementById('prof-slug').value.trim().toLowerCase();
    const bio = document.getElementById('prof-bio').value.trim();
    const tags = document.getElementById('prof-tags').value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 3);

    const fileInput = document.getElementById('prof-photo');
    let photoPath = state.profile ? state.profile.photo_path : null;

    try {
      if (fileInput.files && fileInput.files[0]) {
        const cleanBlob = await root.YbySupabase.stripExifAndCompress(fileInput.files[0]);
        const path = `${state.user.id}/avatar-${Date.now()}.jpg`;
        const { error: upErr } = await sb.storage.from('avatars').upload(path, cleanBlob, {
          contentType: 'image/jpeg',
          upsert: true
        });
        if (upErr) throw upErr;
        photoPath = path;
      }

      if (!state.profile) {
        const termosDoc = state.documents.find((d) => d.id === 'termos') || { versao: '1.0' };
        const { error: termErr } = await sb.from('terms_acceptances').insert({
          user_id: state.user.id,
          doc_version: termosDoc.versao || '1.0'
        });
        if (termErr) throw termErr;
      }

      const { error: profErr } = await sb.from('profiles').upsert({
        id: state.user.id,
        slug,
        display_name: displayName,
        photo_path: photoPath,
        bio,
        tags,
        allow_citations: document.getElementById('prof-allow-citations')?.checked !== false
      });
      if (profErr) throw profErr;

      // Salvar links (substitui lista própria)
      await sb.from('profile_links').delete().eq('profile_id', state.user.id);
      const parsedLinks = root.YbyBioPerfil.parseLinksText(document.getElementById('prof-links').value);
      if (parsedLinks.length > 0) {
        await sb.from('profile_links').insert(
          parsedLinks.map((l) => ({
            profile_id: state.user.id,
            label: l.label,
            url: l.url,
            position: l.position
          }))
        );
      }

      // Salvar contatos
      for (const ch of ['whatsapp', 'telefone', 'email', 'site']) {
        const val = document.getElementById(`contact-${ch}`).value.trim();
        const vis = document.getElementById(`vis-${ch}`).checked;
        if (val) {
          await sb.from('profile_contacts').upsert(
            { profile_id: state.user.id, channel: ch, value: val, visible: vis },
            { onConflict: 'profile_id,channel' }
          );
        } else {
          await sb.from('profile_contacts').delete().eq('profile_id', state.user.id).eq('channel', ch);
        }
      }

      await syncAuthState();
      closeModal('modal-profile-editor');
      window.location.hash = `#/u/${slug}`;
    } catch (err) {
      fb.textContent = err.message || 'Erro ao salvar perfil.';
      fb.classList.remove('hidden');
    }
  }

  function handleRoute() {
    const hash = window.location.hash || '';
    const match = hash.match(/^#\/u\/([a-z0-9_]{3,30})$/i);
    if (match) {
      switchView('bioperfil');
      root.YbyBioPerfil.loadBioPerfilBySlug(match[1].toLowerCase(), {
        user: state.user,
        visitorPreview: state.visitorPreview,
        openProfileEditor,
        openContactSheet,
        openReportModal,
        toggleFollow,
        toggleMute,
        toggleBlock
      });
    } else if (hash === '#noticias') {
      switchView('noticias');
      renderNoticiasFeed();
    } else if (hash === '#tempo') {
      switchView('tempo');
    } else if (hash === '#presenca') {
      switchView('presenca');
    } else {
      switchView('praca');
    }
  }

  async function toggleFollow(targetId, isFollowing, slug) {
    const sb = root.YbySupabase.getClient();
    if (!sb || !state.profile) return;
    if (isFollowing) {
      await sb.from('follows').delete().eq('follower_id', state.profile.id).eq('following_id', targetId);
    } else {
      await sb.from('follows').insert({ follower_id: state.profile.id, following_id: targetId });
    }
    handleRoute();
  }

  async function toggleMute(targetId, isMuted, slug) {
    const sb = root.YbySupabase.getClient();
    if (!sb || !state.profile) return;
    if (isMuted) {
      await sb.from('mutes').delete().eq('muter_id', state.profile.id).eq('muted_id', targetId);
    } else {
      await sb.from('mutes').insert({ muter_id: state.profile.id, muted_id: targetId });
    }
    await loadMutesAndBlocksUI();
    handleRoute();
  }

  async function toggleBlock(targetId, isBlocked, slug) {
    const sb = root.YbySupabase.getClient();
    if (!sb || !state.profile) return;
    if (isBlocked) {
      await sb.from('blocks').delete().eq('blocker_id', state.profile.id).eq('blocked_id', targetId);
    } else {
      await sb.from('blocks').insert({ blocker_id: state.profile.id, blocked_id: targetId });
    }
    await loadMutesAndBlocksUI();
    handleRoute();
  }

  function openContactSheet(contacts) {
    const list = document.getElementById('contact-sheet-list');
    if (!list) return;
    list.innerHTML = '';
    contacts.forEach((c) => {
      const a = document.createElement('a');
      a.className = 'doc-link';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      if (c.channel === 'whatsapp') a.href = `https://wa.me/${c.value.replace(/\D/g, '')}`;
      else if (c.channel === 'telefone') a.href = `tel:${c.value}`;
      else if (c.channel === 'email') a.href = `mailto:${c.value}`;
      else a.href = c.value;
      a.textContent = `${c.channel.toUpperCase()}: ${c.value}`;
      list.appendChild(a);
    });
    openModal('modal-contact-sheet');
  }

  function openReportModal(targetType, targetId) {
    state.reportTarget = { targetType, targetId };
    document.getElementById('form-report')?.reset();
    openModal('modal-report');
  }

  function openBlockConfirmModal(post) {
    state.pendingBlockPost = post || null;
    openModal('modal-block-confirm');
  }

  async function confirmPendingBlock() {
    const post = state.pendingBlockPost;
    state.pendingBlockPost = null;
    closeModal('modal-block-confirm');
    if (!post) return;
    if (post.isDbPost && post.authorId) {
      if (!state.user) return openModal('modal-auth');
      if (!state.profile) return openProfileEditor();
      await toggleBlock(post.authorId, false);
      await loadDbPosts();
    } else {
      const sourceKey = (post.authorHandle || post.authorName || '').toLowerCase();
      blockNewsSource(sourceKey);
      renderFeed();
      renderNoticiasFeed();
    }
  }

  async function exportMyData() {
    const sb = root.YbySupabase.getClient();
    if (!sb || !state.user) return;
    const uid = state.user.id;
    const [p, l, c, f, b, m, t] = await Promise.all([
      sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
      sb.from('profile_links').select('*').eq('profile_id', uid),
      sb.from('profile_contacts').select('*').eq('profile_id', uid),
      sb.from('follows').select('*').eq('follower_id', uid),
      sb.from('blocks').select('*').eq('blocker_id', uid),
      sb.from('mutes').select('*').eq('muter_id', uid),
      sb.from('terms_acceptances').select('*').eq('user_id', uid)
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      email: state.user.email,
      profile: p.data,
      links: l.data || [],
      contacts: c.data || [],
      follows: f.data || [],
      blocks: b.data || [],
      mutes: m.data || [],
      termsAcceptances: t.data || []
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `meus-dados-ybyversus-${Date.now()}.json`;
    a.click();
  }

  async function refreshData(forceFediverso) {
    const [config, docs, sections, posts, fedCfg, newsYby] = await Promise.all([
      fetchJson('data/config.json', state.config),
      fetchJson('data/documentos.json', []),
      fetchJson('data/secoes.json', []),
      fetchJson('data/posts.json', []),
      fetchJson('data/fediverso.json', null),
      fetchJson('data/noticias-yby.json', [])
    ]);
    state.config = config || state.config;
    state.documents = Array.isArray(docs) ? docs : [];
    state.sections = Array.isArray(sections) ? sections : [];
    state.posts = Array.isArray(posts) ? posts : [];
    state.fediversoConfig = fedCfg;
    state.noticiasYby = Array.isArray(newsYby) ? newsYby : [];
    renderChips();
    renderDocuments();
    renderFeed();
    renderNoticiasFeed();
    if (root.YbySupabase && root.YbySupabase.getClient()) {
      loadDbPosts();
    }

    if (root.YbyFediverso && fedCfg) {
      const maxPerDay = (state.config.limites && state.config.limites.postsPorDiaContaFediverso) || 3;
      if (state.config.flags && state.config.flags.chipFediverso) {
        root.YbyFediverso.loadPraçaFediversoPosts(fedCfg, maxPerDay, Boolean(forceFediverso))
          .then((items) => {
            state.fediversoPosts = items || [];
            renderFeed();
          })
          .catch(() => {});
      }
      root.YbyFediverso.loadNewsFediversoPosts(fedCfg, maxPerDay, Boolean(forceFediverso))
        .then((items) => {
          state.noticiasFediverso = items || [];
          renderNoticiasFeed();
        })
        .catch(() => {});
    }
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
      if (e.touches[0].clientY - startY > 50) {
        indicator.classList.remove('hidden');
        ptrText.textContent = 'Solte para atualizar';
      }
    }, { passive: true });

    window.addEventListener('touchend', async () => {
      if (!pulling) return;
      pulling = false;
      if (indicator && !indicator.classList.contains('hidden')) {
        if (ptrText) ptrText.textContent = 'Atualizando...';
        await refreshData(true);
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
    const hwInput = document.getElementById('hidden-words-input');
    if (hwInput) hwInput.value = localStorage.getItem(STORAGE.HIDDEN_WORDS) || '';

    // Registrar todos os botões IMEDIATAMENTE antes de qualquer requisição de rede
    window.addEventListener('hashchange', handleRoute);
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
      showNotice('Assuntos (#)', 'Os filtros por hashtags dos eixos serão ativados na Etapa 3.');
    });
    document.getElementById('btn-seu-recado')?.addEventListener('click', () => {
      if (!state.user) openModal('modal-auth');
      else if (!state.profile) openProfileEditor();
      else showNotice('Seu recado', 'A gravação de vídeos de 24h será ativada na Etapa 4.');
    });

    document.getElementById('btn-open-auth')?.addEventListener('click', () => openModal('modal-auth'));
    document.getElementById('btn-close-auth')?.addEventListener('click', () => closeModal('modal-auth'));
    document.getElementById('form-auth')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const sb = root.YbySupabase.getClient();
      if (!sb) return;
      const email = document.getElementById('auth-email').value.trim();
      const fb = document.getElementById('auth-feedback');
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` }
      });
      fb.textContent = error ? error.message : 'Link mágico enviado! Verifique seu e-mail.';
      fb.classList.remove('hidden');
    });

    document.getElementById('btn-open-onboarding')?.addEventListener('click', openProfileEditor);
    document.getElementById('btn-edit-my-bioperfil')?.addEventListener('click', openProfileEditor);
    document.getElementById('btn-view-my-bioperfil')?.addEventListener('click', () => {
      if (state.profile) {
        state.visitorPreview = false;
        window.location.hash = `#/u/${state.profile.slug}`;
      }
    });
    document.getElementById('btn-close-editor')?.addEventListener('click', () => closeModal('modal-profile-editor'));
    document.getElementById('form-profile-editor')?.addEventListener('submit', saveProfileForm);

    document.getElementById('btn-logout')?.addEventListener('click', async () => {
      const sb = root.YbySupabase.getClient();
      if (sb) await sb.auth.signOut();
      state.user = null;
      state.profile = null;
      updatePresenceUI();
      window.location.hash = '#praca';
    });

    document.getElementById('btn-export-my-data')?.addEventListener('click', exportMyData);
    document.getElementById('btn-delete-account-info')?.addEventListener('click', () => openModal('modal-delete-account'));
    document.getElementById('btn-close-delete')?.addEventListener('click', () => closeModal('modal-delete-account'));
    document.getElementById('btn-cancel-delete')?.addEventListener('click', () => closeModal('modal-delete-account'));

    document.getElementById('btn-save-hidden-words')?.addEventListener('click', () => {
      localStorage.setItem(STORAGE.HIDDEN_WORDS, document.getElementById('hidden-words-input').value);
      renderFeed();
      showNotice('Privacidade', 'Lista de palavras/hashtags ocultas salva neste aparelho.');
    });

    document.getElementById('btn-close-contact')?.addEventListener('click', () => closeModal('modal-contact-sheet'));
    document.getElementById('btn-close-share')?.addEventListener('click', () => closeModal('modal-share'));
    document.getElementById('btn-close-report')?.addEventListener('click', () => closeModal('modal-report'));
    document.getElementById('form-report')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const sb = root.YbySupabase.getClient();
      if (!sb || !state.profile || !state.reportTarget) return;
      const details = document.getElementById('report-details')?.value.trim() || '';
      const goodFaith = Boolean(document.getElementById('report-good-faith')?.checked);
      if (!details || !goodFaith) {
        showNotice('Denunciar', 'Escreva o motivo da denúncia e marque a confirmação de veracidade para continuar.');
        return;
      }
      const { error } = await sb.from('reports').insert({
        reporter_id: state.profile.id,
        target_type: state.reportTarget.targetType,
        target_id: state.reportTarget.targetId,
        category: document.getElementById('report-category').value,
        details
      });
      if (error) {
        showNotice('Denunciar', root.YbySaberes ? root.YbySaberes.translateDbError(error) : 'Não foi possível enviar a denúncia.');
        return;
      }
      closeModal('modal-report');
      showNotice('Denúncia enviada', 'Sua denúncia foi registrada para análise da Administração.');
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

    document.getElementById('news-chips-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.newsFilter = btn.dataset.newsFilter || 'todas';
      document.querySelectorAll('#news-chips-bar .chip').forEach((c) => {
        const active = c === btn;
        c.classList.toggle('active', active);
        c.setAttribute('aria-selected', String(active));
      });
      renderNoticiasFeed();
    });
    document.getElementById('btn-back-from-noticias')?.addEventListener('click', () => {
      window.location.hash = '#praca';
    });

    document.getElementById('btn-refresh-praca')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-refresh-praca');
      const label = btn?.querySelector('span');
      if (btn) btn.disabled = true;
      if (label) label.textContent = 'Buscando...';
      try {
        await refreshData(true);
      } finally {
        if (btn) btn.disabled = false;
        if (label) label.textContent = 'Atualizar';
      }
    });

    document.getElementById('btn-open-publish')?.addEventListener('click', () => openPublishModal(null));
    document.getElementById('btn-close-publish')?.addEventListener('click', () => closeModal('modal-publish-saber'));
    document.getElementById('modal-publish-saber')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-publish-saber') closeModal('modal-publish-saber');
    });
    document.getElementById('form-publish-saber')?.addEventListener('submit', submitPublishForm);

    document.getElementById('activity-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.activityTab = btn.dataset.activityTab || 'notifications';
      document.querySelectorAll('#activity-tabs .chip').forEach((c) => {
        c.classList.toggle('active', c === btn);
      });
      loadMyActivityUI();
    });

    document.getElementById('btn-menu')?.addEventListener('click', () => openModal('drawer-backdrop'));
    document.getElementById('btn-close-menu')?.addEventListener('click', () => closeModal('drawer-backdrop'));
    document.getElementById('drawer-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'drawer-backdrop') closeModal('drawer-backdrop');
    });

    document.getElementById('btn-close-reader')?.addEventListener('click', () => closeModal('modal-reader'));
    document.getElementById('btn-ok-reader')?.addEventListener('click', () => closeModal('modal-reader'));
    document.getElementById('modal-reader')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-reader') closeModal('modal-reader');
    });

    document.getElementById('btn-close-notice')?.addEventListener('click', () => closeModal('modal-notice'));
    document.getElementById('btn-ok-notice')?.addEventListener('click', () => closeModal('modal-notice'));
    document.getElementById('modal-notice')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-notice') closeModal('modal-notice');
    });

    document.getElementById('btn-close-block-confirm')?.addEventListener('click', () => {
      state.pendingBlockPost = null;
      closeModal('modal-block-confirm');
    });
    document.getElementById('btn-cancel-block-confirm')?.addEventListener('click', () => {
      state.pendingBlockPost = null;
      closeModal('modal-block-confirm');
    });
    document.getElementById('modal-block-confirm')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-block-confirm') {
        state.pendingBlockPost = null;
        closeModal('modal-block-confirm');
      }
    });
    document.getElementById('btn-confirm-block')?.addEventListener('click', () => {
      confirmPendingBlock();
    });

    document.getElementById('form-quick-post')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.user) return openModal('modal-auth');
      if (!state.profile) return openProfileEditor();
      const input = document.getElementById('quick-post-input');
      const body = input ? input.value.trim() : '';
      if (!body) {
        openPublishModal();
        return;
      }
      const sb = root.YbySupabase.getClient();
      if (!sb) return;
      const defaultAxis = (Array.isArray(state.config?.eixos) && state.config.eixos[0]) || 'Geral';
      const { error } = await sb.from('posts').insert({
        author_id: state.profile.id,
        body,
        image_path: null,
        link_url: null,
        axis: defaultAxis,
        cw_text: null,
        license: 'CC BY-NC-SA',
        allow_citations: true
      });
      if (error) {
        showNotice('Publicar em Saberes', root.YbySaberes ? root.YbySaberes.translateDbError(error) : 'Não foi possível publicar.');
        return;
      }
      if (input) input.value = '';
      await loadDbPosts();
      await loadMyActivityUI();
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.location.hash = `#${btn.dataset.view}`;
      });
    });
    document.getElementById('btn-footer-transparency')?.addEventListener('click', () => {
      window.location.hash = '#presenca';
      setTimeout(() => {
        const sec = document.getElementById('transparency-section');
        if (sec) {
          sec.open = true;
          sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
          sec.focus();
        }
      }, 60);
    });
    document.getElementById('btn-presenca-transparency')?.addEventListener('click', () => {
      const sec = document.getElementById('transparency-section');
      if (sec) {
        sec.open = true;
        sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
        sec.focus();
      }
    });

    // Agora sim carrega dados e sessão sem travar a interface
    try {
      await refreshData();
      root.YbySupabase.initSupabase(state.config.supabase);
      const sb = root.YbySupabase.getClient();
      if (sb) {
        sb.auth.onAuthStateChange(() => {
          syncAuthState().then(handleRoute).catch((err) => console.error(err));
        });
      }
      await syncAuthState();
    } catch (err) {
      console.error('Erro na inicialização:', err);
    }
    handleRoute();
  });
})(typeof window !== 'undefined' ? window : globalThis);
