(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const AUDIOUS_BASE = 'https://api.audius.co/v1';
  const API_KEY_STORAGE = 'musicJournal.audiusApiKey';
  const STATE_STORAGE = 'musicJournal.state.v1';
  const audio = $('#audioPlayer');

  // Exact Spotify tracks users have asked to find. These entries use the
  // canonical title and performing artist, never the website's brand name.
  const knownSpotifyTracks = [
    {
      id: 'spotify-5V02ItrZKBi8aGjKrKJpFa',
      spotifyId: '5V02ItrZKBi8aGjKrKJpFa',
      title: 'Strawberry Champagne',
      artist: 'Dept',
      duration: 182,
      source: 'Spotify',
      provider: 'spotify',
      spotifyUrl: 'https://open.spotify.com/track/5V02ItrZKBi8aGjKrKJpFa',
      permalink: 'https://open.spotify.com/track/5V02ItrZKBi8aGjKrKJpFa',
      external: true,
      streamUrl: '',
      artwork: ''
    },
    {
      id: 'spotify-5mtTAScDytxMMqZj14NmlN',
      spotifyId: '5mtTAScDytxMMqZj14NmlN',
      title: 'love.',
      artist: 'wave to earth',
      duration: 307,
      source: 'Spotify',
      provider: 'spotify',
      spotifyUrl: 'https://open.spotify.com/track/5mtTAScDytxMMqZj14NmlN',
      permalink: 'https://open.spotify.com/track/5mtTAScDytxMMqZj14NmlN',
      external: true,
      streamUrl: '',
      artwork: ''
    }
  ];
  const spotifyTrackById = new Map(knownSpotifyTracks.map(track => [track.spotifyId, track]));
  const placeholderArtists = /^(arif project|spotify nayaka|unknown artist|artist)$/i;

  function repairTrackMetadata(input) {
    if (!input || typeof input !== 'object') return input;
    const track = { ...input };
    const spotifyUrl = track.spotifyUrl || track.permalink || '';
    const spotifyId = String(track.id || '').replace(/^spotify-/, '')
      || (spotifyUrl.match(/\/track\/([A-Za-z0-9]+)/) || [])[1] || '';
    const known = spotifyTrackById.get(spotifyId);
    if (known) return { ...track, ...known, artwork: track.artwork || known.artwork };

    const combined = String(track.title || '').match(/^(.*?)\s*[–—-]\s*(wave to earth|dept)$/i);
    if (combined && placeholderArtists.test(String(track.artist || ''))) {
      track.title = combined[1].trim();
      track.artist = /^dept$/i.test(combined[2]) ? 'Dept' : 'wave to earth';
    } else if (placeholderArtists.test(String(track.artist || ''))) {
      const lowerTitle = String(track.title || '').toLowerCase();
      if (lowerTitle.includes('strawberry champagne')) {
        track.title = 'Strawberry Champagne';
        track.artist = 'Dept';
      } else if (lowerTitle === 'love.' || lowerTitle.startsWith('love. ')) {
        track.title = 'love.';
        track.artist = 'wave to earth';
      } else {
        track.artist = 'Unknown artist';
      }
    }
    return track;
  }

  function repairTrackList(list) {
    return Array.isArray(list) ? list.map(repairTrackMetadata).filter(Boolean) : [];
  }

  function findKnownSpotifyTrack(query) {
    const q = cleanMatchText(query);
    const stopWords = new Set(['the', 'a', 'an', 'song', 'lagu', 'by', 'from', 'dari', 'oleh']);
    const terms = q.split(/\s+/).filter(term => term && !stopWords.has(term));
    if (!terms.length) return null;
    return knownSpotifyTracks.find(track => {
      const haystack = cleanMatchText(`${track.title} ${track.artist}`);
      return terms.every(term => haystack.includes(term));
    }) || null;
  }

  async function addSpotifyArtwork(track) {
    try {
      const response = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(track.spotifyUrl)}`);
      if (!response.ok) return track;
      const data = await response.json();
      return { ...track, artwork: data.thumbnail_url || track.artwork || '' };
    } catch {
      return track;
    }
  }

  const defaultPlaylists = [
    { id: 'late-night', name: 'Late Night Thoughts', description: 'a playlist for overthinkers', tracks: [] },
    { id: 'dreamy-days', name: 'Dreamy Days', description: 'soft songs for a better tomorrow', tracks: [] },
    { id: 'indie-forever', name: 'Indie Forever', description: 'because indie never dies', tracks: [] },
    { id: 'you-and-me', name: 'You & Me', description: 'our favorite songs ♡', tracks: [] }
  ];

  const visualScenes = [
    { ghost: 'let it drift', main: 'somewhere', tail: 'between the notes.', top: 'somewhere somewhere somewhere somewhere', bottom: 'a little longer · a little longer ·', stamp: 'A MOMENT<br>TO KEEP' },
    { ghost: 'we could stay', main: 'a little', tail: 'longer than this.', top: 'stay stay stay stay stay stay', bottom: 'softly · slowly · endlessly ·', stamp: 'SOUND STUDY<br>NO. 002' },
    { ghost: 'when the world', main: 'slows', tail: 'down around us.', top: 'slow down slow down slow down', bottom: 'time can wait · time can wait ·', stamp: 'TAKE YOUR<br>TIME' },
    { ghost: 'some feelings', main: 'remain', tail: 'without a name.', top: 'remain remain remain remain', bottom: 'in between · in between ·', stamp: 'A VISUAL<br>POEM' },
    { ghost: 'close your eyes', main: 'feel', tail: 'more than words.', top: 'feel it feel it feel it feel it', bottom: 'more than words · more than words ·', stamp: 'MADE OF<br>MOVEMENT' }
  ];

  let state = loadState();
  let currentTrack = null;
  let queue = [];
  let queueIndex = -1;
  let searchTimer = null;
  let toastTimer = null;
  let activeLyrics = [];
  const lyricsRequests = new Map();
  const lyricsMisses = new Set();
  let lyricLineIndex = -1;
  let repeatOne = false;
  let shuffle = false;
  let spotifyIframeApi = null;
  let spotifyController = null;
  let spotifyTrackWaiting = null;
  let spotifyScriptRequested = false;
  let spotifyFallbackTimer = null;
  let spotifyEmbedReady = false;
  let spotifyFallbackActive = false;
  let spotifyPosition = 0;
  let spotifyDuration = 0;
  let spotifyIsPaused = true;

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STATE_STORAGE) || '{}');
      const playlists = Array.isArray(parsed.playlists) && parsed.playlists.length
        ? parsed.playlists.map(playlist => ({ ...playlist, tracks: repairTrackList(playlist.tracks) }))
        : structuredClone(defaultPlaylists);
      return {
        playlists,
        liked: repairTrackList(parsed.liked),
        recent: repairTrackList(parsed.recent),
        lyricsByTrack: parsed.lyricsByTrack && typeof parsed.lyricsByTrack === 'object' ? parsed.lyricsByTrack : {}
      };
    } catch {
      return { playlists: structuredClone(defaultPlaylists), liked: [], recent: [], lyricsByTrack: {} };
    }
  }

  function saveState() {
    try { localStorage.setItem(STATE_STORAGE, JSON.stringify(state)); } catch { showToast('Browser storage is full.'); }
  }

  function getApiKey() {
    return localStorage.getItem(API_KEY_STORAGE) || '';
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2700);
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function normalizeTrack(track) {
    const artwork = track.artwork?.['480x480'] || track.artwork?.['150x150'] || track.artwork?.['1000x1000'] || '';
    const artist = track.user?.name || track.artist || 'Unknown artist';
    return {
      id: String(track.id || track.track_id || ''),
      title: track.title || 'Untitled track',
      artist,
      artwork,
      duration: Number(track.duration) || 0,
      permalink: track.permalink ? (track.permalink.startsWith('http') ? track.permalink : `https://audius.co${track.permalink}`) : 'https://audius.co',
      source: 'Audius',
      streamUrl: `${AUDIOUS_BASE}/tracks/${encodeURIComponent(track.id || track.track_id)}/stream?app_name=MusicJournal`,
      license: track.license || '',
      external: false
    };
  }

  async function audiusFetch(path) {
    const headers = {};
    const key = getApiKey();
    if (key) headers['x-api-key'] = key;
    const response = await fetch(`${AUDIOUS_BASE}${path}`, { headers, mode: 'cors' });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('Audius needs a valid API key. Open Music settings to add one.');
      if (response.status === 429) throw new Error('The music catalogue is busy. Please try again in a moment.');
      throw new Error(`Catalogue request failed (${response.status}).`);
    }
    const payload = await response.json();
    return payload.data || [];
  }

  async function searchAudius(query) {
    const params = new URLSearchParams({ query, limit: '24' });
    const tracks = await audiusFetch(`/tracks/search?${params.toString()}`);
    return tracks.filter(track => track && (track.id || track.track_id)).map(normalizeTrack);
  }

  async function discoverAudius(query = 'chill indie') {
    try {
      const tracks = await searchAudius(query);
      if (tracks.length) renderTracks(tracks, $('#searchResults'));
      return tracks;
    } catch (error) {
      console.info('Audius discovery is not available yet:', error.message);
      return [];
    }
  }

  function artworkMarkup(track, extraClass = '') {
    if (track.artwork) return `<img class="track-art ${extraClass}" src="${escapeHtml(track.artwork)}" alt="${escapeHtml(track.title)} cover" loading="lazy" referrerpolicy="no-referrer">`;
    return `<div class="track-art ${extraClass}" aria-hidden="true"></div>`;
  }

  function renderTracks(tracks, target, options = {}) {
    if (!tracks.length) {
      target.innerHTML = `<div class="search-empty"><span class="empty-mark">✳</span><h3>No tracks found just yet.</h3><p>Try a different title, artist, or mood. If it is a popular release, use the official platform search links above.</p></div>`;
      return;
    }
    target.innerHTML = tracks.map((track, index) => `
      <article class="track-result" data-track-id="${escapeHtml(track.id)}">
        ${artworkMarkup(track)}
        <div class="track-info"><strong title="${escapeHtml(track.title)}">${escapeHtml(track.title)}</strong><small>${escapeHtml(track.artist)} · ${escapeHtml(track.source || 'Audius')}${track.permalink ? ` · <a href="${escapeHtml(track.permalink)}" target="_blank" rel="noopener">Open source ↗</a>` : ''}</small></div>
        <div class="track-actions">
          <button class="track-action primary" data-action="play" data-index="${index}" aria-label="Play ${escapeHtml(track.title)}" title="Play">▶</button>
          <button class="track-action" data-action="add" data-index="${index}" aria-label="Add ${escapeHtml(track.title)} to playlist" title="Add to playlist">＋</button>
          <button class="track-action" data-action="like" data-index="${index}" aria-label="Like ${escapeHtml(track.title)}" title="Like">♡</button>
        </div>
      </article>`).join('');
    target._tracks = tracks;
  }

  function setView(view) {
    $$('.page-view').forEach(page => {
      const active = page.dataset.page === view;
      page.hidden = !active;
      page.classList.toggle('active', active);
    });
    $$('.nav-item[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    $('#sidebar').classList.remove('open');
    if (view === 'library') renderLibrary('playlists');
    if (view === 'liked') renderLiked();
    if (view === 'search') setTimeout(() => $('#searchInput').focus(), 80);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderHomeRecent() {
    const target = $('#recentGrid');
    if (!target) return;
    const track = state.recent[0] ? repairTrackMetadata(state.recent[0]) : null;
    if (!track) {
      target.classList.add('single-track');
      target.innerHTML = `<button class="recent-card recent-real-card" data-action="find-first-song"><span class="recent-real-cover">♫</span><span class="recent-title">Your first song</span><span class="recent-subtitle">Search and play one track to begin.</span></button>`;
      return;
    }
    const cover = track.artwork
      ? `<img class="recent-real-cover" src="${escapeHtml(track.artwork)}" alt="${escapeHtml(track.title)} cover" loading="lazy">`
      : `<span class="recent-real-cover">♫</span>`;
    target.classList.add('single-track');
    target.innerHTML = `<button class="recent-card recent-real-card" data-action="play-recent">${cover}<span class="recent-title">${escapeHtml(track.title)}</span><span class="recent-subtitle">${escapeHtml(track.artist)}</span></button>`;
  }

  function renderHomePlaylists() {
    $('#homePlaylistList').innerHTML = state.playlists.slice(0, 4).map((playlist, index) => `
      <button class="home-playlist" data-playlist-id="${escapeHtml(playlist.id)}">
        <span class="playlist-thumb">${['☾', '✳', '↗', '♡'][index % 4]}</span>
        <span class="home-playlist-info"><strong>${escapeHtml(playlist.name)}</strong><small>${escapeHtml(playlist.description || 'your personal collection')} · ${playlist.tracks.length} tracks</small></span>
        <span class="playlist-go">↗</span>
      </button>`).join('');
    $('#sidebarPlaylists').innerHTML = state.playlists.map(playlist => `<button class="sidebar-playlist" data-playlist-id="${escapeHtml(playlist.id)}">${escapeHtml(playlist.name)}</button>`).join('');
  }

  function renderPlaylistTracks(tracks, target, emptyTitle, emptyText) {
    if (!tracks.length) {
      target.innerHTML = `<div class="empty-library"><h3>${emptyTitle}</h3><p>${emptyText}</p></div>`;
      return;
    }
    target.innerHTML = `<div class="track-list">${tracks.map((track, index) => `
      <div class="track-list-row">
        ${artworkMarkup(track)}
        <div class="track-info"><strong>${escapeHtml(track.title)}</strong><small>${escapeHtml(track.artist)} · ${formatTime(track.duration)}</small></div>
        <button data-list-action="play" data-index="${index}" aria-label="Play">▶</button>
        <button data-list-action="remove" data-index="${index}" aria-label="Remove">×</button>
      </div>`).join('')}</div>`;
    target._tracks = tracks;
  }

  function renderLibrary(tab = 'playlists') {
    $$('.library-tab').forEach(button => button.classList.toggle('active', button.dataset.libraryTab === tab));
    const target = $('#libraryContent');
    if (tab === 'playlists') {
      if (!state.playlists.length) {
        target.innerHTML = '<div class="empty-library"><h3>No collections yet.</h3><p>Create a playlist to start collecting songs.</p></div>';
        return;
      }
      target.innerHTML = `<div class="playlist-library-grid">${state.playlists.map((playlist, index) => `
        <button class="playlist-library-card" data-open-playlist="${escapeHtml(playlist.id)}">
          <span class="playlist-library-cover">${['☾', '✳', '↗', '♡', '✧'][index % 5]}</span>
          <strong>${escapeHtml(playlist.name)}</strong><small>${escapeHtml(playlist.description || 'your personal collection')} · ${playlist.tracks.length} tracks</small>
        </button>`).join('')}</div>`;
    } else {
      renderPlaylistTracks(state.recent, target, 'Your listening history is waiting.', 'Play a track and it will appear here.');
    }
  }

  function renderLiked() {
    const target = $('#likedContent');
    renderPlaylistTracks(state.liked, target, 'Save what you love.', 'Press the heart on a track to keep it close.');
  }

  function addTrackToPlaylist(track, playlistId = state.playlists[0]?.id) {
    if (!playlistId) return showToast('Create a playlist first.');
    const playlist = state.playlists.find(item => item.id === playlistId);
    if (!playlist) return;
    if (!playlist.tracks.some(item => item.id === track.id)) playlist.tracks.push(track);
    saveState();
    renderHomePlaylists();
    showToast(`Added to “${playlist.name}”.`);
  }

  function likeTrack(track) {
    const exists = state.liked.some(item => item.id === track.id);
    state.liked = exists ? state.liked.filter(item => item.id !== track.id) : [track, ...state.liked];
    saveState();
    showToast(exists ? 'Removed from Liked Songs.' : 'Saved to Liked Songs ♡');
    if (!$('#likedView').hidden) renderLiked();
  }

  function askAddToPlaylist(track) {
    if (!state.playlists.length) {
      createPlaylistDialog();
      showToast('Create a playlist first, then add this song.');
      return;
    }
    if (state.playlists.length === 1) return addTrackToPlaylist(track, state.playlists[0].id);
    const names = state.playlists.map((item, i) => `${i + 1}. ${item.name}`).join('\n');
    const selected = window.prompt(`Add to which playlist?\n${names}\n\nEnter a number:`);
    if (selected === null) return;
    const playlist = state.playlists[Number(selected) - 1];
    if (playlist) addTrackToPlaylist(track, playlist.id);
    else showToast('That playlist number does not exist.');
  }

  async function playTrack(track, list = []) {
    if (!track) return showToast('Choose a track first.');
    track = repairTrackMetadata(track);
    currentTrack = track;
    queue = (list.length ? repairTrackList(list) : [track]).filter((item, index, all) => all.findIndex(other => other.id === item.id) === index);
    if (!queue.some(item => item.id === track.id)) queue = [track];
    queueIndex = Math.max(0, queue.findIndex(item => item.id === track.id));
    updateTrackUI(track);
    activeLyrics = getTrackLyrics();
    lyricLineIndex = -1;
    setLyricsEmptyState(activeLyrics.length > 0);
    if (!activeLyrics.length) fetchSyncedLyrics(track);
    state.recent = [track, ...state.recent.filter(item => item.id !== track.id)].slice(0, 12);
    saveState();
    renderHomePlaylists();
    renderHomeRecent();

    if (track.external && track.provider === 'spotify') {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      spotifyPosition = 0;
      spotifyDuration = 0;
      spotifyIsPaused = true;
      $('#bottomPlayer').classList.add('spotify-mode');
      $('#spotifyEmbedContainer').hidden = false;
      loadSpotifyTrack(track);
      setPlayingUI(false);
      updateProgress();
      showToast('Spotify player loaded. Press play in the official player.');
      return;
    }

    if (!track.streamUrl) return showToast('This track does not have a playable stream.');
    if (spotifyController?.destroy) {
      try { spotifyController.destroy(); } catch { /* The old iframe may already be gone. */ }
      spotifyController = null;
    }
    spotifyTrackWaiting = null;
    $('#spotifyEmbedContainer').hidden = true;
    $('#spotifyEmbed').innerHTML = '';
    $('#bottomPlayer').classList.remove('spotify-mode');
    audio.src = track.streamUrl;
    audio.load();
    try {
      await audio.play();
      setPlayingUI(true);
      showToast(`Now playing · ${track.title}`);
    } catch (error) {
      console.warn('Audio playback failed:', error);
      setPlayingUI(false);
      showToast('This track could not start. Try another result or open it on Audius.');
    }
  }

  function showDirectSpotifyEmbed(track, message = '') {
    if (!track || currentTrack?.id !== track.id) return;
    if (spotifyFallbackTimer) {
      clearTimeout(spotifyFallbackTimer);
      spotifyFallbackTimer = null;
    }
    if (spotifyController?.destroy) {
      try { spotifyController.destroy(); } catch { /* The controller may already be detached. */ }
    }
    spotifyController = null;
    spotifyEmbedReady = false;
    spotifyFallbackActive = true;

    const host = $('#spotifyEmbed');
    host.innerHTML = '';
    const trackId = track.spotifyId || String(track.id || '').replace(/^spotify-/, '');
    const iframe = document.createElement('iframe');
    iframe.title = `Spotify player — ${track.title} by ${track.artist}`;
    iframe.src = `https://open.spotify.com/embed/track/${encodeURIComponent(trackId)}?utm_source=generator&theme=0`;
    iframe.width = '100%';
    iframe.height = '80';
    iframe.loading = 'eager';
    iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('frameborder', '0');
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    host.appendChild(iframe);
    $('#spotifyEmbedContainer').hidden = false;
    $('#bottomPlayer').classList.add('spotify-mode');
    setPlayingUI(false);
    if (message) showToast(message);
  }

  function armSpotifyFallback(track) {
    if (spotifyFallbackTimer) clearTimeout(spotifyFallbackTimer);
    spotifyFallbackTimer = setTimeout(() => {
      if (!spotifyEmbedReady && currentTrack?.id === track.id) {
        showDirectSpotifyEmbed(track, 'Spotify player did not finish loading. Use the Play button in the player below.');
      }
    }, 6500);
  }

  function loadSpotifyTrack(track) {
    spotifyTrackWaiting = track;
    spotifyEmbedReady = false;
    spotifyFallbackActive = false;
    if (spotifyFallbackTimer) {
      clearTimeout(spotifyFallbackTimer);
      spotifyFallbackTimer = null;
    }
    if (spotifyController?.destroy) {
      try { spotifyController.destroy(); } catch { /* Ignore stale iframe teardown. */ }
      spotifyController = null;
    }
    $('#spotifyEmbed').innerHTML = '';
    $('#spotifyEmbedContainer').hidden = false;

    if (spotifyIframeApi) {
      createSpotifyController(track);
      armSpotifyFallback(track);
      return;
    }

    // The IFrame API calls this global once its script is ready.
    window.onSpotifyIframeApiReady = api => {
      spotifyIframeApi = api;
      if (spotifyTrackWaiting && currentTrack?.id === spotifyTrackWaiting.id) {
        createSpotifyController(spotifyTrackWaiting);
        armSpotifyFallback(spotifyTrackWaiting);
      }
    };

    if (!spotifyScriptRequested) {
      spotifyScriptRequested = true;
      const script = document.createElement('script');
      script.src = 'https://open.spotify.com/embed/iframe-api/v1';
      script.async = true;
      script.onerror = () => showDirectSpotifyEmbed(track, 'Spotify player API could not load. Use the official player below.');
      document.body.appendChild(script);
    }
    // Fallback also covers the case where the script is blocked or the API callback never fires.
    armSpotifyFallback(track);
  }

  function createSpotifyController(track) {
    const host = $('#spotifyEmbed');
    host.innerHTML = '';
    try {
      // The full https URL belongs in the `url` option; `uri` is for spotify:track:... URIs.
      spotifyIframeApi.createController(host, { url: track.spotifyUrl, width: '100%', height: '80' }, controller => {
        if (spotifyFallbackActive || currentTrack?.id !== track.id) {
          try { controller.destroy(); } catch { /* Ignore a late stale controller. */ }
          return;
        }
        spotifyController = controller;
        controller.addListener('ready', () => {
          spotifyEmbedReady = true;
          spotifyFallbackActive = false;
          if (spotifyFallbackTimer) {
            clearTimeout(spotifyFallbackTimer);
            spotifyFallbackTimer = null;
          }
          $('#spotifyEmbedContainer').hidden = false;
        });
        controller.addListener('playback_started', () => {
          spotifyIsPaused = false;
          setPlayingUI(true);
        });
        controller.addListener('playback_update', event => {
          const data = event?.data || {};
          spotifyPosition = Number(data.position || 0) / 1000;
          spotifyDuration = Number(data.duration || 0) / 1000;
          spotifyIsPaused = Boolean(data.isPaused);
          setPlayingUI(!spotifyIsPaused);
          updateProgress();
        });
      });
    } catch (error) {
      console.error('Could not create Spotify Embed:', error);
      showDirectSpotifyEmbed(track, 'Using Spotify’s official player. Press Play in the player below.');
    }
  }

  async function addSpotifyLink(event) {
    event.preventDefault();
    let title = $('#spotifyTitle').value.trim();
    let artist = $('#spotifyArtist').value.trim();
    const urlText = $('#spotifyUrl').value.trim();
    let parsed;
    try { parsed = new URL(urlText); } catch { return showToast('Paste a valid Spotify song link.'); }
    const match = parsed.hostname.endsWith('spotify.com') && parsed.pathname.match(/^\/track\/([A-Za-z0-9]+)\/?$/);
    if (!match) return showToast('Use a Spotify track link, not an album or playlist link.');
    const trackId = match[1];
    const known = spotifyTrackById.get(trackId);
    if (known) {
      title = known.title;
      artist = known.artist;
    } else {
      const combined = title.match(/^(.*?)\s*[–—-]\s*(.+)$/);
      if (combined && placeholderArtists.test(artist)) {
        title = combined[1].trim();
        artist = combined[2].trim();
      }
      if (!title || !artist || placeholderArtists.test(artist)) {
        return showToast('Enter the song title and the original artist name as shown on Spotify.');
      }
    }
    let track = known ? { ...known } : {
      id: `spotify-${trackId}`,
      spotifyId: trackId,
      title,
      artist,
      artwork: '',
      duration: 0,
      permalink: `https://open.spotify.com/track/${trackId}`,
      source: 'Spotify',
      provider: 'spotify',
      spotifyUrl: `https://open.spotify.com/track/${trackId}`,
      external: true,
      streamUrl: ''
    };
    track = await addSpotifyArtwork(track);
    $('#spotifyDialog').close();
    $('#spotifyForm').reset();
    askAddToPlaylist(track);
  }

  function updateTrackUI(track) {
    $('#nowTitle').textContent = track.title;
    $('#nowArtist').textContent = track.artist;
    $('#playerTitle').textContent = track.title;
    $('#playerArtist').textContent = track.artist;
    $('#stageTrackTitle').textContent = track.title;
    $('#stageTrackArtist').textContent = track.artist;
    $('#stageTrackLabel').textContent = `NOW PLAYING · ${track.title.toUpperCase()}`;
    const image = track.artwork;
    const cover = $('#nowCover');
    const playerCover = $('#playerCover');
    cover.style.backgroundImage = image ? `linear-gradient(rgba(45,38,30,.12),rgba(45,38,30,.12)),url("${image.replace(/"/g, '')}")` : '';
    cover.style.backgroundSize = 'cover';
    cover.style.backgroundPosition = 'center';
    cover.querySelector('.cover-word').textContent = track.title.split(' ').slice(0, 2).join(' ');
    playerCover.style.backgroundImage = image ? `url("${image.replace(/"/g, '')}")` : '';
    playerCover.style.backgroundSize = 'cover';
    playerCover.style.backgroundPosition = 'center';
    playerCover.querySelector('span').style.display = image ? 'none' : '';
    $('#likeCurrentBtn').classList.toggle('liked', state.liked.some(item => item.id === track.id));
    $('#likeCurrentBtn').textContent = state.liked.some(item => item.id === track.id) ? '♥' : '♡';
  }

  function setPlayingUI(isPlaying) {
    const symbol = isPlaying ? 'Ⅱ' : '▶';
    $('#mainPlayBtn').textContent = symbol;
    $('#playerPlay').textContent = symbol;
    $('#stagePlay').textContent = symbol;
    $('#mainPlayBtn').setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    $('#playerPlay').setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    $('#stagePlay').setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
  }

  async function togglePlayback() {
    if (!currentTrack) return showToast('Search for a track to begin.');
    if (currentTrack.external && currentTrack.provider === 'spotify') {
      if (!spotifyController) return showToast(spotifyFallbackActive ? 'Press Play inside the Spotify player below.' : 'Spotify player is still loading.');
      try {
        if (spotifyIsPaused) await spotifyController.play();
        else await spotifyController.pause();
      } catch { showToast('Use the play button inside the Spotify player.'); }
      return;
    }
    if (audio.paused) {
      try { await audio.play(); } catch { showToast('Playback could not start.'); }
    } else audio.pause();
  }

  async function playQueueStep(direction) {
    if (!queue.length) return showToast('Your queue is empty.');
    if (queue.length === 1) {
      if (direction < 0) {
        if (currentTrack?.external && spotifyController?.seek) await spotifyController.seek(0);
        else if (audio.src) { audio.currentTime = 0; audio.play().catch(() => {}); }
      } else {
        showToast('Only one song is selected. Add songs to a playlist to make a queue.');
      }
      return;
    }
    if (shuffle && queue.length > 1) {
      let next = queueIndex;
      while (next === queueIndex) next = Math.floor(Math.random() * queue.length);
      queueIndex = next;
    } else queueIndex = (queueIndex + direction + queue.length) % queue.length;
    await playTrack(queue[queueIndex], queue);
  }

  function updateProgress() {
    const isSpotify = Boolean(currentTrack?.external && currentTrack.provider === 'spotify');
    const duration = isSpotify ? spotifyDuration : (audio.duration || 0);
    const current = isSpotify ? spotifyPosition : (audio.currentTime || 0);
    const percentage = duration ? current / duration * 100 : 0;
    $('#seekBar').value = String(percentage);
    $('#nowProgressFill').style.width = `${percentage}%`;
    $('#playerCurrent').textContent = formatTime(current);
    $('#playerDuration').textContent = formatTime(duration);
    $('#nowCurrent').textContent = formatTime(current);
    $('#nowDuration').textContent = formatTime(duration);
    $('#stageTime').textContent = formatTime(current);
    $('#stageDuration').textContent = formatTime(duration);
    $('#stageProgressFill').style.width = `${percentage}%`;
    if (!(currentTrack?.external && currentTrack.provider === 'spotify')) syncLyrics(current);
  }

  function parseLrc(source) {
    const rows = [];
    const lineTimePattern = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const wordTimePattern = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>([^<]*)/g;
    const toSeconds = match => Number(match[1]) * 60 + Number(match[2]) + (match[3] ? Number(`0.${match[3]}`) : 0);

    for (const rawLine of String(source || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      lineTimePattern.lastIndex = 0;
      const lineTimes = [...rawLine.matchAll(lineTimePattern)].map(toSeconds);
      if (!lineTimes.length) continue;
      const content = rawLine.replace(lineTimePattern, '').trim();
      if (!content || /^\[(ti|ar|al|by|offset|re|ve):/i.test(rawLine)) continue;

      wordTimePattern.lastIndex = 0;
      const timedWords = [];
      let wordMatch;
      while ((wordMatch = wordTimePattern.exec(content)) !== null) {
        const time = toSeconds(wordMatch);
        const phraseWords = wordMatch[4].trim().split(/\s+/).filter(Boolean);
        phraseWords.forEach(text => timedWords.push({ time, text }));
      }
      const cleanText = content.replace(wordTimePattern, ' ').replace(/\s+/g, ' ').trim();
      if (!cleanText) continue;
      for (const time of lineTimes) {
        rows.push({ time, text: cleanText, words: timedWords.length ? timedWords : null });
      }
    }
    return rows.sort((a, b) => a.time - b.time).slice(0, 1200);
  }

  function getTrackLyrics() {
    if (!currentTrack || (currentTrack.external && currentTrack.provider === 'spotify')) return [];
    const saved = state.lyricsByTrack?.[currentTrack.id];
    return Array.isArray(saved) ? saved : [];
  }

  function setLyricsEmptyState(hasLyrics, message = '') {
    $('#lyricsEmpty').hidden = hasLyrics;
    $('#lyricsComposition').classList.toggle('has-lyrics', hasLyrics);
    $('#lyricsStatus').textContent = hasLyrics
      ? 'SYNCED LYRICS · MATCHED TO THIS TRACK'
      : (message || 'LYRICS · SEARCH THE SYNCED LYRICS LIBRARY');
    if (!hasLyrics) {
      $('#lyricPrevious').textContent = '';
      $('#lyricCurrent').textContent = 'Let the words find their place.';
      $('#lyricNext').textContent = '';
      $('#repeatTop').textContent = 'WORDS WORDS WORDS WORDS';
      $('#repeatBottom').textContent = 'a line at a time · a line at a time ·';
      lyricLineIndex = -1;
    }
  }

  function cleanMatchText(value) {
    return String(value || '').toLowerCase().normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function scoreLyricsMatch(record, track) {
    const wantedTitle = cleanMatchText(track.title);
    const wantedArtist = cleanMatchText(track.artist);
    const foundTitle = cleanMatchText(record.trackName || record.name);
    const foundArtist = cleanMatchText(record.artistName);
    let score = 0;
    if (wantedTitle && foundTitle === wantedTitle) score += 5;
    else if (wantedTitle && (foundTitle.includes(wantedTitle) || wantedTitle.includes(foundTitle))) score += 3;
    if (wantedArtist && foundArtist === wantedArtist) score += 5;
    else if (wantedArtist && (foundArtist.includes(wantedArtist) || wantedArtist.includes(foundArtist))) score += 3;
    if (track.duration && record.duration && Math.abs(track.duration - record.duration) <= 3) score += 2;
    return score;
  }

  async function fetchSyncedLyrics(track, force = false) {
    if (!track) return;
    if (track.external && track.provider === 'spotify') {
      activeLyrics = [];
      setLyricsEmptyState(false, 'SPOTIFY EMBED · SYNCED LYRICS NOT AVAILABLE IN THIS MODE');
      $('#lyricsEmptyCopy').textContent = 'Spotify playback stays inside the official Spotify player. This mode does not pair Spotify audio with third-party lyric or visual streams. Use a separately licensed audio track for synchronized typography.';
      return;
    }
    const cached = state.lyricsByTrack?.[track.id];
    if (!force && Array.isArray(cached) && cached.length) {
      activeLyrics = cached;
      setLyricsEmptyState(true);
      if ($('#visualRoom').classList.contains('open')) syncLyrics(track.external ? spotifyPosition : (audio.currentTime || 0));
      return;
    }
    if (!force && lyricsMisses.has(track.id)) {
      setLyricsEmptyState(false, 'NO TIMED LYRICS FOUND · TRY ANOTHER TRACK');
      return;
    }
    if (lyricsRequests.has(track.id)) return lyricsRequests.get(track.id);

    const task = (async () => {
      setLyricsEmptyState(false, 'SEARCHING FOR SYNCED LYRICS…');
      $('#lyricsEmptyCopy').textContent = 'Looking up this song by title and artist. The typography will begin when timed lyrics are available.';
      $('#findLyricsBtn').textContent = 'Searching…';
      $('#findLyricsTopBtn').textContent = 'SEARCHING…';
      try {
        const query = `${track.title} ${track.artist}`.trim();
        const params = new URLSearchParams({ q: query });
        const response = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
          headers: { 'Lrclib-Client': 'SpotifyNayaka/1.0 (https://nayakaa1779.github.io/music-journal/)' }
        });
        if (response.status === 429) throw new Error('Lyrics search is busy. Please try again in a moment.');
        if (!response.ok) throw new Error(`Lyrics search is unavailable (${response.status}).`);
        const records = await response.json();
        const matches = Array.isArray(records)
          ? records.filter(item => item && item.syncedLyrics && !item.instrumental)
              .map(item => ({ item, score: scoreLyricsMatch(item, track) }))
              .sort((a, b) => b.score - a.score)
          : [];
        const best = matches[0];
        if (!best || best.score < 7) {
          lyricsMisses.add(track.id);
          activeLyrics = [];
          setLyricsEmptyState(false, 'NO SYNCED LYRICS FOUND · THIS TRACK IS NOT IN THE LIBRARY YET');
          $('#lyricsEmptyCopy').textContent = 'We could not find a close timed-lyrics match for this song. Try again later or choose another track.';
          showToast('No synced lyrics found for this track yet.');
          return;
        }
        const parsed = parseLrc(best.item.syncedLyrics);
        if (!parsed.length) throw new Error('A lyrics match was found, but it has no usable timestamps.');
        state.lyricsByTrack ||= {};
        state.lyricsByTrack[track.id] = parsed;
        saveState();
        activeLyrics = parsed;
        lyricLineIndex = -1;
        setLyricsEmptyState(true);
        if ($('#visualRoom').classList.contains('open')) {
          syncLyrics(track.external ? spotifyPosition : (audio.currentTime || 0));
        }
        $('#lyricsStatus').textContent = 'TIMED LYRICS FOUND · LRCLIB · CHECK USAGE RIGHTS';
        showToast(`Timed lyrics found · ${parsed.length} lines`);
      } catch (error) {
        console.warn('Automatic lyrics lookup failed:', error);
        setLyricsEmptyState(false, 'LYRICS SEARCH UNAVAILABLE · TRY AGAIN');
        $('#lyricsEmptyCopy').textContent = error.message || 'The lyrics service could not be reached. Check your internet connection and try again.';
        showToast(error.message || 'Could not search for lyrics.');
      } finally {
        $('#findLyricsBtn').textContent = 'Find synced lyrics';
        $('#findLyricsTopBtn').textContent = 'FIND LYRICS';
        lyricsRequests.delete(track.id);
      }
    })();
    lyricsRequests.set(track.id, task);
    return task;
  }

  function syncLyrics(currentTime) {
    if (!currentTrack || !$('#visualRoom').classList.contains('open')) return;
    activeLyrics = getTrackLyrics();
    if (!activeLyrics.length) {
      setLyricsEmptyState(false);
      return;
    }
    setLyricsEmptyState(true);
    let index = -1;
    for (let i = 0; i < activeLyrics.length; i += 1) {
      if (activeLyrics[i].time <= currentTime + 0.08) index = i;
      else break;
    }
    if (index < 0) index = 0;
    const current = activeLyrics[index];
    const previous = activeLyrics[index - 1];
    const next = activeLyrics[index + 1];
    const line = $('#lyricCurrent');
    const isNewLine = index !== lyricLineIndex || line.dataset.index !== String(index);
    if (isNewLine) {
      lyricLineIndex = index;
      line.classList.remove('lyric-enter');
      void line.offsetWidth;
      line.classList.add('lyric-enter');
      line.dataset.index = String(index);
      $('#lyricPrevious').textContent = previous?.text || '';
      $('#lyricNext').textContent = next?.text || '';
      $('#repeatTop').textContent = `${current.text} · ${current.text} · ${current.text}`;
      $('#repeatBottom').textContent = `${next?.text || current.text} · ${next?.text || current.text} ·`;
      $('#lyricKicker').textContent = `VERSE ${String(index + 1).padStart(2, '0')}  /  ${currentTrack.title.toUpperCase()}`;
    }
    const wordItems = Array.isArray(current.words) && current.words.length
      ? current.words
      : current.text.split(/\s+/).filter(Boolean).map(text => ({ text, time: null }));
    const nextTime = next ? next.time : current.time + 4.5;
    const progress = Math.max(0, Math.min(0.98, (currentTime - current.time) / Math.max(0.8, nextTime - current.time)));
    const visibleCount = wordItems[0]?.time !== null && wordItems[0]?.time !== undefined
      ? wordItems.filter(word => word.time <= currentTime + 0.03).length
      : Math.max(1, Math.min(wordItems.length, Math.ceil(progress * wordItems.length) + 1));
    if (isNewLine || line.dataset.visibleCount !== String(visibleCount)) {
      line.innerHTML = wordItems.map((word, wordIndex) => {
        const classes = ['lyric-word'];
        if (wordIndex < visibleCount) classes.push('is-visible');
        if (wordIndex === visibleCount - 1) classes.push('is-current-word');
        return `<span class="${classes.join(' ')}">${escapeHtml(word.text)}</span>`;
      }).join(' ');
      line.dataset.visibleCount = String(visibleCount);
    }
  }


  function openVisualRoom() {
    if (!currentTrack) return showToast('Choose and play a track before entering the visual room.');
    $('#visualRoom').classList.add('open');
    $('#visualRoom').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    lyricLineIndex = -1;
    if (!getTrackLyrics().length) fetchSyncedLyrics(currentTrack);
    updateProgress();
  }

  function closeVisualRoom() {
    $('#visualRoom').classList.remove('open');
    $('#visualRoom').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  async function runSearch(query) {
    const clean = query.trim();
    if (!clean) return;
    setView('search');
    $('#searchInput').value = clean;
    $('#globalSearch').value = clean;
    $('#resultsTitle').textContent = `Searching for “${clean}”`;
    $('#resultsCount').textContent = 'SEARCHING…';
    $('#searchResults').innerHTML = '<div class="search-empty"><span class="empty-mark">✳</span><h3>Finding your sound.</h3><p>Looking through the open catalogue…</p></div>';
    updateExternalLinks(clean);
    try {
      const known = findKnownSpotifyTrack(clean);
      if (known) {
        const track = await addSpotifyArtwork({ ...known });
        $('#resultsTitle').textContent = `${track.title} · ${track.artist}`;
        $('#resultsCount').textContent = '1 TRACK';
        renderTracks([track], $('#searchResults'));
        $('#externalSearches').hidden = false;
        return;
      }
      const tracks = await searchAudius(clean);
      const stopWords = new Set(['the', 'a', 'an', 'song', 'lagu', 'by', 'from', 'dari', 'oleh']);
      const terms = cleanMatchText(clean).split(/\s+/).filter(term => term && !stopWords.has(term));
      const exactMatches = tracks.filter(track => {
        const searchable = cleanMatchText(`${track.title} ${track.artist}`);
        return terms.every(term => searchable.includes(term));
      });
      const singleTrack = exactMatches.length ? [exactMatches[0]] : [];
      $('#resultsTitle').textContent = singleTrack.length ? `${singleTrack[0].title} · ${singleTrack[0].artist}` : `No exact match for “${clean}”`;
      $('#resultsCount').textContent = `${singleTrack.length} TRACK`;
      renderTracks(singleTrack, $('#searchResults'));
      $('#externalSearches').hidden = singleTrack.length > 0;
      if (!singleTrack.length) showToast('No exact match in the open catalogue. Try the official Spotify search link.');
    } catch (error) {
      $('#resultsTitle').textContent = `Search: “${clean}”`;
      $('#resultsCount').textContent = 'CATALOGUE NOTICE';
      $('#searchResults').innerHTML = `<div class="search-empty"><span class="empty-mark">✳</span><h3>We could not reach the catalogue.</h3><p>${escapeHtml(error.message)} If this is your first time, add a free Audius API key in Music settings.</p><button class="button-dark" id="openSettingsFromError">Open settings <span>↗</span></button></div>`;
      $('#openSettingsFromError')?.addEventListener('click', openSettings);
    }
  }

  function updateExternalLinks(query) {
    const q = encodeURIComponent(query);
    $('#spotifySearchLink').href = `https://open.spotify.com/search/${q}`;
    $('#appleSearchLink').href = `https://music.apple.com/search?term=${q}`;
    $('#youtubeSearchLink').href = `https://music.youtube.com/search?q=${q}`;
  }

  function createPlaylistDialog() {
    $('#playlistName').value = '';
    $('#playlistDescription').value = '';
    $('#playlistDialog').showModal();
    setTimeout(() => $('#playlistName').focus(), 50);
  }

  function saveNewPlaylist(event) {
    event.preventDefault();
    const name = $('#playlistName').value.trim();
    if (!name) return;
    const description = $('#playlistDescription').value.trim();
    const id = `playlist-${Date.now()}`;
    state.playlists.push({ id, name, description, tracks: [] });
    saveState();
    renderHomePlaylists();
    $('#playlistDialog').close();
    showToast(`“${name}” is ready for its first song.`);
  }

  function openSettings() {
    $('#apiKeyInput').value = getApiKey();
    $('#settingsDialog').showModal();
  }

  function saveSettings(event) {
    event.preventDefault();
    const key = $('#apiKeyInput').value.trim();
    if (key) localStorage.setItem(API_KEY_STORAGE, key);
    else localStorage.removeItem(API_KEY_STORAGE);
    $('#settingsDialog').close();
    showToast(key ? 'Audius API key saved in this browser.' : 'Music settings saved.');
  }

  function bindEvents() {
    $$('.nav-item[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
    $$('[data-view]').filter(button => !button.classList.contains('nav-item')).forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
    $('#globalSearchForm').addEventListener('submit', event => { event.preventDefault(); runSearch($('#globalSearch').value); });
    $('#globalSearch').addEventListener('input', () => {
      const value = $('#globalSearch').value.trim();
      clearTimeout(searchTimer);
      if (value.length > 1) searchTimer = setTimeout(() => runSearch(value), 650);
    });
    $('#searchForm').addEventListener('submit', event => { event.preventDefault(); runSearch($('#searchInput').value); });
    $('#searchInput').addEventListener('input', () => {
      const value = $('#searchInput').value.trim();
      clearTimeout(searchTimer);
      if (value.length > 1) searchTimer = setTimeout(() => runSearch(value), 650);
    });
    $('#searchResults').addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const tracks = $('#searchResults')._tracks || [];
      const track = tracks[Number(button.dataset.index)];
      if (!track) return;
      if (button.dataset.action === 'play') playTrack(track, [track]);
      if (button.dataset.action === 'add') askAddToPlaylist(track);
      if (button.dataset.action === 'like') likeTrack(track);
    });
    $('#recentGrid').addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      if (button.dataset.action === 'find-first-song') return setView('search');
      if (button.dataset.action === 'play-recent' && state.recent[0]) return playTrack(repairTrackMetadata(state.recent[0]), [repairTrackMetadata(state.recent[0])]);
    });
    $$('.mood-row').forEach(row => row.addEventListener('click', () => runSearch(row.dataset.suggestion)));
    $$('[data-suggest]').forEach(chip => chip.addEventListener('click', () => runSearch(chip.dataset.suggest)));
    $('#discoverBtn').addEventListener('click', () => setView('search'));
    $('#openStageFromHero').addEventListener('click', openVisualRoom);
    $('#openCurrentStage').addEventListener('click', openVisualRoom);
    $('#stageButton').addEventListener('click', openVisualRoom);
    $('#closeStage').addEventListener('click', closeVisualRoom);
    const searchLyricsForCurrentTrack = () => {
      if (!currentTrack) return showToast('Choose a song before searching for lyrics.');
      return fetchSyncedLyrics(currentTrack, true);
    };
    $('#findLyricsBtn').addEventListener('click', searchLyricsForCurrentTrack);
    $('#findLyricsTopBtn').addEventListener('click', searchLyricsForCurrentTrack);
    $('#createPlaylistBtn').addEventListener('click', createPlaylistDialog);
    $('#playlistForm').addEventListener('submit', saveNewPlaylist);
    $('#settingsBtn').addEventListener('click', openSettings);
    $('#quickSettings').addEventListener('click', openSettings);
    $('#settingsForm').addEventListener('submit', saveSettings);
    $('#clearApiKey').addEventListener('click', () => { $('#apiKeyInput').value = ''; localStorage.removeItem(API_KEY_STORAGE); showToast('Saved API key cleared.'); });
    $('#mobileMenu').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
    $('#mainPlayBtn').addEventListener('click', togglePlayback);
    $('#playerPlay').addEventListener('click', togglePlayback);
    $('#stagePlay').addEventListener('click', togglePlayback);
    $('#previousBtn').addEventListener('click', () => playQueueStep(-1));
    $('#playerPrevious').addEventListener('click', () => playQueueStep(-1));
    $('#stagePrev').addEventListener('click', () => playQueueStep(-1));
    $('#nextBtn').addEventListener('click', () => playQueueStep(1));
    $('#playerNext').addEventListener('click', () => playQueueStep(1));
    $('#stageNext').addEventListener('click', () => playQueueStep(1));
    const shuffleAction = () => { shuffle = !shuffle; ['shuffleBtn', 'playerShuffle'].forEach(id => $('#' + id).style.color = shuffle ? '#9b7654' : ''); showToast(shuffle ? 'Shuffle is on.' : 'Shuffle is off.'); };
    $('#shuffleBtn').addEventListener('click', shuffleAction);
    $('#playerShuffle').addEventListener('click', shuffleAction);
    const repeatAction = () => { repeatOne = !repeatOne; ['repeatBtn', 'playerRepeat'].forEach(id => $('#' + id).style.color = repeatOne ? '#9b7654' : ''); showToast(repeatOne ? 'Repeat current track is on.' : 'Repeat is off.'); };
    $('#repeatBtn').addEventListener('click', repeatAction);
    $('#playerRepeat').addEventListener('click', repeatAction);
    $('#likeCurrentBtn').addEventListener('click', () => { if (currentTrack) { likeTrack(currentTrack); $('#likeCurrentBtn').textContent = state.liked.some(item => item.id === currentTrack.id) ? '♥' : '♡'; $('#likeCurrentBtn').classList.toggle('liked', state.liked.some(item => item.id === currentTrack.id)); } });
    $('#seekBar').addEventListener('input', event => { if (audio.duration) audio.currentTime = audio.duration * Number(event.target.value) / 100; });
    $('#volumeBar').addEventListener('input', event => { audio.volume = Number(event.target.value); });
    $('#volumeBar').value = '0.75'; audio.volume = 0.75;
    $('#addExternalHint').addEventListener('click', () => {
      const query = $('#searchInput').value.trim() || $('#globalSearch').value.trim() || 'wave to earth';
      updateExternalLinks(query);
      $('#externalSearches').hidden = !$('#externalSearches').hidden;
    });
    $('#addSpotifyBtn').addEventListener('click', () => $('#spotifyDialog').showModal());
    $('#spotifyForm').addEventListener('submit', addSpotifyLink);
    $('#libraryContent').addEventListener('click', event => {
      const tab = event.target.closest('[data-library-tab]');
      if (tab) return renderLibrary(tab.dataset.libraryTab);
      const card = event.target.closest('[data-open-playlist]');
      if (card) return openPlaylist(card.dataset.openPlaylist);
      const action = event.target.closest('[data-list-action]');
      if (action) {
        const tracks = $('#libraryContent')._tracks || [];
        const track = tracks[Number(action.dataset.index)];
        if (!track) return;
        if (action.dataset.listAction === 'play') playTrack(track, tracks);
        if (action.dataset.listAction === 'remove') { state.recent = state.recent.filter(item => item.id !== track.id); state.liked = state.liked.filter(item => item.id !== track.id); saveState(); renderLibrary('saved'); }
      }
    });
    $('#likedContent').addEventListener('click', event => {
      const action = event.target.closest('[data-list-action]');
      if (!action) return;
      const track = (state.liked || [])[Number(action.dataset.index)];
      if (!track) return;
      if (action.dataset.listAction === 'play') playTrack(track, state.liked);
      if (action.dataset.listAction === 'remove') { state.liked = state.liked.filter(item => item.id !== track.id); saveState(); renderLiked(); }
    });
    $('#homePlaylistList').addEventListener('click', event => { const button = event.target.closest('[data-playlist-id]'); if (button) openPlaylist(button.dataset.playlistId); });
    $('#sidebarPlaylists').addEventListener('click', event => { const button = event.target.closest('[data-playlist-id]'); if (button) openPlaylist(button.dataset.playlistId); });
    audio.addEventListener('play', () => setPlayingUI(true));
    audio.addEventListener('pause', () => setPlayingUI(false));
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('loadedmetadata', updateProgress);
    audio.addEventListener('ended', () => {
      if (repeatOne) { audio.currentTime = 0; audio.play().catch(() => {}); }
      else if (queue.length > 1) playQueueStep(1);
      else setPlayingUI(false);
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeVisualRoom(); });
    $('#visualRoom').addEventListener('click', event => { if (event.target === $('#visualRoom')) closeVisualRoom(); });
  }

  function openPlaylist(id) {
    const playlist = state.playlists.find(item => item.id === id);
    if (!playlist) return;
    setView('library');
    const target = $('#libraryContent');
    target.innerHTML = `<div class="section-heading"><div><span class="section-number">COLLECTION</span><h2>${escapeHtml(playlist.name)}</h2></div><button class="see-all" id="backToCollections">← All playlists</button></div><p class="dialog-copy">${escapeHtml(playlist.description || 'A collection of songs you love.')}</p><div id="playlistTracks"></div>`;
    $('#backToCollections').addEventListener('click', () => renderLibrary('playlists'));
    renderPlaylistTracks(playlist.tracks, $('#playlistTracks'), 'A blank page, for now.', 'Search for songs and add them to this playlist.');
    $('#playlistTracks').addEventListener('click', event => {
      const action = event.target.closest('[data-list-action]');
      if (!action) return;
      const track = playlist.tracks[Number(action.dataset.index)];
      if (!track) return;
      if (action.dataset.listAction === 'play') playTrack(track, playlist.tracks);
      if (action.dataset.listAction === 'remove') { playlist.tracks = playlist.tracks.filter(item => item.id !== track.id); saveState(); openPlaylist(id); }
    });
  }

  function initialize() {
    // Persist repaired legacy artist credits, e.g. old placeholder 'Arif Project'.
    saveState();
    renderHomePlaylists();
    renderHomeRecent();
    bindEvents();
    updateExternalLinks('wave to earth last night on earth');
    setPlayingUI(false);
  }

  initialize();
})();
