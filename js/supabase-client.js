/**
 * Cliente Supabase + utilitário de compressão de imagem (remove EXIF/GPS).
 */
(function (root) {
  'use strict';

  let client = null;
  let supabaseUrl = '';

  function initSupabase(cfg) {
    if (!cfg || !cfg.url || !cfg.anonKey || !root.supabase) return null;
    supabaseUrl = cfg.url;
    client = root.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    root._ybyTest = root._ybyTest || {};
    root._ybyTest.sb = client;
    return client;
  }

  function getClient() {
    return client;
  }

  function getPublicAvatarUrl(photoPath) {
    if (!photoPath) return 'assets/logo-arara.png';
    if (/^https?:\/\//i.test(photoPath)) return photoPath;
    if (!supabaseUrl) return 'assets/logo-arara.png';
    return `${supabaseUrl}/storage/v1/object/public/avatars/${photoPath}`;
  }

  /**
   * Comprime imagem no cliente e remove metadados EXIF/GPS redesenhando em canvas.
   */
  async function stripExifAndCompress(file, maxDim = 512, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) reject(new Error('Falha ao processar imagem.'));
            else resolve(blob);
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Arquivo de imagem inválido.'));
      };
      img.src = objUrl;
    });
  }

  root.YbySupabase = {
    initSupabase,
    getClient,
    getPublicAvatarUrl,
    stripExifAndCompress
  };
})(typeof window !== 'undefined' ? window : globalThis);
