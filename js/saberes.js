/**
 * YBY versus — Etapa 4: Saberes no Supabase
 * Publicar, editar (15 min), apagar (soft delete), comentar, salvar, apreciar,
 * notificações, Minha atividade e facade de vídeo (youtube-nocookie).
 */
(function (root) {
  'use strict';

  function translateDbError(err) {
    const msg = (err && err.message) ? String(err.message) : '';
    if (msg.includes('AUTH_REQUIRED')) return 'Entre com seu e-mail para continuar.';
    if (msg.includes('FEATURE_DISABLED')) return 'Este recurso ainda está em testes e não foi liberado para esta conta.';
    if (msg.includes('PROFILE_REQUIRED')) return 'Complete seu BioPerfil antes de publicar.';
    if (msg.includes('DAILY_POST_LIMIT')) return 'Você atingiu o limite diário de postagens. Volte amanhã!';
    if (msg.includes('DAILY_COMMENT_LIMIT')) return 'Você atingiu o limite diário de comentários.';
    if (msg.includes('EDIT_WINDOW_EXPIRED')) return 'O prazo de 15 minutos para editar esta postagem já passou.';
    if (msg.includes('BLOCKED')) return 'Não é possível interagir devido a um bloqueio entre os perfis.';
    if (msg.includes('DAILY_CITATION_LIMIT')) return 'Você atingiu o limite diário de citações na Praça. Volte amanhã!';
    if (msg.includes('CITATION_ORIGIN_INVALID')) return 'Apenas postagens criadas na Praça podem ser citadas.';
    if (msg.includes('CITATION_CHAIN_FORBIDDEN')) return 'Não é possível citar outra citação.';
    if (msg.includes('CITATION_SELF_FORBIDDEN')) return 'Você não pode citar a própria postagem.';
    if (msg.includes('CITATION_DISABLED_BY_AUTHOR')) return 'A autora optou por não permitir citações nesta postagem.';
    if (msg.includes('CITATION_TOO_SHORT')) return 'A reflexão precisa ter pelo menos 4 palavras e 40 caracteres (sem contar links e emojis).';
    if (msg.includes('POST_UNAVAILABLE')) return 'Esta postagem não está mais disponível.';
    if (/row-level security/i.test(msg)) return 'Você não tem permissão para realizar esta ação.';
    return msg || 'Não foi possível concluir a ação.';
  }

  function validateCitationReflection(text, minWords, minChars) {
    const reqWords = Number(minWords) || 4;
    const reqChars = Number(minChars) || 40;
    const noUrls = String(text || '').replace(/https?:\/\/\S+/gi, ' ');
    const noEmojis = noUrls.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]+/gu, '');
    const clean = noEmojis.replace(/\s+/g, ' ').trim();
    const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
    const chars = clean.length;
    if (words < reqWords || chars < reqChars) {
      return {
        ok: false,
        words,
        chars,
        error: `Sua reflexão precisa ter pelo menos ${reqWords} palavras e ${reqChars} caracteres (sem contar links e emojis). Agora tem ${words} palavra(s) e ${chars} caractere(s).`
      };
    }
    return { ok: true, words, chars, error: '' };
  }

  function extractYouTubeId(url) {
    if (!url) return null;
    try {
      const u = new URL(url);
      if (u.hostname.includes('youtu.be')) {
        return u.pathname.replace('/', '').slice(0, 11) || null;
      }
      if (u.hostname.includes('youtube.com') || u.hostname.includes('youtube-nocookie.com')) {
        if (u.searchParams.get('v')) return u.searchParams.get('v').slice(0, 11);
        const m = u.pathname.match(/\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/);
        return m ? m[1] : null;
      }
    } catch (_) {}
    return null;
  }

  function buildVideoFacade(linkUrl) {
    const ytId = extractYouTubeId(linkUrl);
    if (!ytId) return null;

    const wrap = document.createElement('div');
    wrap.className = 'video-facade';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'video-facade-btn';
    btn.textContent = '▶ Carregar vídeo (YouTube sem rastreamento)';
    btn.addEventListener('click', () => {
      const iframe = document.createElement('iframe');
      iframe.className = 'video-facade-iframe';
      iframe.src = `https://www.youtube-nocookie.com/embed/${ytId}`;
      iframe.title = 'Reprodutor de vídeo';
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      iframe.allowFullscreen = true;
      wrap.innerHTML = '';
      wrap.appendChild(iframe);
    });

    wrap.appendChild(btn);
    return wrap;
  }

  async function fetchUserFeatures(sb, userId) {
    if (!sb || !userId) return new Set();
    const { data } = await sb
      .from('feature_access')
      .select('feature')
      .eq('user_id', userId);
    return new Set((data || []).map((r) => r.feature));
  }

  function getPostImagePublicUrl(sbUrl, imagePath) {
    if (!imagePath || !sbUrl) return '';
    if (/^https?:\/\//i.test(imagePath)) return imagePath;
    return `${sbUrl}/storage/v1/object/public/post-images/${imagePath}`;
  }

  async function loadPracaPosts(sb, sbUrl, currentUserId, cursorIso) {
    if (!sb) return [];

    let mutedIds = new Set();
    if (currentUserId) {
      const { data: mutes } = await sb.from('mutes').select('muted_id').eq('muter_id', currentUserId);
      mutedIds = new Set((mutes || []).map((m) => m.muted_id));
    }

    let query = sb
      .from('posts')
      .select('id, author_id, body, image_path, link_url, axis, cw_text, license, origin, allow_citations, cited_post_id, cited_detached_at, created_at, edited_at, profiles!posts_author_id_fkey(slug, display_name, photo_path, allow_citations)')
      .is('deleted_at', null)
      .is('hidden_at', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(20);

    if (cursorIso) {
      query = query.lt('created_at', cursorIso);
    }

    const { data, error } = await query;
    if (error || !data) return [];

    const citedIds = Array.from(
      new Set(
        data
          .filter((r) => r.cited_post_id && !r.cited_detached_at)
          .map((r) => r.cited_post_id)
      )
    );
    const citedMap = new Map();
    if (citedIds.length > 0) {
      const { data: citedRows } = await sb
        .from('posts')
        .select('id, author_id, body, axis, cw_text, created_at, profiles!posts_author_id_fkey(slug, display_name)')
        .in('id', citedIds)
        .is('deleted_at', null)
        .is('hidden_at', null);
      (citedRows || []).forEach((cr) => citedMap.set(cr.id, cr));
    }

    let savedSet = new Set();
    let appreciatedSet = new Set();
    if (currentUserId && data.length > 0) {
      const ids = data.map((p) => p.id);
      const [sRes, aRes] = await Promise.all([
        sb.from('saved_posts').select('post_id').eq('user_id', currentUserId).in('post_id', ids),
        sb.from('appreciations').select('post_id').eq('user_id', currentUserId).in('post_id', ids)
      ]);
      savedSet = new Set((sRes.data || []).map((r) => r.post_id));
      appreciatedSet = new Set((aRes.data || []).map((r) => r.post_id));
    }

    return data
      .filter((row) => !mutedIds.has(row.author_id))
      .map((row) => {
        const prof = row.profiles || {};
        return {
          id: row.id,
          authorId: row.author_id,
          authorHandle: prof.slug ? `@${prof.slug}` : '@colaborador',
          authorName: prof.display_name || 'Colaborador(a)',
          authorAvatar: root.YbySupabase ? root.YbySupabase.getPublicAvatarUrl(prof.photo_path) : 'assets/logo-arara.png',
          origin: row.origin || 'praca',
          originLabel: row.axis || 'Da Praça',
          axis: row.axis,
          license: row.license,
          body: row.body,
          imageUrl: getPostImagePublicUrl(sbUrl, row.image_path),
          imagePath: row.image_path || '',
          linkUrl: row.link_url || '',
          spoilerText: row.cw_text || '',
          allowCitations: row.allow_citations !== false,
          authorAllowCitations: prof.allow_citations !== false,
          citedPostId: row.cited_post_id || null,
          citedDetachedAt: row.cited_detached_at || null,
          citedPost: row.cited_post_id
            ? (() => {
                if (row.cited_detached_at) return { unavailable: true };
                const orig = citedMap.get(row.cited_post_id);
                if (!orig) return { unavailable: true };
                const origProf = orig.profiles || {};
                return {
                  unavailable: false,
                  id: orig.id,
                  authorId: orig.author_id,
                  authorName: origProf.display_name || 'Colaborador(a)',
                  authorHandle: origProf.slug ? `@${origProf.slug}` : '@colaborador',
                  axis: orig.axis || 'Da Praça',
                  body: orig.body || '',
                  cwText: orig.cw_text || '',
                  createdAt: orig.created_at
                };
              })()
            : null,
          createdAt: row.created_at,
          editedAt: row.edited_at || null,
          isSaved: savedSet.has(row.id),
          isAppreciated: appreciatedSet.has(row.id),
          isDbPost: true
        };
      });
  }

  async function loadCommentsForPost(sb, postId) {
    if (!sb || !postId) return [];
    const { data, error } = await sb
      .from('comments')
      .select('id, post_id, author_id, body, created_at, profiles!comments_author_id_fkey(slug, display_name)')
      .eq('post_id', postId)
      .is('deleted_at', null)
      .is('hidden_at', null)
      .order('created_at', { ascending: true });
    if (error) return [];
    return data || [];
  }

  async function loadMyActivityData(sb, sbUrl, userId) {
    if (!sb || !userId) return { saved: [], myPosts: [], myComments: [], notifications: [] };

    const [savedRes, postsRes, commentsRes, notifRes] = await Promise.all([
      sb.from('saved_posts')
        .select('created_at, posts(id, body, axis, created_at, author_id, profiles!posts_author_id_fkey(display_name, slug))')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      sb.from('posts')
        .select('id, body, axis, created_at, edited_at')
        .eq('author_id', userId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      sb.from('comments')
        .select('id, post_id, body, created_at')
        .eq('author_id', userId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      sb.from('notifications')
        .select('id, type, post_id, created_at, read_at, profiles!notifications_actor_id_fkey(display_name, slug)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30)
    ]);

    const myPosts = postsRes.data || [];
    const appreciationTotals = {};
    await Promise.all(
      myPosts.slice(0, 10).map(async (p) => {
        const { data: countVal } = await sb.rpc('get_my_post_appreciation_count', { p_post_id: p.id });
        appreciationTotals[p.id] = typeof countVal === 'number' ? countVal : 0;
      })
    );

    return {
      saved: savedRes.data || [],
      myPosts: myPosts.map((p) => ({ ...p, privateAppreciations: appreciationTotals[p.id] || 0 })),
      myComments: commentsRes.data || [],
      notifications: notifRes.data || []
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { translateDbError, extractYouTubeId, validateCitationReflection };
  }

  root.YbySaberes = {
    translateDbError,
    extractYouTubeId,
    validateCitationReflection,
    buildVideoFacade,
    fetchUserFeatures,
    loadPracaPosts,
    loadCommentsForPost,
    loadMyActivityData
  };
})(typeof window !== 'undefined' ? window : globalThis);
