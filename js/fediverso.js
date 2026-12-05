/**
 * YBY versus — Etapa 3: Leitura do Fediverso (Mastodon)
 * - Busca por hashtags dos eixos e perfis jornalísticos escolhidos
 * - Apenas posts originais públicos (sem boosts/respostas)
 * - Respeito a CW (spoiler_text) e mídia sensível
 * - Sanitização obrigatória com DOMPurify
 * - Limite diário por conta na entrada + cache em IndexedDB (TTL 10 min)
 */
(function (root) {
  'use strict';

  const CACHE_TTL_MS = 10 * 60 * 1000;
  const DB_NAME = 'yby_v2_fediverso_db_v2';
  const STORE_NAME = 'timelines';

  function sanitizeFediverseHtml(html, purifier) {
    const raw = String(html || '');
    const dp = purifier || root.DOMPurify;
    if (dp && typeof dp.sanitize === 'function') {
      return dp.sanitize(raw, {
        ALLOWED_TAGS: ['p', 'br', 'a', 'strong', 'em', 'b', 'i', 'ul', 'ol', 'li'],
        ALLOWED_ATTR: ['href', 'target', 'rel']
      });
    }
    return raw.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').replace(/on\w+="[^"]*"/gi, '');
  }

  function extractHost(urlOrHandle) {
    try {
      if (/^https?:\/\//i.test(urlOrHandle)) {
        return new URL(urlOrHandle).hostname.toLowerCase();
      }
      const parts = String(urlOrHandle || '').split('@').filter(Boolean);
      return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
    } catch (_) {
      return '';
    }
  }

  function filterAndNormalizeStatuses(statuses, options) {
    const opts = options || {};
    const instance = (opts.instance || 'mastodon.social').toLowerCase();
    const lang = (opts.idioma || 'pt').toLowerCase();
    const blockedInstances = new Set((opts.instanciasBloqueadas || []).map((x) => x.toLowerCase()));
    const blockedAccounts = new Set((opts.contasBloqueadas || []).map((x) => x.toLowerCase()));
    const maxPerDay = Number(opts.maxPerDay || 3);
    const originType = opts.originType || 'fediverso';
    const customLabel = opts.customLabel || '';
    const purifier = opts.purifier || null;

    const seenIds = new Set();
    const dailyCounts = new Map();
    const out = [];

    for (const s of (statuses || [])) {
      if (!s || !s.id) continue;
      if (seenIds.has(s.id)) continue;
      if (s.reblog || s.in_reply_to_id) continue;
      if (s.visibility && s.visibility !== 'public') continue;

      if (s.language && !s.language.toLowerCase().startsWith(lang)) continue;

      const acct = (s.account && s.account.acct ? s.account.acct : '').toLowerCase();
      const fullHandle = acct.includes('@') ? `@${acct}` : `@${acct}@${instance}`;
      const acctHost = extractHost(s.url || fullHandle) || instance;

      if (blockedInstances.has(instance) || blockedInstances.has(acctHost)) continue;
      if (blockedAccounts.has(acct) || blockedAccounts.has(fullHandle)) continue;

      const dayKey = (s.created_at || '').slice(0, 10) || 'unknown';
      const countKey = `${fullHandle}::${dayKey}`;
      const used = dailyCounts.get(countKey) || 0;
      if (used >= maxPerDay) continue;
      dailyCounts.set(countKey, used + 1);
      seenIds.add(s.id);

      const cleanHtml = sanitizeFediverseHtml(s.content || '', purifier)
        .replace(/<a[^>]*>\s*https?:\/\/[^<]+<\/a>/gi, '')
        .trim();
      const plainWithBreaks = cleanHtml
        .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/g, "'")
        .replace(/https?:\/\/\S+/gi, '')
        .trim();
      const paragraphs = plainWithBreaks
        .split(/\n+/)
        .map((p) => p.replace(/\s+#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const cardTitle = s.card && s.card.title ? String(s.card.title).trim() : '';
      const newsTitle = cardTitle || paragraphs[0] || '';
      const cleanBodyText = paragraphs.join(' ').trim();
      const attachments = Array.isArray(s.media_attachments) ? s.media_attachments : [];
      const media = attachments.find((m) => m && m.type === 'image' && (m.preview_url || m.url)) || null;
      const cardImage = s.card && s.card.image ? String(s.card.image).trim() : '';
      const videoMedia = attachments.find((m) => m && (m.type === 'video' || m.type === 'gifv') && m.url) || null;

      out.push({
        id: `fedi-${instance}-${s.id}`,
        uri: s.uri || s.url || '',
        authorHandle: fullHandle,
        authorName: (s.account && (s.account.display_name || s.account.username)) || fullHandle,
        authorAvatar: (s.account && (s.account.avatar_static || s.account.avatar)) || '',
        origin: originType,
        originLabel: customLabel || `Fediverso • ${instance}`,
        originUrl: (s.card && s.card.url) || s.url || '',
        spoilerText: (s.spoiler_text || '').trim(),
        sensitive: Boolean(s.sensitive),
        title: newsTitle,
        htmlBody: cleanHtml,
        body: cleanBodyText,
        imageUrl: media ? (media.preview_url || media.url) : cardImage,
        imageAlt: (media && media.description) || newsTitle || 'Mídia do Fediverso',
        videoUrl: videoMedia ? videoMedia.url : '',
        videoPoster: videoMedia ? (videoMedia.preview_url || '') : '',
        createdAt: s.created_at || new Date().toISOString()
      });
    }

    return out;
  }

  function openCacheDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function readCache(key, ignoreTtl) {
    const db = await openCacheDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => {
          const row = req.result;
          if (!row) return resolve(null);
          if (!ignoreTtl && Date.now() - row.savedAt > CACHE_TTL_MS) return resolve(null);
          resolve(row.items || null);
        };
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function writeCache(key, items) {
    const db = await openCacheDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ key, savedAt: Date.now(), items });
    } catch (_) {}
  }

  async function safeFetchJson(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.status === 429) throw new Error('Limite de requisições da instância atingido.');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function deduplicateFediverseItems(items) {
    const seenUris = new Set();
    const seenFingerprints = new Set();
    const result = [];
    for (const item of items) {
      if (!item) continue;
      const uriKey = (item.uri || item.originUrl || '').toLowerCase();
      if (uriKey && seenUris.has(uriKey)) continue;
      const fp = `${(item.authorName || '').toLowerCase()}::${(item.body || '').toLowerCase().slice(0, 80)}`;
      if (fp !== '::' && seenFingerprints.has(fp)) continue;
      if (uriKey) seenUris.add(uriKey);
      if (fp !== '::') seenFingerprints.add(fp);
      result.push(item);
    }
    return result;
  }

  async function loadPraçaFediversoPosts(fedCfg, maxPerDay, forceRefresh) {
    if (!fedCfg) return [];
    const cacheKey = 'praca_hashtags_v4';
    if (!forceRefresh) {
      const cached = await readCache(cacheKey, false);
      if (cached) return cached;
    }

    const instances = Array.isArray(fedCfg.instancias) ? fedCfg.instancias : ['mastodon.social'];
    const tags = Array.isArray(fedCfg.hashtagsPermitidas) ? fedCfg.hashtagsPermitidas.slice(0, 4) : [];
    const saberesProfiles = Array.isArray(fedCfg.perfisSaberes) ? fedCfg.perfisSaberes : [];
    const collected = [];

    const tasks = [];
    for (const inst of instances) {
      for (const tag of tags) {
        const url = `https://${inst}/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=15`;
        tasks.push(
          safeFetchJson(url)
            .then((rows) =>
              filterAndNormalizeStatuses(rows, {
                instance: inst,
                idioma: fedCfg.idioma,
                instanciasBloqueadas: fedCfg.instanciasBloqueadas,
                contasBloqueadas: fedCfg.contasBloqueadas,
                maxPerDay
              })
            )
            .catch(() => [])
        );
      }
    }

    for (const src of saberesProfiles) {
      const url = `https://${src.instance}/api/v1/accounts/${encodeURIComponent(src.accountId)}/statuses?exclude_replies=true&exclude_reblogs=true&limit=6`;
      tasks.push(
        safeFetchJson(url)
          .then((rows) =>
            filterAndNormalizeStatuses(rows, {
              instance: src.instance,
              idioma: fedCfg.idioma,
              instanciasBloqueadas: fedCfg.instanciasBloqueadas,
              contasBloqueadas: fedCfg.contasBloqueadas,
              maxPerDay
            })
          )
          .catch(() => [])
      );
    }

    const results = await Promise.all(tasks);
    results.forEach((arr) => collected.push(...arr));

    if (collected.length > 0) {
      const finalItems = deduplicateFediverseItems(collected);
      await writeCache(cacheKey, finalItems);
      return finalItems;
    }

    return (await readCache(cacheKey, true)) || [];
  }

  async function loadNewsFediversoPosts(fedCfg, maxPerDay, forceRefresh) {
    if (!fedCfg || !Array.isArray(fedCfg.perfisNoticias)) return [];
    const cacheKey = 'noticias_perfis_v4';
    if (!forceRefresh) {
      const cached = await readCache(cacheKey, false);
      if (cached) return cached;
    }

    const tasks = fedCfg.perfisNoticias.map((src) => {
      const url = `https://${src.instance}/api/v1/accounts/${encodeURIComponent(src.accountId)}/statuses?exclude_replies=true&exclude_reblogs=true&limit=8`;
      return safeFetchJson(url)
        .then((rows) =>
          filterAndNormalizeStatuses(rows, {
            instance: src.instance,
            idioma: fedCfg.idioma,
            instanciasBloqueadas: fedCfg.instanciasBloqueadas,
            contasBloqueadas: fedCfg.contasBloqueadas,
            maxPerDay,
            originType: 'fediverso',
            customLabel: `Fediverso • ${src.name}`
          })
        )
        .catch(() => []);
    });

    const results = await Promise.all(tasks);
    const merged = [];
    results.forEach((arr) => merged.push(...arr));

    if (merged.length > 0) {
      const finalMerged = deduplicateFediverseItems(merged);
      await writeCache(cacheKey, finalMerged);
      return finalMerged;
    }

    return (await readCache(cacheKey, true)) || [];
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { sanitizeFediverseHtml, filterAndNormalizeStatuses };
  }

  root.YbyFediverso = {
    sanitizeFediverseHtml,
    filterAndNormalizeStatuses,
    loadPraçaFediversoPosts,
    loadNewsFediversoPosts
  };
})(typeof window !== 'undefined' ? window : globalThis);
