# PulseStream — Zero-Lag Group Screen Share, Voice, Video & Chat

PulseStream is a serverless, ultra-low-latency WebRTC web application designed for groups of friends to share screens (movies, gaming, coding, presentations) while talking via **Voice Call** or **Video Call** and chatting in real time like Google Meet — pre-configured for instant deployment to **Vercel**.

## Key Features

- **Ultra-Low-Lag Adaptive Screen Sharing**
  - 5 live-switchable encoder presets (`Low Data Saver 480p @ 450 kbps`, `Balanced Adaptive 720p`, `Smooth 60 FPS Gaming`, `Crisp 1080p HD`, `Ultra 1080p60`).
  - Uses `RTCRtpSender.setParameters()` (`maxBitrate`, `maxFramerate`, `scaleResolutionDownBy`, `degradationPreference`, and high network priority) plus `MediaStreamTrack.contentHint` (`motion` for video/games vs. `detail` for sharp text/code).
  - Automatically throttles secondary facecam bitrates while a screen share is active so friend webcams never steal upload bandwidth from the main stream.
  - **Low-Internet Anti-Lag Guard**: Polls WebRTC `getStats()` RTT & packet loss every 2.2s and dynamically adapts bitrate during Wi-Fi spikes so video never freezes.

- **Voice Call & Group Video Call Modes**
  - Join in **Voice-Only Saver Mode** (zero camera bandwidth) or **Video Call Mode**, and toggle your camera on/off anytime mid-call without reconnecting.
  - Glowing voice-activity speaker rings, individual stream volume sliders, Picture-in-Picture (PiP), Fullscreen, and Pin-to-Stage controls.

- **Studio Voice & Stereo System Audio**
  - Captures 48 kHz stereo browser tab / system audio up to 192 kbps.
  - Built-in WebAudio vocal clarity EQ (85 Hz high-pass rumble filter + 2.8 kHz presence boost + dynamics compressor + adjustable mic boost up to 200%), AI Noise Suppression, Echo Cancellation, and an unfiltered **Hi-Fi Music Mode**.

- **Google-Meet Style Live Chat & Reactions**
  - Encrypted peer-to-peer WebRTC DataChannel chat, quick-reply chips, unread message badges, floating emoji reactions, Raise Hand, and connected friends list with live ping indicators.

## Deploying to Vercel (1-Minute Setup)

Because PulseStream uses serverless decentralized WebRTC signaling (`trystero` over global WebSocket relays), **no backend server or database is required!** Everything is pre-configured via `vercel.json` (SPA rewrites, Vite framework config, asset caching, and WebRTC `Permissions-Policy` headers).

### Option A: Deploy via GitHub / GitLab / Bitbucket (Recommended)
1. Push this project folder to a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new) and import your repository.
3. Vercel will automatically read `vercel.json`:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**. Once live, your HTTPS URL (`https://your-app.vercel.app`) will have full browser permissions for Screen Sharing, Camera, and Microphone!

### Option B: Deploy directly with Vercel CLI
```bash
npx vercel --prod
```

## Local Development

```bash
npm install
npm run dev
```
"# PulseStream" 

## Home hub and Vercel deployment

The root route (`/`) is the three-choice home hub:

1. **Tap star to open** → `/love.html`, the supplied personal surprise page. Its `teenage dream.mpeg` soundtrack is served from `/teenage%20dream.mpeg` so it works on the deployed site without an external media host.
2. **PulseStream** → the existing voice/video room lobby. Existing deep links with `?room=...` continue to open the lobby.
3. **3D House** → the integrated Courtyard House interactive first-person experience. Its floor-plan sheets and 3D scene are in `src/house3d` and `src/tour`.

### Local check

```sh
npm ci
npm run dev
npm run build
```

### Vercel

Import the `bnitant/PulseStream` repository in Vercel and use the Vite defaults (build command `npm run build`, output directory `dist`). No secrets or environment variables are required. Static assets in `public/`—including the supplied MPEG audio and locally bundled models—are copied into `dist/` as part of the build. The existing `vercel.json` configures the Vite build and SPA fallback.

House-scene source was integrated from `bnitant/3Dhouse`; Poly Haven furniture assets in `public/models/polyhaven/` retain their CC0 attribution file.
