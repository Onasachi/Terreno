# Demo video kit

Builds the Terreno demo video from three things: scenes recorded from the live site by a script, your own screen recordings of the signed-in steps, and narration.

```sh
node capture.mjs     # records the public-page scenes and title cards into clips/
node cards.mjs       # renders the code and phone scenes into recordings/ (if you have not recorded your own)
node build.mjs       # assembles build/terreno-demo.mp4 from whatever exists so far
```

Needs Google Chrome and ffmpeg. `build.mjs` skips scenes that have no picture yet, so you can build a draft at any point.

## 1. Narration (ElevenLabs)

`narration/01.txt` to `narration/09.txt` hold one scene each.

```sh
ELEVENLABS_API_KEY=... node tts.mjs          # all nine scenes → narration/01.mp3 … 09.mp3
ELEVENLABS_API_KEY=... node tts.mjs 05 08    # only these scenes
```

The default voice is "John - Authoritative Nigerian Explainer" from the ElevenLabs voice library; set `VOICE_ID` for another. The key only needs the text-to-speech permission.

## 2. Your recordings

Save each into `recordings/` with the name shown. Record the screen at full size; any of `.mov`, `.mp4` or `.m4v` works.

| File | What to record | Aim for |
| --- | --- | --- |
| `03-topup.mov` | Sign up, land on the dashboard, enter ₦100, pay by bank transfer, come back and see "added to your wallet" | Under 40 seconds; cut the wait for the bank |
| `04-key.mov` | Create a key with a ₦500 limit; the key and the test command appear | About 10 seconds |
| `05-code.mov` | An editor or terminal with the Python example, run it, show the reply and the `terreno` receipt | About 20 seconds; font 18pt or larger |
| `06-search.mov` | Run the search command, then the dashboard's "Usage by subnet" and "Recent requests" | About 20 seconds |
| `07-claude.mov` | Phone screen recording: Claude using Terreno to check the balance, then search | About 20 seconds; portrait is fine |

Each scene lasts as long as its narration. A longer recording is sped up (up to 3x, then trimmed); a shorter one holds its last frame. Phone recordings are centred on a green background.

**Before you record**

- Use a clean browser window: no bookmarks bar, no other tabs.
- The API key will be visible on screen. Create one just for the video and revoke it when you finish.
- Keep your bank details out of frame on the transfer page, or trim that part.

## 3. Build

```sh
node build.mjs
```

The result is `build/terreno-demo.mp4` at 1920x1080. Recordings, narration audio and built files are not committed to git.
