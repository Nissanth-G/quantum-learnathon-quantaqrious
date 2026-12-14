# Factory twin, drawn in the cloud

A server draws the whole car plant and streams it to viewers as pictures (JPEG frames over a WebSocket).
The viewer's phone or laptop runs no 3D code: it shows the pictures and sends taps, drags and zooms back.
The camera, the Naive/Optimized switch and tap-to-inspect all run on the server.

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

## What speed to expect

Measured on a 4-core machine like the codespace this repo asks for:

| | Pictures a second | Server work per frame | Data to the viewer |
|---|---|---|---|
| Optimized, 8 lines | about 8 to 13 | 1 to 3 ms of JavaScript; the rest is software drawing | about 10 Mbit/s at 720p |
| Naive, 8 lines | about 1 | 1.6 s | about 1 picture a second |

After switching back from Naive, the server takes about 10 seconds to get back to full speed.
A cloud machine with a real GPU would run the same code much faster (Optimized should reach the viewer's 30 to 60 pictures a second), but that is untested here and needs Chromium started with the GPU instead of SwiftShader.

## Settings

Environment variables: `PORT` (7860), `WIDTH` (1280), `HEIGHT` (720), `QUALITY` (JPEG quality, 60). Lower `QUALITY` or the size to send less data.
To run it anywhere else with Node 18+: `cd cloud && npm install && npx playwright install --with-deps chromium && node server.js`, then open http://localhost:7860/.
