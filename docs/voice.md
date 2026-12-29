# Proximity voice

Join the same invite in two browsers over HTTPS or localhost. Put on headphones and press **Y** or click **Voice**. Each player chooses whether to join. Reloading starts with voice off.

| Mode | What happens |
| --- | --- |
| Listen only | Hear the crew without requesting a microphone. Switching here stops any active microphone. |
| Hold T to talk | The mic starts muted. Release T, move focus away from the game or hide the tab to stop talking. |
| Open mic | The mic starts live. Tap T or use **Mute mic** to toggle it. A hidden tab silences the mic until you return. |
| Leave voice | Close all voice connections and release the microphone. Stay in the game. |

**Elf voice** starts off. Switch it on before joining or during a call to raise your outgoing voice by five semitones at your usual speaking pace. Your browser processes the microphone once and shares the result with the crew. The meter still shows the actual input. The setting follows microphone changes and resets when you leave voice or reload. If the effect fails during a call, the game switches to Listen only.

The voice slider and the **Mute** button beside each name affect just your playback. **N** mutes the game output, including voice. Your microphone has its own control. The green marks on name tags show speech detected on your device. The game never saves microphone audio.

The game remembers a microphone you choose from the dropdown in this browser. When you next turn on your mic, it tries that input first, even if it’s virtual. If it’s missing, the game keeps your preference for when it returns. Automatic selection prefers the system default and skips recognized virtual inputs such as Steam Streaming Microphone, VB-Audio and OBS when another labeled mic is available. Some browsers only reveal device names after you grant permission.

After 15 seconds without a signal from an enabled mic, the game suggests checking the input. It never switches devices mid-call on its own. If you disconnect the mic, you can keep listening. Only the browser’s device identifier is saved locally. Clearing site data resets the preference.

## If only one player can hear

Start in the lobby to rule out distance and the cabin. Both players should press **Y**. Take turns speaking for a few seconds while holding **T** or using **Open mic**. Check the same direction on both screens.

| What you see | What to check |
| --- | --- |
| Your **Input level** stays **Muted** | Hold **T** in push-to-talk mode or unmute your open mic. Keep the game tab visible. |
| Your meter stays **Quiet** as you speak | Check the headset mute switch and the microphone selected in the game. Choose another input if available. Hover over the selection for device details. |
| Your meter moves but your friend's row says **No mic track** or **Send 0 pkt/s** for several seconds | Check that both of you are in range. Leave voice and rejoin to rebuild the audio connection. |
| Your **Send** rate rises but your friend's **Receive** rate stays at zero | Rejoin voice and compare the two screens again. A dash means the browser has no recent measurement. |
| Your friend sees **Audio in · Muted** | Your voice reached their game. Have them check **Unmute** beside your name, voice volume and the game's **N** sound toggle. |
| Your friend sees **Speaking** but hears nothing | Check their tab mute, system output device and headphone volume. |

The meter measures the active microphone in decibels relative to full scale. A reading closer to zero is louder. The browser [sends silence on a disabled track](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/enabled), so the meter stops while muted. Switching devices preserves mute. Listen-only mode releases the input.

While the panel is open, the game checks [WebRTC statistics](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/getStats) about once per second. **Send** and **Receive** count audio packets per second. Even silence can produce packets. **Ping** is the connection's round-trip time when available. Device names, levels and these readings stay local.

## Listen offline

Run `pnpm preview:voice` for two self-contained listening presets. Open `.work/Elf-voice.html` and choose **Compare A / B** to hear the same call at its original pitch, then with Elf voice. Both passes use the in-game mix at 6 m. **Play elf** plays just the second version.

Open `.work/Voices-in-the-snow.html` to hear the caller at Wisp Fen from the workbench. **Compare A / B** plays the previous forest preview followed by the new mix. Both passes start the same wind and mill recordings at the same point. The preview leaves out the score and one-shot game sounds. In either file, choose **Forest echoes** under **Compare** to isolate the change in reflections.

Drag the red elf to move the caller. Choosing a landmark under **Call from** sets the distance, direction and obstruction from the workbench in a fresh world. The illustrated trees are decorative. Try **Clear**, **Trees** and **Ridge** to hear different degrees of muffling, or **Dry** for distance and direction alone.

The sample call “Help! I’m stuck in Wisp Fen!” was made with OpenAI Sound for the preview. **Use a clip** plays up to eight seconds of your own audio locally. Only **Record 3 s** opens the microphone. Call out “Help!” once, then compare. Recording ends automatically after three seconds. Cancelling or hiding the tab discards an unfinished take. The recording stays in memory until replaced or the page closes. The preview works offline and never joins a game.

## What carries across the valley

The lobby and the breaks between shifts have a single centred conversation. During play, turn the camera toward a friend to centre their voice. The cabin is a separate space. A pair of players on opposite sides of its door cannot hear each other.

The game measures straight-line distance in metres, including terrain height. Voices are full volume through 3 m, about 2.6 dB down at 10 m and 7.4 dB down at 20 m. They fade completely over the last 4 m before the 70 m limit. The [distance curve](../src/client/spatial.ts) is the same in both directions. With the listener at the workbench, the [map landmarks](../src/game/terrain.ts) give these direct levels before filtering, the volume control, stereo panning and reflections.

| Caller | Distance | Level relative to nearby speech |
| --- | ---: | ---: |
| Holly Hollow | 53.5 m | −15 dB |
| Wisp Fen | 61.4 m | −16 dB |
| Centre of the Fen pond | 66.0 m | −17 dB |
| Timber Run summit | 73.7 m | Silent |
| Split Crown | 86.0 m | Silent |

Both clients check the boundary. The sender detaches the microphone track for an out-of-range peer. The receiver also fades the sound using the interpolated positions visible on screen. The call stays connected, so walking back into range resumes audio without another handshake.

Beyond 30 m, a strong incoming voice briefly lowers the listener's music, wind and workshop loops. The maximum reduction is 1.5 dB from 50 m onward. Multiple voices share a single reduction. Warnings, footsteps and other voices stay at their own levels. The game measures loudness locally and never needs to recognize words. Muted and out-of-range calls cannot trigger the effect.

## Snow and trees

Two measurements informed the [generated stereo impulse response](../src/client/forest-acoustics.ts).

- [Experimental measurements of acoustical properties of snow](https://www.sciencedirect.com/science/article/abs/pii/S0003682X1500208X) found that the snow samples absorbed more energy above 1 kHz than below it. The model gives the ground a weak, low-pass reflection. The direct voice retains the consonants that make speech easy to follow.
- [Shelley, Murphy and Chadwick’s recordings in snow-covered Koli National Park](https://eprints.whiterose.ac.uk/id/eprint/78001/1/56.dafx2013_submission_26.pdf) show a directional first arrival, high speech clarity and scattered reflections. The 1 kHz octave took an estimated 1.3–1.7 seconds to decay by 60 dB. For the game we deliberately shorten that decay to 0.52 seconds in the midrange and 0.2 seconds for the broadband scatter. The early returns from nearby trees give a sense of direction. Later echoes fade quickly so that syllables stay distinct. A 3.4 kHz filter softens the reflections without filtering the direct voice.

These values approximate one snowy forest. The reflection timings, blend, and hearing distance are gameplay choices. The [mixer](../src/client/voice-audio.ts) shares one stereo convolver across incoming voices. It checks standing trees within 20 m of the listener four times a second. Felling trees reduces the reflections. Distant voices have proportionally more reflected sound. At the same distance a clearing gets about a quarter of the reflected level of a dense stand of trees.

Outdoors, each audible voice gets a low-pass filter before panning and reflections. High frequencies gradually soften beyond 20 m. Eight times a second the game checks the path between the elves at head height. The cutoff stays above 2.6 kHz through trees, keeping more consonants audible. A solid ridge can lower it to about 1.1 kHz. The cutoff changes smoothly as the elves move. Rotating the camera only affects panning. The lobby and cabin skip the outdoor effect.

## Connections and privacy

The game uses the existing [Automerge peer](../src/coop/peer.ts) for ephemeral discovery, offers, answers and ICE candidates. These broadcasts stay out of the campaign document. Each opt-in has a fresh session ID, and a worker checks the sending peer against recent seat presence. The [WebRTC mesh](../src/client/voice-mesh.ts) opens one bidirectional audio connection per pair. With ten people in voice each browser maintains nine connections, and can upload nine copies of its microphone audio. The room has no central voice host.

The only configured ICE service is [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) at `stun:stun.cloudflare.com:3478`. [Cloudflare lists STUN as free](https://developers.cloudflare.com/realtime/turn/faq/). Audio travels directly between browsers. No voice service account, API key, paid media server or TURN relay is required. The game still needs its usual web hosting and Automerge sync service. The default public sync service is experimental.

**Share invites with people you trust.** Signaling is broadcast to the room, including the connection information that can [reveal IP addresses](https://www.w3.org/TR/webrtc/#revealing-ip-addresses). A modified client could report a different position. Treat range as a gameplay rule and use **Leave voice** before speaking privately.

A dropped game connection disables the mic and closes every call. A reconnect within the 30-second seat reservation rejoins voice with a new session. Some NATs and firewalls prevent direct connections. **No route · Retrying** means that pair could not establish a path. Other pairs and the game can continue. If this is common, add TURN with short-lived credentials.

For another open-source proximity voice project, see [BetterCrewLink](https://github.com/OhMyGuus/BetterCrewLink). This game uses browser WebRTC APIs directly.

## Check a build

1. Run `pnpm test` to check the distance curve, map landmarks, forest response and signaling validation.
2. Run `pnpm build` then `pnpm test:voice`. The browser suite uses fake microphone hardware, real WebRTC audio and a private Automerge relay. It tests permission failure, push-to-talk, mute, reconnection, playback in both directions, the map landmarks, cabin separation and cleanup.
3. On a machine that can render ten copies of the game, run `GRAPHICS_LOW=1 VOICE_FULL=1 pnpm test:voice` to also check decoded audio on all 90 paths.
4. Run `node tests/voice-preview.mjs` to check the offline A/B comparison, three-second mic capture, cancellation and delayed permission handling with a simulated microphone.
5. For an Internet check, use the same HTTPS invite on two different networks. [Microphone access requires a secure context](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). Check both directions in the lobby, then try the locations above. A same-machine test cannot establish how often real networks will need TURN.
