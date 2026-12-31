# ATC · American Theatre Company

A walk-in 3D movie theater for your own movies. Brooks designed it step by step in a chat with Claude: a Harkins-style building you walk into from outside, a lobby with a snack counter and posters, hallways of theater doors, a projection booth, and one real auditorium, **Theatre 1**, with stadium seats, a huge screen and surround sound.

This folder only held the saved chat, not the game, so this is a ground-up rebuild of everything the chat asked for. It's built to run smoothly while a movie plays, and it adds LAN multiplayer so everyone on your home network can watch together in sync.

## Quick start

**On one computer:** open `index.html` in Chrome or Edge. It needs no install and works offline. Press **Choose movie**, then **Play a file from this computer**. The movie plays from your drive and is never uploaded.

**Together on your home network:**

1. Install Node.js once. Open Command Prompt and run `winget install OpenJS.NodeJS.LTS`.
2. Put your movies in the `movies` folder. Subfolders work, up to three levels deep, such as `movies\Shows\Season 1`.
3. Double-click `Start ATC LAN Server.bat`. It opens the theater and lists addresses such as `http://192.168.1.20:8080`.
4. On each other computer, open that address in Chrome or Edge.
5. If Windows Firewall asks, allow access on **Private networks** only.

Leave the server window open while you watch. Close it or press Ctrl+C to stop the server.

To change settings, run the server from Command Prompt in this folder, for example `"Start ATC LAN Server.bat" --movies "D:\Movies" --no-upload`.

| Option | What it does |
| --- | --- |
| `--port 8080` | The port to use. The default is 8080. |
| `--movies "D:\Movies"` | Use a different movie folder. |
| `--no-upload` | Stop other computers from adding movies to the library. |
| `--open` | Open the theater in your browser when the server starts. The .bat file does this for you. |

## Finding Theatre 1

You start outside. Walk through the front doors into the lobby. The **Theatres 1 – 8** hallway opens on the right. Theatre 1 has two doors on the right side of that hallway: the first is just past the door marked **Projection**, and the second is near the far end. Press **E** or click a door to open it, follow the tunnel into the auditorium, walk up the side aisle and walk into a seat to sit down.

The **Projection** door leads upstairs to the booth. Click the touch panel on the back of the projector to run the show: select a movie, play, stop, skip, change the house lights and set the volume.

## Controls

| Key | Action |
| --- | --- |
| W A S D or ↑ ↓ | Walk. Hold Shift to run. |
| Drag, or F | Look around. F locks the mouse; F or Esc releases it. |
| E or click | Open or close a door. |
| Walk into a seat | Sit down. Space stands you up. |
| Space | Play or pause while you're standing. |
| ← → | Back or forward 10 seconds. |
| Mouse wheel | Zoom in. Scroll back to return to normal. |
| H | Hide or show the control bar. |
| V | Video only: just the movie, full screen. |
| C | Subtitles on or off. The **+SRT** button loads a subtitle file. |
| L | House lights on or off. |
| T or Enter | Chat with everyone on the LAN. |
| ? | Show the controls. |
| \` (backquote) | Performance stats: area, redraws per second, draw calls and render resolution. |

## Movie formats

MP4 files with H.264 video and AAC sound play in every browser, including 5.1 surround. MKV and WebM files play in Chrome and Edge when the browser knows the video and sound formats inside. If a file won't open, or has picture but no sound, convert it with `convert-for-cinema.bat`.

Subtitles:

- **Library movies:** put a subtitle file next to the movie with the same name, such as `Movie.mp4` with `Movie.srt` or `Movie.en.srt`. The `.srt`, `.vtt`, `.ass` and `.ssa` formats work. The library marks these movies **CC**. Press **C** to turn subtitles on.
- **Files from your computer:** press **+SRT** to load a subtitle file. For MKV and WebM files, **C** also reads text subtitles stored inside the movie.
- Picture-based subtitles from Blu-rays and DVDs can't be shown.

## convert-for-cinema.bat

This turns almost any video into an MP4 the theater plays well. Install FFmpeg once by opening Command Prompt and running `winget install Gyan.FFmpeg`. Then drag one or more videos, or a whole season of episodes, onto `convert-for-cinema.bat` in File Explorer. If Windows blocks it, click **More info**, then **Run anyway**.

For each video, it writes `<name>_cinema.mp4` in the same folder:

- 8-bit H.264 video is copied as is, so it keeps its quality and finishes in minutes. Anything else, such as HEVC or 10-bit video, is re-encoded to H.264. That can take 30 to 90 minutes for a long 1080p movie and longer for 4K. To estimate, read `speed=` in the window and divide the movie's length by it.
- AAC sound is copied. Other sound is converted to AAC, and surround is kept, up to 5.1.
- The first text subtitle track is saved as `<name>_cinema.srt`, which the library finds automatically.
- HDR videos can look pale after converting. The script warns you when it finds one.

It runs only `ffprobe`, to read a video's details, and `ffmpeg`, to write the new files. It never changes or deletes your original, never replaces an existing `_cinema` file and doesn't touch Windows settings. If you close the window partway through, delete the unfinished `_cinema.mp4` before trying again.

## Watching together

- One server hosts one room, with up to 24 people. Everyone appears in the theater with their name and color, and the people list shows who sits where.
- Anyone can choose, play, pause, skip or reset the movie, and everyone follows. Each computer stays in step with the server's clock. It adjusts playback speed by up to 5% to fix small drifts and only jumps when it's more than ¾ of a second off.
- Doors, the house lights and the projector panel are shared. The lights dim when the movie starts and come back up when it stops or ends.
- Your volume slider and subtitles are your own. The projector panel's volume is shared.
- Library movies stream from the server, and you can skip around without downloading the whole file. If someone plays a file from their own computer, it isn't uploaded. Everyone else is asked to choose their own copy of the same file, which then plays in sync.
- **Upload a movie to the server** in the movie list copies a file into the server's movies folder, unless the server runs with `--no-upload`.

### LAN only

- The server only answers computers on your own network: private addresses such as 192.168.x.x and 10.x.x.x, link-local addresses and this computer. Connections from the internet are refused.
- It checks the Host header of every request and the Origin of every live connection, so a website you visit can't use your browser to control it.
- It serves only the game page and the files in the movies folder. Paths can't reach outside that folder.
- Uploads accept only video and subtitle files. They're saved under a temporary name until complete and never replace an existing file.
- Don't forward its port on your router.

## Why it runs smoothly

Earlier versions in the chat stuttered because they redrew the whole 3D theater every frame and painted each video frame into it, while Video only mode played smoothly. The chat's last fix showed the movie as a flat layer only while you sat, so walking around still used the slow method. This rebuild keeps the movie on the fast path all the time:

1. **The movie plays on the browser's own video layer.** The video sits behind a transparent 3D layer, and the screen in the 3D theater is a window cut through to it. The browser's video decoder and compositor do the work, as in Video only mode. In testing, once the house lights finished dimming, the 3D scene redrew 0 times while a seated viewer watched a movie.
2. **It only redraws when something changes,** such as when you move or look around, a door swings, someone walks or the lights change. Standing still, it draws nothing.
3. **The building is merged into a few large meshes with lighting baked in,** instead of real-time lights and shadow maps. Draw calls per area: outside 146–173, lobby 89–112, east hallway 61, Theatre 1 54, tunnel 27, booth stairs 21.
4. **It draws only the part of the building you're in.**
5. **The render resolution adjusts itself.** It drops when frames run slow and recovers when there's room.
6. **three.js and the Fredoka font are built into the page,** so it loads offline and never waits on a download.
7. **The LAN server compresses the page** and streams movies in pieces, so skipping is quick.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The game, built into one file. Open it directly or let the server host it. |
| `server.js` | The LAN server. It uses only Node.js, with no packages to install. |
| `Start ATC LAN Server.bat` | Starts the server and opens the theater. |
| `convert-for-cinema.bat` | Converts videos into theater-friendly MP4s. |
| `movies\` | The movie library for the LAN server. Its contents are never committed to git. |
| `src\` | Source: `main.js` runs the game, `world\` builds the building, plus playback, audio, networking, avatars, subtitles and the projector panel. |
| `tools\build.mjs` | Builds `index.html` from `src`. |
| `tests\` | Server tests. |

To rebuild after changing `src`, run `node tools/build.mjs`, or `node tools/build.mjs --dev` for an unminified build. The first build downloads esbuild through npx. To run the tests, use `node --test tests/`.

## Credits

- Designed by Brooks.
- [three.js](https://threejs.org), MIT License (`src/vendor/three/LICENSE`).
- [Fredoka](https://fonts.google.com/specimen/Fredoka), SIL Open Font License (`src/vendor/FREDOKA-OFL.txt`).
