# Music Journal

An editorial-style music discovery and listening website with a warm paper palette, serif typography, personal playlists, a mini-player, and a kinetic-typography listening room.

## What is included

- Responsive Home, Search, Your Library, and Liked Songs pages.
- Search and streaming from the Audius open music catalogue.
- Import a commercial track by pasting its Spotify song share link. Playback stays inside Spotify’s official Embed player; the Spotify iFrame API reports playback position so the kinetic typography can follow the song.
- Add discovered tracks to personal playlists and save liked songs. Playlist data is stored in the current browser with `localStorage`.
- Custom mini-player with play/pause, next/previous, shuffle, repeat, seek, and volume controls.
- Full-screen kinetic typography mode. Its phrases are original visual copy—not copyrighted song lyrics—and the visual sequence changes with the active track's playback time.
- Official search links for Spotify, Apple Music, and YouTube Music when a song is not found in the open catalogue.

## Music sources and limitations

Music Journal does not download or copy commercial MP3s. It searches the Audius catalogue and uses the platform's stream endpoint, with attribution links back to Audius and the uploader. Availability depends on what is present in that catalogue and the rights/permissions attached to each upload.

Popular commercial releases such as wave to earth or keshi may not be available as authorized playable tracks in the open catalogue. Use the official platform search links to find the song on Spotify, copy its song link, then use **＋ Add a Spotify song** in Music Journal to save it to a playlist. Spotify playback remains inside Spotify’s official Embed player (not a copied MP3); availability and playback limits are controlled by Spotify and the listener’s account. The Spotify iFrame API exposes playback position updates, which Music Journal uses to animate the visual room. This does not bypass subscriptions, DRM, or copyright restrictions.

The typography room is a visual performance that follows the selected track's playback progress, but it uses original visual phrases rather than the original lyrics. To synchronize actual lyrics word-by-word, a licensed lyrics/timing source would be required.

## Configure Audius search

1. Open the website and choose **Music settings** in the lower-left sidebar (or the gear icon at the top).
2. Create a free API key on [Audius API Plans](https://api.audius.co/plans).
3. Paste the API key into the settings field and save. The key is stored only in that browser's local storage.
4. Search for a song, artist, or mood. Choose **Play** to stream it or **+** to add it to the first playlist. If multiple playlists exist, the app asks which one to use.

The key field expects an **API key**, not an Audius Bearer token or secret. The API key is intended for client-side use according to Audius' developer documentation.

## Run locally

Use Visual Studio Code with the Live Server extension, then right-click `index.html` → **Open with Live Server**.

Or run a local server from this folder:

```bash
python -m http.server 8000
```

Open `http://localhost:8000` in your browser. The website needs an internet connection for Google Fonts and the Audius catalogue.

## Publish with GitHub Pages

1. Create a new **public** GitHub repository, for example `music-journal`.
2. Extract this ZIP file on your computer.
3. Open the new repository and choose **Add file → Upload files**.
4. Upload the contents of this folder (`index.html`, `styles.css`, `app.js`, `README.md`, and `assets/`). Upload the files themselves, not the outer ZIP.
5. Commit the upload to the `main` branch.
6. Open **Settings → Pages** in the repository.
7. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
8. Wait for GitHub Pages to publish the site. The public address will appear on the Pages settings screen.

## Synced lyrics in the Listening Room

- Open a track, enter **Visual room**, then choose **＋ LYRICS**.
- Import a timed `.lrc` file for the currently selected track. The app reads standard timestamps such as `[00:12.34]` and displays the active line in a large editorial typography layout, with the previous/next lines softened in the background.
- Lyrics are stored locally in that browser and associated with the track ID. They do not sync to other devices in this static version.
- Standard LRC files sync by line and reveal their words progressively between timestamps. Enhanced LRC files with inline word timestamps can reveal words against their own timestamps.
- Use lyrics files only when you have permission to use/display them. This first version does not scrape or bundle copyrighted lyrics. Automatic lyric lookup for every song requires a licensed lyrics provider and its API access.

## Notes

- This is a static website; it does not need Node.js or a backend server.
- Playlists and liked songs are local to the browser/device. They do not sync between different devices in this version.
- If Audius changes its API, the search/stream functions may need an update.
