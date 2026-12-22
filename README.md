# Spotify Nayaka — Music Journal

A cream-and-beige editorial music journal with one active song at a time, original artist credits, Spotify embeds for selected songs, personal playlists, and a kinetic-typography Listening Room.

## Publish with GitHub Pages

1. Extract this ZIP.
2. Upload `index.html`, `styles.css`, `app.js`, and `README.md` into the repository root (`main` branch).
3. Commit the changes. GitHub Pages should publish from `main` / root.
4. Refresh the public site with Ctrl+F5.

## Included verified Spotify selections

- `Strawberry Champagne` — Dept: https://open.spotify.com/track/5V02ItrZKBi8aGjKrKJpFa
- `love.` — wave to earth: https://open.spotify.com/track/5mtTAScDytxMMqZj14NmlN

Searching either title (or its artist) returns one exact track. The player keeps a single selected search result in its queue. Playlists may still contain multiple songs, like a normal music app.

## Artist credits and saved data

Older local browser data that used `Arif Project` as a placeholder is migrated on load. Known Spotify track IDs override placeholder titles and artists with the verified track title and performing artist. For other Spotify links, enter the artist exactly as Spotify displays it.

## Music and lyrics

Spotify tracks play through the official Spotify Embed. The app uses the official Embed iFrame API with the full Spotify URL in its `url` option. If the API does not initialize, it falls back to Spotify's standard embedded iframe so the selected track still appears. Use the Play control inside that official player when the fallback is active.

Audius can provide search/streaming for independent catalogue tracks; the app only shows the best exact metadata match rather than filling the screen with unrelated search results. Synced-lyrics lookup is kept separate from Spotify playback; do not pair Spotify audio with third-party lyric or visual streams. For synchronized typography, use audio and lyric assets with the required permissions.

## Notes

- Audio playback is subject to the provider's own account, market, and playback restrictions.
- The web app does not download Spotify audio.
- Playlist data and liked tracks are stored in the visitor's browser.
