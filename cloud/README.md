# Factory twin, drawn in the cloud

A server draws the whole car plant and streams it to viewers as pictures (JPEG frames over a WebSocket).
The viewer's phone or laptop runs no 3D code: it shows the pictures and sends taps, drags and zooms back.
The camera, the Naive/Optimized/Cloud switch and tap-to-inspect all run on the server. It opens in Cloud mode.

- `server.js` opens `next/factory/?cloud` in a headless Chromium, draws it with software WebGL (SwiftShader, no GPU needed), and streams 1280x720 frames.
- `next/factory/cloud.html` is the viewer. The server sends you there when you open its address.
- Every viewer sees the same camera, because there is one renderer per server.

## Run it in GitHub Codespaces (free, no new account)

1. Open https://github.com/farrizjoy/QuantaQrious while signed in to GitHub.
2. Click the green **Code** button, open the **Codespaces** tab, and click **Create codespace on main**.
3. Wait while it sets up. The first time takes a few minutes, because it installs Chromium. Later starts are faster.
4. When the server is up, a tab called **Factory stream** opens. If it doesn't, click **Open in Browser** on the pop-up, or open the **Ports** tab at the bottom, find **Factory stream (7860)** and click the globe icon.
5. To show it on a phone or to someone else: in the **Ports** tab, right-click **Factory stream (7860)**, choose **Port Visibility > Public**, then copy the **Forwarded Address** (it looks like `https://<name>-7860.app.github.dev`). Anyone with that link can watch while the codespace runs.

The codespace stops by itself after about 30 minutes without use. To start it again, go to https://github.com/codespaces and open it; the server starts on its own.
When you're done for the day, delete it there (**...** > **Delete**) so it doesn't use your free hours.

If the stream doesn't come up, open a terminal in the codespace and run `cat /tmp/factory-cloud.log`, or restart it with `bash cloud/start.sh`.

## Cloud mode (far-view style)

Cloud mode works like far-view mods in block games such as Distant Horizons:

- **Distance tiers:** full detail within 40 m, simple shapes after that, and beyond about 95 m each zone of the floor becomes one merged block mesh (one draw call per zone).
- **View distance:** nothing past the view distance is drawn, and fog hides the edge. The view distance grows as you zoom out, so the whole plant stays visible as blocks.
- **Culling:** zones and moving things outside the camera's view are skipped. People are only drawn within 70 m, and other moving things within 130 m.
- **Adaptive resolution:** the server draws at 55 to 100% size to hold its frame rate, and the picture is stretched to fit.
- **Sending less:** while the camera is still, the moving parts step 10 times a second, and a picture is only sent when the page repaints. While you drag, JPEG quality drops to 35 and goes back to 60 half a second after you stop.

The plant is an open hall with low walls, so there is little to gain from hiding things behind walls. Cloud mode skips by view and distance instead.

## What speed to expect

Measured on a 4-core machine like the codespace this repo asks for (pictures a second reaching the viewer, at 1280x720):

| | Optimized | Cloud | Naive |
|---|---|---|---|
| 8 lines | 9 to 10 | 11 to 15 | about 1 |
| 32 lines | 5 to 7 | 10 to 14 | 0: froze the server (37,000 draw calls, 8.3 million triangles) |
| Giant, 64 lines | 3 to 4 | 10 to 13 | off |

Picture size at 8 lines: about 107 KB in Optimized and 45 to 80 KB in Cloud. At 64 lines, Cloud uses about 130 draw calls against 659 for Optimized.
Naive and the speed test are switched off at 32 and 64 lines in the cloud viewer, because one Naive frame there stalls the shared server for everyone.

After switching back from Naive, the server takes about 10 seconds to get back to full speed.
A cloud machine with a real GPU would run the same code much faster (Optimized should reach the viewer's 30 to 60 pictures a second), but that is untested here and needs Chromium started with the GPU instead of SwiftShader.

## Updating a running codespace

In the codespace terminal: `cd /workspaces/QuantaQrious && git pull && pkill -f "node server.js"; sleep 2; bash cloud/start.sh`, then reload the Factory stream tab.

## Industry practice

Each technique here is a standard one in commercial engines. The official pages that describe them:

| What we do | Where it's standard | Official documentation |
|---|---|---|
| Draw on a server, stream frames to a browser, send input back | Unreal Engine Pixel Streaming | [Overview of Pixel Streaming](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-pixel-streaming-in-unreal-engine) |
| Stream as video over WebRTC | Used by Pixel Streaming; a browser standard | [MDN: WebRTC API](https://developer.mozilla.org/en-us/docs/web/api/webrtc_api) |
| Swap to simpler meshes with distance, and stop drawing at the last level | Unity LOD Group | [Unity Manual: LOD Group](https://docs.unity.com/en-us/engine/6000.7/manual/analysis/graphics-performance-profiling/lod/lod-group/class-lodgroup) |
| Merge a far zone into one block mesh (one draw call) | Unreal Engine HLOD | [Hierarchical Level of Detail overview](https://dev.epicgames.com/documentation/en-us/unreal-engine/hierarchical-level-of-detail-overview-in-unreal-engine) |
| One draw call for many copies of the same machine | three.js InstancedMesh (BatchedMesh for mixed shapes) | [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html), [BatchedMesh](https://threejs.org/docs/pages/BatchedMesh.html) |
| Capture the headless browser's frames | Chrome DevTools Protocol screencast | [Page.startScreencast (cdproto docs)](https://pkg.go.dev/github.com/chromedp/cdproto/page) |

Why this stream uses JPEG over a WebSocket and not WebRTC video: WebRTC sends its video over UDP, and GitHub Codespaces only forwards TCP ports through an HTTPS address ([Forwarding ports in your codespace](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace)). Pixel Streaming setups solve this with a STUN or TURN relay server. On a cloud machine with open UDP ports, or with a TURN relay, the same design can switch to WebRTC video.

## Settings

Environment variables: `PORT` (7860), `WIDTH` (1280), `HEIGHT` (720), `QUALITY` (JPEG quality, 60), `MOVE_QUALITY` (JPEG quality while dragging in Cloud mode, 35), `DEFAULT_MODE` (`cloud`, `opt` or `naive`; `cloud`). Lower `QUALITY` or the size to send less data.
To run it anywhere else with Node 18+: `cd cloud && npm install && npx playwright install --with-deps chromium && node server.js`, then open http://localhost:7860/.
