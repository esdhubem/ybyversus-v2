/**
 * BioPerfil (#/u/slug): visão pública, visão própria, Contato,
 * Seguir / Silenciar / Bloquear / Denunciar, QR Code e cartão em imagem.
 */
(function (root) {
  'use strict';

  function parseLinksText(raw) {
    if (!raw) return [];
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 8)
      .map((line, idx) => {
        const parts = line.split('|');
        const label = (parts[0] || '').trim();
        const url = (parts.slice(1).join('|') || '').trim();
        return { label, url, position: idx };
      })
      .filter((item) => item.label && /^https?:\/\//i.test(item.url));
  }

  async function loadBioPerfilBySlug(slug, ctx) {
    const sb = root.YbySupabase.getClient();
    const container = document.getElementById('bioperfil-container');
    if (!container) return;

    if (!sb) {
      container.innerHTML = '<div class="info-card"><p>Conexão com o banco ainda não configurada.</p></div>';
      return;
    }

    container.innerHTML = '<div class="info-card"><p>Carregando BioPerfil...</p></div>';

    const { data: profile, error } = await sb
      .from('profiles')
      .select('id, slug, display_name, photo_path, bio, tags, role, created_at')
      .eq('slug', slug)
      .maybeSingle();

    if (error || !profile) {
      container.innerHTML = '<div class="info-card"><h2>Perfil não encontrado</h2><p>Este BioPerfil não existe ou não está visível para você.</p></div>';
      return;
    }

    const [{ data: links }, { data: contacts }] = await Promise.all([
      sb.from('profile_links').select('label, url, position').eq('profile_id', profile.id).order('position'),
      sb.from('profile_contacts').select('channel, value, visible').eq('profile_id', profile.id)
    ]);

    const visibleContacts = (contacts || []).filter((c) => c.visible);
    const isOwner = Boolean(ctx.user && ctx.user.id === profile.id);
    const viewerAsVisitor = Boolean(ctx.visitorPreview);

    let isFollowing = false;
    let isMuted = false;
    let isBlocked = false;
    if (ctx.user && !isOwner) {
      const [fRes, mRes, bRes] = await Promise.all([
        sb.from('follows').select('following_id').eq('follower_id', ctx.user.id).eq('following_id', profile.id).maybeSingle(),
        sb.from('mutes').select('muted_id').eq('muter_id', ctx.user.id).eq('muted_id', profile.id).maybeSingle(),
        sb.from('blocks').select('blocked_id').eq('blocker_id', ctx.user.id).eq('blocked_id', profile.id).maybeSingle()
      ]);
      isFollowing = Boolean(fRes.data);
      isMuted = Boolean(mRes.data);
      isBlocked = Boolean(bRes.data);
    }

    renderBioPerfilDOM(container, {
      profile,
      links: links || [],
      visibleContacts,
      isOwner,
      viewerAsVisitor,
      isFollowing,
      isMuted,
      isBlocked,
      ctx
    });
  }

  function renderBioPerfilDOM(container, data) {
    const { profile, links, visibleContacts, isOwner, viewerAsVisitor, isFollowing, isMuted, isBlocked, ctx } = data;
    container.innerHTML = '';

    const card = document.createElement('article');
    card.className = 'info-card bioperfil-card';

    const header = document.createElement('div');
    header.className = 'bioperfil-head';

    const img = document.createElement('img');
    img.className = 'bioperfil-avatar';
    img.src = root.YbySupabase.getPublicAvatarUrl(profile.photo_path);
    img.alt = profile.display_name;

    const info = document.createElement('div');
    const titleRow = document.createElement('div');
    titleRow.className = 'bioperfil-title-row';

    const h1 = document.createElement('h1');
    h1.textContent = profile.display_name;
    titleRow.appendChild(h1);

    if (profile.role === 'admin') {
      const badge = document.createElement('span');
      badge.className = 'badge-admin';
      badge.textContent = 'Administração';
      titleRow.appendChild(badge);
    }

    const slugP = document.createElement('p');
    slugP.className = 'doc-meta';
    slugP.textContent = `@${profile.slug}`;

    info.appendChild(titleRow);
    info.appendChild(slugP);
    header.appendChild(img);
    header.appendChild(info);
    card.appendChild(header);

    if (profile.bio) {
      const bioP = document.createElement('p');
      bioP.className = 'bioperfil-bio';
      bioP.textContent = profile.bio;
      card.appendChild(bioP);
    }

    if (Array.isArray(profile.tags) && profile.tags.length > 0) {
      const tagsWrap = document.createElement('div');
      tagsWrap.className = 'tags-row';
      profile.tags.slice(0, 3).forEach((t) => {
        const span = document.createElement('span');
        span.className = 'tag-pill';
        span.textContent = t;
        tagsWrap.appendChild(span);
      });
      card.appendChild(tagsWrap);
    }

    // Ações públicas ou próprias
    const actions = document.createElement('div');
    actions.className = 'bioperfil-actions';

    if (isOwner && !viewerAsVisitor) {
      const topRow = document.createElement('div');
      topRow.className = 'btn-row';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-primary';
      editBtn.textContent = 'Editar perfil';
      editBtn.addEventListener('click', () => ctx.openProfileEditor());

      const cfgBtn = document.createElement('button');
      cfgBtn.type = 'button';
      cfgBtn.className = 'btn-secondary';
      cfgBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;margin-right:6px"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>Configurações';
      cfgBtn.addEventListener('click', () => {
        window.location.hash = '#presenca';
      });

      topRow.appendChild(editBtn);
      topRow.appendChild(cfgBtn);
      actions.appendChild(topRow);

      const visitorBtn = document.createElement('button');
      visitorBtn.type = 'button';
      visitorBtn.className = 'btn-secondary';
      visitorBtn.textContent = 'Ver como visitante';
      visitorBtn.addEventListener('click', () => {
        ctx.visitorPreview = true;
        loadBioPerfilBySlug(profile.slug, ctx);
      });
      actions.appendChild(visitorBtn);
    } else {
      if (isOwner && viewerAsVisitor) {
        const backOwnBtn = document.createElement('button');
        backOwnBtn.type = 'button';
        backOwnBtn.className = 'btn-secondary';
        backOwnBtn.textContent = 'Voltar à minha visão';
        backOwnBtn.addEventListener('click', () => {
          ctx.visitorPreview = false;
          loadBioPerfilBySlug(profile.slug, ctx);
        });
        actions.appendChild(backOwnBtn);
      } else if (ctx.user) {
        const followBtn = document.createElement('button');
        followBtn.type = 'button';
        followBtn.className = isFollowing ? 'btn-secondary' : 'btn-primary';
        followBtn.textContent = isFollowing ? 'Seguindo' : 'Seguir';
        followBtn.addEventListener('click', () => ctx.toggleFollow(profile.id, isFollowing, profile.slug));
        actions.appendChild(followBtn);
      }

      if (visibleContacts.length > 0) {
        const contactBtn = document.createElement('button');
        contactBtn.type = 'button';
        contactBtn.className = 'btn-secondary';
        contactBtn.textContent = 'Contato';
        contactBtn.addEventListener('click', () => ctx.openContactSheet(visibleContacts));
        actions.appendChild(contactBtn);
      }
    }

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'btn-secondary';
    shareBtn.textContent = 'Compartilhar';
    shareBtn.addEventListener('click', () => openShareModal(profile));
    actions.appendChild(shareBtn);

    card.appendChild(actions);

    if (ctx.user && !isOwner) {
      const modRow = document.createElement('div');
      modRow.className = 'mod-actions-row';

      const muteBtn = document.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = 'link-btn';
      muteBtn.textContent = isMuted ? 'Remover silêncio' : 'Silenciar';
      muteBtn.addEventListener('click', () => ctx.toggleMute(profile.id, isMuted, profile.slug));

      const blockBtn = document.createElement('button');
      blockBtn.type = 'button';
      blockBtn.className = 'link-btn';
      blockBtn.textContent = isBlocked ? 'Desbloquear' : 'Bloquear';
      blockBtn.addEventListener('click', () => ctx.toggleBlock(profile.id, isBlocked, profile.slug));

      const reportBtn = document.createElement('button');
      reportBtn.type = 'button';
      reportBtn.className = 'link-btn';
      reportBtn.textContent = 'Denunciar';
      reportBtn.addEventListener('click', () => ctx.openReportModal('profile', profile.id));

      modRow.appendChild(muteBtn);
      modRow.appendChild(blockBtn);
      modRow.appendChild(reportBtn);
      card.appendChild(modRow);
    }

    container.appendChild(card);

    // Links (até 8, sem selo verificado por enquanto)
    if (links.length > 0) {
      const linksCard = document.createElement('section');
      linksCard.className = 'settings-card';
      linksCard.innerHTML = '<h3>Links</h3>';
      const ul = document.createElement('ul');
      ul.className = 'doc-list';
      links.slice(0, 8).forEach((l) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.className = 'doc-link';
        a.href = l.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = l.label;
        li.appendChild(a);
        ul.appendChild(li);
      });
      linksCard.appendChild(ul);
      container.appendChild(linksCard);
    }

    // Saberes fixados (em breve)
    const pinnedCard = document.createElement('section');
    pinnedCard.className = 'settings-card';
    pinnedCard.innerHTML = '<h3>Saberes fixados</h3><p>Em breve: até 6 saberes escolhidos para ficar em destaque.</p>';
    container.appendChild(pinnedCard);

    // Meu painel (só eu vejo) - esqueleto Etapa 2
    if (isOwner && !viewerAsVisitor) {
      const panel = document.createElement('section');
      panel.className = 'settings-card';
      panel.innerHTML = `
        <h3>Meu painel (só eu vejo)</h3>
        <p>Estes números são só seus. Não afetam alcance e não existe impulsionamento.</p>
        <span class="badge-soon">Métricas reais na Etapa 4</span>
      `;
      container.appendChild(panel);
    }
  }

  function openShareModal(profile) {
    const shareUrl = `${window.location.origin}${window.location.pathname}#/u/${profile.slug}`;
    if (navigator.share) {
      navigator.share({ title: `${profile.display_name} • YBY versus`, url: shareUrl }).catch(() => {});
    }

    const qrBox = document.getElementById('qr-container');
    if (qrBox && typeof root.qrcode === 'function') {
      qrBox.innerHTML = '';
      const qr = root.qrcode(0, 'M');
      qr.addData(shareUrl);
      qr.make();
      qrBox.innerHTML = qr.createSvgTag(4, 2);
    }

    const copyBtn = document.getElementById('btn-copy-biolink');
    if (copyBtn) {
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(shareUrl);
          copyBtn.textContent = 'Link copiado!';
          setTimeout(() => { copyBtn.textContent = 'Copiar link do BioPerfil'; }, 1500);
        } catch (_) {}
      };
    }

    const cardBtn = document.getElementById('btn-download-card');
    if (cardBtn) {
      cardBtn.onclick = () => downloadProfileCard(profile, shareUrl);
    }

    const modal = document.getElementById('modal-share');
    if (modal) {
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
    }
  }

  function downloadProfileCard(profile, shareUrl) {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, 720, 400);
    ctx.strokeStyle = '#047857';
    ctx.lineWidth = 8;
    ctx.strokeRect(16, 16, 688, 368);

    ctx.fillStyle = '#047857';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('YBY versus • BioPerfil', 48, 72);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(profile.display_name || '', 48, 140);

    ctx.fillStyle = '#9a4706';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`@${profile.slug}`, 48, 178);

    ctx.fillStyle = '#475569';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText((profile.bio || '').slice(0, 70), 48, 232);

    ctx.fillStyle = '#065f46';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(shareUrl, 48, 336);

    const a = document.createElement('a');
    a.download = `bioperfil-${profile.slug}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseLinksText };
  }

  root.YbyBioPerfil = {
    parseLinksText,
    loadBioPerfilBySlug
  };
})(typeof window !== 'undefined' ? window : globalThis);
