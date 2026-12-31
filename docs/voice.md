# Proximity voice

Join the same invite in two browsers over HTTPS or localhost. Put on headphones and press **Y** or click **Voice**. Each player chooses whether to join. Reloading starts with voice off. If another elf is already on voice in the lobby or mid-game, a brief reminder points you to **Y**. It disappears when you open Voice and never turns on your microphone.

| Mode | What happens |
| --- | --- |
| Listen only | Hear the crew without requesting a microphone. Switching here stops any active microphone. |
| Hold T to talk | The mic starts muted. Release T, move focus away from the game or hide the tab to stop talking. |
| Open mic | The mic starts live. Tap T or use **Mute mic** to toggle it. With a Walkie Talkie in hand or on your belt, T is reserved for radio calls. A hidden tab silences the mic until you return. |
| Leave voice | Close all voice connections and release the microphone. Stay in the game. |

**3D audio (HRTF)** starts on. Press **H** to switch between headphone spatial audio and left/right stereo under **Controls**. The switch affects nearby voices and positional effects on your device, including radios lying on the snow. Lobby chat and your own radio stay centred. The setting persists across reloads and has no effect on the microphone you send to others.

**Elf voice** starts on. It raises your outgoing voice by five semitones at your usual speaking pace. You can switch it off or on before joining or during a call. This browser remembers your choice across microphone changes, calls and reloads. Your browser processes the microphone once and shares the result with the crew. The meter still shows the actual input. If the effect fails during a call, the game switches to Listen only.

The voice slider and the **Mute** button beside each name affect just your playback. **N** mutes the game output, including voice. Your microphone has its own control. The green marks on name tags show speech detected on your device. The game never saves microphone audio.

The game remembers a microphone you choose from the dropdown in this browser. When you next turn on your mic, it tries that input first, even if it’s virtual. If it’s missing, the game keeps your preference for when it returns. Automatic selection prefers the system default and skips recognized virtual inputs such as Steam Streaming Microphone, VB-Audio and OBS when another labeled mic is available. Some browsers only reveal device names after you grant permission.

After 15 seconds without a signal from an enabled mic, the game suggests checking the input. It never switches devices mid-call on its own. If you disconnect the mic, you can keep listening. Clearing site data resets the saved microphone and Elf voice preferences.

## Walkie Talkies

Learn **Electronic Toys** and queue two **Walkie Talkies** at the Magic Mill. Each takes **4 ore, 4 sticks and 1 wisp**. Join voice with **Y**. Choose **Listen only** to receive calls without a microphone.

Carry an unwrapped set in your hand or press **1**, **2** or **3** to stow it on your belt. **Hold T** to broadcast, even while using a tool. The Voice button reads **On air**. Release T to return to your previous mic setting. Open mic alone never broadcasts. Dropping, losing or wrapping the transmitting radio ends the call.

The other set can be anywhere, even inside the cabin. Carry it for centred sound or stand within **5 m** of a set in another elf’s hand or belt, on the snow, on a sled or in the chute. A nearby set plays from its position. Several sets together play the call just once. Radios in the chest, wrapped as gifts or packed in a big present are silent.

The receiver adds a short crackle when a call starts and a longer burst of static when it ends. Volume, personal mutes and Elf voice still work. The voice panel shows **Radio in** or **Radio out** during a transmission.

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

Run `pnpm preview:voice` for three self-contained listening presets.

Open `.work/Storm-voice.html` and choose **Compare A / B** to hear a clear day followed by a full storm. The gold ring marks the 70 m limit. Try **68 m** to hear a faint call or **Timber Run summit** to hear the call disappear on the second pass. Select **Clear vs second storm** at **16 m** to hear the stronger muffling on the second of two consecutive storm days.

Open `.work/Elf-voice.html` and choose **Compare A / B** to hear the same call at its original pitch, then with Elf voice. Both passes use the in-game mix at 6 m. **Play elf** plays just the second version.

Open `.work/Voices-in-the-snow.html` to hear a call through 40 m of snowy woods. **Compare A / B** plays it first without tree reflections and then with them. Both calls use the same strong snow damping, terrain muffling and HRTF. The **Tree reflections** comparison needs a path through standing trees. Choose **Through trees** or **Wisp Fen** to try it.

To isolate snow damping, select **Open snow** and choose **Gentle vs strong** or **Off vs strong**. The level readout shows the distance gain before filtering. To try the call from Wisp Fen with workshop noise, choose **Wisp Fen** and turn on **Wind and running mill**.

For a headphone comparison, select **3D audio (HRTF)** under **Compare**. Choose **Nearby**, drag the red elf behind you and press **Compare A / B**. The first pass uses stereo and the second uses HRTF. Both passes use the same distance, snow damping and obstruction.

Drag the red elf to move the caller. Choosing a landmark under **Call from** sets the distance, direction and obstruction from the workbench in a fresh world. The background trees are decorative. The symbol on the line between the elves shows what obstructs the call. Try **Clear**, **Trees** and **Ridge** to hear different degrees of muffling, or **Dry** for distance and direction alone.

The sample call “Help! I’m stuck in Wisp Fen!” was made with OpenAI Sound for the preview. **Use a clip** plays up to eight seconds of your own audio locally. Only **Record 3 s** opens the microphone. Call out “Help!” once, then compare. Recording ends automatically after three seconds. Cancelling or hiding the tab discards an unfinished take. The recording stays in memory until replaced or the page closes. The preview works offline and never joins a game.

## What carries across the valley

The lobby and the breaks between shifts have a single centred conversation. During play, you listen from your elf’s head. The camera controls which way you hear, including when you turn or tilt the view. A friend between the camera and your elf sounds behind you. Zoom, camera shake and obstacles pushing the camera closer leave the listening point in place. Voice range, volume and muffling follow the path between the elves’ heads, including jumps, lifts and horse rides. Your own Walkie Talkie stays centred. Only a Walkie Talkie call can cross the cabin door.

The game measures straight-line distance in metres, including terrain height. On a clear day, voices are full volume through 3 m, about 0.9 dB down at 10 m and 3.1 dB down at 20 m. They fade completely over the last 4 m before the 150 m limit. The [distance curve](../src/client/spatial.ts) is the same in both directions. Distances vary with the valley. Here are the direct levels at the workbench on [atlas seed 32](procedural-valleys.md#exploring-without-a-room) before filtering, the volume control and spatial audio.

| Caller | Distance | Level relative to nearby speech |
| --- | ---: | ---: |
| Wisp Fen | 39.3 m | −7.4 dB |
| Centre of the Fen pond | 41.5 m | −7.8 dB |
| Holly Hollow | 63.0 m | −11.4 dB |
| Timber Run summit | 76.3 m | −12.7 dB |
| Split Crown | 79.8 m | −13.0 dB |

During a [snowstorm](winter-storm.md), voice range drops smoothly from **150 m to 70 m** as the wind picks up. Press **Y** to see the current range. In this valley a call from Wisp Fen still reaches the workbench at full storm strength, while both summits fall out of earshot. Distance alone reduces the call by about 5 dB at 20 m and 15.5 dB at 61 m. The final fade runs from 68 to 70 m.

In a two-player test across the level yard, the other elf was barely visible around 30–32 m on High and 18–20 m on Low. We looked straight ahead at full storm strength and hid the name tags. Both settings use the same voice range, so a graphics change never drops a call.

Both clients check the boundary. The sender detaches the microphone track for an out-of-range peer unless a radio call reaches them. The receiver also checks the interpolated positions visible on screen. The call stays connected, so walking back into range resumes audio without another handshake.

Radio key presses send the toy’s serial in the ephemeral voice greeting. The worker repeats the current state every two seconds for late arrivals. Both peers check that the caller still carries that same unwrapped set. Radio audio uses the existing track, bypassing outdoor distance loss, snow damping and terrain muffling. The receiver narrows the voice to 685–2420 Hz, boosts the midrange and saturates loud syllables.

The game synthesizes the squelch locally. [ReadeOnly’s toy radio](https://freesound.org/people/ReadeOnly/sounds/47646/) and [JovianSounds’ sign-off](https://freesound.org/people/JovianSounds/sounds/524205/) were listening references for the bursts and abrupt cutoff.

Beyond 30 m on a clear day, a strong incoming voice briefly lowers the listener's music, wind and workshop loops. The maximum reduction is 1.5 dB from 50 m onward. At full storm strength the same reduction starts at 14 m and reaches its maximum at about 23 m. Multiple voices share a single reduction. Warnings, footsteps and other voices stay at their own levels. The game measures loudness locally and never needs to recognize words. Muted and out-of-range calls cannot trigger the effect.

## Snow and trees

The [voice mixer](../src/client/voice-audio.ts) sends outdoor speech through distance gain, snow damping and terrain muffling, then positions it with HRTF or stereo. When standing trees cross the path, two quiet reflections join the filtered voice before it reaches the same panner. Lobby chat, the cabin and Walkie Talkies skip the outdoor filters. Elf voice changes the pitch before transmission, so the listener hears the same outdoor effects with either pitch.

We model [fresh, porous snow](https://www.jstage.jst.go.jp/article/jasj/10/1/10_KJ00003053222/_article/-char/en). A hard frozen surface has less of this effect. [Field measurements by Iwase, Sakuma and Yoshihisa](https://www.researchgate.net/publication/238094422_Measurements_and_simulations_on_sound_propagation_above_snow_field) show a broad loss around 100–500 Hz over snow at 40 m with the source and microphone at head height. The game exaggerates the effect and softens high frequencies so the difference is easy to hear across the yard.

The [snow filter](../src/client/forest-acoustics.ts) leaves nearby conversation unchanged through 3 m. Beyond that it deepens a broad dip centred at 300 Hz (Q 0.55) and lowers the cutoff of the existing terrain filter. Snow accumulating during a storm strengthens both effects. A second consecutive storm starts with full muffling and a 70 m range.

As soon as the storm ends, voices return to their usual clear-day sound and 150 m range. Outside a storm, settled snow has no effect on voice, including on random maps that start with deep drifts.

These settings are for an unobstructed path on a clear day. The cut applies at the centre of the dip.

| Distance | Cut at 300 Hz | Low-pass cutoff |
| --- | ---: | ---: |
| 10 m | 9.3 dB | 7.5 kHz |
| 20 m | 14.1 dB | 4.1 kHz |
| 40 m | 15.8 dB | 3.3 kHz |

At 10 m the cut grows to 14.1 dB with a 4.7 kHz cutoff by the end of a fresh storm. Step within 3 m to talk clearly even in a blizzard.

Eight times a second the game checks the path between the elves at head height and smoothly adjusts both filters. Trees can lower the cutoff to about 2.6 kHz and a solid ridge to about 1.1 kHz. Rotating the camera only changes the direction of the sound.

[Shelley, Murphy and Chadwick’s measurements in the snowy forest at Koli National Park](https://eprints.whiterose.ac.uk/id/eprint/78001/1/56.dafx2013_submission_26.pdf) show scattered reflections in the first 100 ms after the direct sound and a concentration of reverberant energy around 1 kHz. The game uses two short delays, 29 ms and 68 ms, with a 1 kHz band-pass filter. At full tree obstruction their peak gains are 10% and 5% of the filtered voice. These timings and levels are listening choices. There is no feedback or long reverb tail.

The same head-height trace controls the strength of the reflections. Grazing a trunk gives a weaker return. Felling it removes its contribution. Open snow and ridges alone produce no reflections. Muting a caller, going out of range or switching to the cabin or radio discards queued reflections.

## Connections and privacy

The game uses the existing [Automerge peer](../src/coop/peer.ts) for ephemeral discovery, offers, answers and ICE candidates. These broadcasts stay out of the campaign document. Each opt-in has a fresh session ID, and a worker checks the sending peer against recent seat presence. The [WebRTC mesh](../src/client/voice-mesh.ts) opens one bidirectional audio connection per pair. With ten people in voice each browser maintains nine connections, and can upload nine copies of its microphone audio. The room has no central voice host.

The only configured ICE service is [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) at `stun:stun.cloudflare.com:3478`. [Cloudflare lists STUN as free](https://developers.cloudflare.com/realtime/turn/faq/). Audio travels directly between browsers. No voice service account, API key, paid media server or TURN relay is required. The game still needs its usual web hosting and Automerge sync service. The default public sync service is experimental.

**Share invites with people you trust.** Signaling is broadcast to the room, including the connection information that can [reveal IP addresses](https://www.w3.org/TR/webrtc/#revealing-ip-addresses). A modified client could report a different position. Treat range as a gameplay rule and use **Leave voice** before speaking privately.

A dropped game connection disables the mic and closes every call. A reconnect within the 30-second seat reservation rejoins voice with a new session. Some NATs and firewalls prevent direct connections. **No route · Retrying** means that pair could not establish a path. Other pairs and the game can continue. If this is common, add TURN with short-lived credentials.

For another open-source proximity voice project, see [BetterCrewLink](https://github.com/OhMyGuus/BetterCrewLink). This game uses browser WebRTC APIs directly.

## Ten-player audio benchmark

After `pnpm build`, run `pnpm test:hrtf` on a machine that can render ten clients. The [benchmark](../tests/hrtf.mjs) places ten players beside a running mill using the local test relay. Each sends simulated microphone audio over nine WebRTC connections. It samples every incoming voice and both mill loops after panning, then switches all ten players through Controls. Four eight-second windows run in the order HRTF, stereo, stereo, HRTF. Run `pnpm test:hrtf --trees` to move the players into the woods within earshot of the mill. The report counts the incoming paths with reflections in each window.

See `.work/evidence/hrtf/hrtf.json` for per-client frame rates, browser-reported audio underruns when available, and on Linux the average renderer audio thread CPU milliseconds per client per second. Divide milliseconds by ten to express CPU as a percentage of one core. All ten windows share the same hardware. The frame rates describe this stress test and will vary with other work on the machine.

## Check a build

1. Run `pnpm test` to check the distance curve, map landmarks, snow damping and signaling validation.
2. Run `pnpm build` then `pnpm test:voice`. The browser suite uses simulated microphones, real WebRTC audio and a private Automerge relay. It tests permission failure, push-to-talk, mute, reconnection, two-way playback, the 150 m clear-day and 70 m storm cutoffs, clear-day speech after a storm, tree reflections and cabin separation. Three players test radio crafting, belt swaps during calls, squelch, nearby reception, wrapping and delivery.
3. On a machine that can render ten copies of the game, run `GRAPHICS_LOW=1 VOICE_FULL=1 pnpm test:voice` to also check decoded audio on all 90 paths.
4. Run `node tests/voice-preview.mjs` to check the offline A/B comparison, three-second mic capture, cancellation and delayed permission handling with a simulated microphone.
5. For an Internet check, use the same HTTPS invite on two different networks. [Microphone access requires a secure context](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). Check both directions in the lobby, then try the locations above. A same-machine test cannot establish how often real networks will need TURN.
