/* As músicas (apenas links, pastas e ordem) no backup global (ver ProjectContent, em js/base/backup.js).
   Arquivos de áudio locais e seus blobs ficam sempre de fora. */
(() => {
  const FILES_KEY = "paperdash-musica-files";
  const ORDER_KEY = "paperdash-musica-order";
  const isLink = (t) => !!(t && (t.kind === "yt-video" || t.kind === "yt-playlist"));

  function readFiles() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(FILES_KEY) || "{}"); } catch (_) {}
    return {
      folders: Array.isArray(data?.folders) ? data.folders.filter((f) => f && typeof f.id === "string" && f.id && typeof f.name === "string" && f.name) : [],
      where: data?.where && typeof data.where === "object" && !Array.isArray(data.where) ? data.where : {}
    };
  }

  function readOrder() {
    let list = null;
    try { list = JSON.parse(localStorage.getItem(ORDER_KEY) || "[]"); } catch (_) {}
    return Array.isArray(list) ? list.filter((id) => typeof id === "string" && id) : [];
  }

  function sanitizeLink(r) {
    return {
      track_id: r.track_id,
      kind: r.kind,
      name: typeof r.name === "string" ? r.name : "",
      videoId: r.videoId || null,
      playlistId: r.playlistId || null,
      url: r.url || null,
      mime: r.mime || "video/youtube",
      size: 0,
      added_at: r.added_at || ""
    };
  }

  ProjectContent.register("musica", {
    keys: ["music"],

    async collect({ library }, payload) {
      if (!library) return null;
      const tracks = DB.available ? ((await DB.getAllAudioTracks()) || []) : [];
      const links = tracks.filter((t) => isLink(t) && typeof t.track_id === "string" && t.track_id).map(sanitizeLink);
      const linkIds = new Set(links.map((t) => t.track_id));

      const { folders, where } = readFiles();
      const folderIds = new Set(folders.map((f) => f.id));
      const cleanFolders = folders.map((f) => ({
        id: f.id,
        name: f.name,
        parentId: f.parentId && folderIds.has(f.parentId) ? f.parentId : null
      }));

      const cleanWhere = {};
      for (const [trackId, folderId] of Object.entries(where)) {
        if (linkIds.has(trackId) && folderIds.has(folderId)) cleanWhere[trackId] = folderId;
      }

      const order = readOrder().filter((id) => linkIds.has(id));
      if (!links.length && !cleanFolders.length && !order.length) return null;

      payload.music = { links, folders: cleanFolders, where: cleanWhere, order };
      return "músicas";
    },

    async restore({ music: data }) {
      if (!data || typeof data !== "object") return null;

      const incomingLinks = (Array.isArray(data.links) ? data.links : [])
        .filter((t) => isLink(t) && typeof t.track_id === "string" && t.track_id)
        .map(sanitizeLink);
      const existing = DB.available
        ? new Map(((await DB.getAllAudioTracks()) || []).map((t) => [t.track_id, t]))
        : new Map();

      const addedLinks = [];
      for (const link of incomingLinks) {
        if (existing.has(link.track_id)) continue;
        if (DB.available) await DB.saveAudioTrack(link);
        existing.set(link.track_id, link);
        addedLinks.push(link);
      }

      const validLinkIds = new Set([...existing.values()].filter(isLink).map((t) => t.track_id));

      // Mescla pastas e posicionamento dos links
      const saved = readFiles();
      const knownFolderIds = new Set(saved.folders.map((f) => f.id));
      const addedFolders = [];
      for (const f of Array.isArray(data.folders) ? data.folders : []) {
        if (!f || typeof f.id !== "string" || !f.id || typeof f.name !== "string" || !f.name) continue;
        if (knownFolderIds.has(f.id)) continue;
        knownFolderIds.add(f.id);
        addedFolders.push({ id: f.id, name: f.name, parentId: f.parentId || null });
      }
      const folders = [...saved.folders, ...addedFolders].map((f) => ({
        ...f,
        parentId: f.parentId && knownFolderIds.has(f.parentId) ? f.parentId : null
      }));

      const where = { ...saved.where };
      let whereChanged = false;
      if (data.where && typeof data.where === "object" && !Array.isArray(data.where)) {
        for (const [trackId, folderId] of Object.entries(data.where)) {
          if (validLinkIds.has(trackId) && knownFolderIds.has(folderId) && !(trackId in where)) {
            where[trackId] = folderId;
            whereChanged = true;
          }
        }
      }
      if (addedFolders.length || whereChanged) {
        try { localStorage.setItem(FILES_KEY, JSON.stringify({ folders, where })); } catch (_) {}
      }

      // Mescla ordem de reprodução preservando o que já estava salvo
      const savedOrder = readOrder();
      const inSavedOrder = new Set(savedOrder);
      const nextOrder = [...savedOrder];
      let orderChanged = false;
      for (const id of Array.isArray(data.order) ? data.order : []) {
        if (typeof id !== "string" || !id || inSavedOrder.has(id)) continue;
        if (!validLinkIds.has(id) && !existing.has(id)) continue;
        inSavedOrder.add(id);
        nextOrder.push(id);
        orderChanged = true;
      }
      if (orderChanged) {
        try { localStorage.setItem(ORDER_KEY, JSON.stringify(nextOrder)); } catch (_) {}
      }

      const changed = addedLinks.length || addedFolders.length || whereChanged || orderChanged;
      if (changed) {
        const player = window.MusicPlayer;
        if (player) {
          for (const link of addedLinks) {
            if (!player.tracks.some((t) => t.track_id === link.track_id)) player.tracks.push({ ...link });
          }
          player.applySavedOrder?.();
          if (!player.currentTrackId && player.tracks.length) player.currentTrackId = player.tracks[0].track_id;
          if (player.shuffle) player.rebuildShuffledTracks?.(true);
          player.syncHeaderButton?.();
          if (player.isOpen) player.renderPopover?.();
        }
        window.MusicFiles?.sync?.();
      }

      if (addedLinks.length) return `${addedLinks.length} link(s) de música restaurado(s)`;
      if (addedFolders.length || whereChanged || orderChanged) return "Pastas e ordem das músicas restauradas";
      return null;
    }
  });
})();
