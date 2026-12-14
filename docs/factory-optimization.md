# How we made the factory twin fast

Intrino's challenge: a 1:1 3D twin of a whole factory lags when it runs in the cloud. We built a car plant (welding robot cells, paint booths, assembly lines, forklifts, robot carts and workers) that you can view in three modes. All three show the same factory. Only the way it is drawn changes.

## The three modes

**Naive (how a twin usually comes out of a 3D export).** Every part of every machine is its own object with its own material. Each one is a separate draw call, which is one instruction from the processor to the graphics chip. Everything is drawn at full detail, even a robot 300 m away that covers two pixels. The whole scene is redrawn every frame, even when nothing moves.

**Optimized.**
- **Instancing:** all copies of one machine (every welding robot in the plant, say) are drawn in one draw call. Only their positions differ.
- **Merged shapes:** we merge the parts of each machine into one shape with the colours baked in. A robot is one piece, not twenty.
- **Level of detail:** far-away machines switch to a simpler shape.
- **Frustum culling:** we skip whatever is outside the camera's view.
- **Redraw only on change:** if nothing moves, nothing is redrawn. The frame counter then says "still" instead of a number. That isn't slow. There is simply nothing to draw.
- **Capped pixel density:** on sharp screens, we draw at most 1.5 pixels per screen point, while Naive draws every pixel. So on a 2× or 3× screen, part of the speed gap comes from drawing fewer pixels, not only from fewer draw calls.

**Cloud.** Everything in Optimized, plus:
- **Detail by distance, like the Distant Horizons mod for Minecraft:** full detail within 40 m and simple shapes further out. Beyond about 95 m, each floor zone becomes one merged block (Unreal calls this HLOD), which is one draw call per zone.
- **Haze cut-off:** we draw nothing past the view distance, and fog hides the edge. The view distance grows as you zoom out, so the whole plant stays visible as blocks.
- **Skipping by zone:** zones that are off screen or past the haze are skipped with one check each. Hiding things behind walls gains little here, because the hall is open with low walls.
- **Drawn on the server, streamed as pictures:** a server draws the factory and streams it like a video call. Your phone or laptop does no 3D work at all.
- **Smaller pictures when busy:** the server draws at 55 to 100% size to keep up. It sends lower-quality pictures while you drag, and nothing while nothing changes.

## Results

We list only numbers we measured, each with where we measured it.

**Drawn on the device, 8 production lines.** Measured in our test environment with software rendering (no graphics chip):

| | Draw calls | Triangles | Objects | Time to find what you tapped |
|---|---|---|---|---|
| Naive | 8,962 | 2,012,828 | 9,362 | about 10 ms |
| Optimized | 100 | 29,212 | 169 | 1.4 to 2.3 ms |

That is about **90× fewer draw calls** and **69× fewer triangles**.

**An earlier, smaller version of the factory, on a laptop graphics chip with a 144 Hz screen.** Antigravity measured this with the built-in 5-second camera flight. The laptop model wasn't recorded. Naive ran at **35** frames a second (3,673 draw calls, 2,070,391 triangles). Optimized ran at **141** (79 draw calls, 68,193 triangles).

**Drawn in the cloud and streamed.** These are pictures a second reaching the viewer at 1280×720. We measured them on a 4-core server with software rendering, the same size as the GitHub Codespace we run it on:

| Plant size | Naive | Optimized | Cloud |
|---|---|---|---|
| 8 lines | about 1 | 9 to 10 | 11 to 15 |
| 32 lines | 0 (froze the server: 36,998 draw calls, 8.3 million triangles) | 5 to 7 (339 draw calls) | 10 to 14 (69 draw calls) |
| Giant, 64 lines | switched off | 3 to 4 (659 draw calls) | 10 to 13 (about 110 to 130 draw calls) |

At 8 lines, each Cloud picture is about 45 to 80 KB, against about 107 KB in Optimized. With the scene paused, Optimized and Cloud send no pictures at all, while Naive keeps redrawing.

A server with a real graphics chip should be much faster than these software-rendering numbers, but we haven't tested one.

## Where these techniques come from

Each one is standard in professional engines:

- **Drawing on a server and streaming to a browser:** Unreal Engine Pixel Streaming. [Overview of Pixel Streaming](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-pixel-streaming-in-unreal-engine)
- **Simpler shapes with distance, and nothing at the last level:** Unity LOD Group. [Unity Manual: LOD Group](https://docs.unity.com/en-us/engine/6000.7/manual/analysis/graphics-performance-profiling/lod/lod-group/class-lodgroup)
- **One merged block per far zone:** Unreal Engine HLOD (Hierarchical Level of Detail). [HLOD overview](https://dev.epicgames.com/documentation/en-us/unreal-engine/hierarchical-level-of-detail-overview-in-unreal-engine)
- **One draw call for many copies:** three.js InstancedMesh and BatchedMesh. [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html), [BatchedMesh](https://threejs.org/docs/pages/BatchedMesh.html)
- **Streaming video between a server and a browser:** WebRTC, which Pixel Streaming uses. [MDN: WebRTC API](https://developer.mozilla.org/en-us/docs/web/api/webrtc_api). We send JPEG pictures over a WebSocket instead. GitHub Codespaces only forwards TCP connections, and WebRTC video needs UDP or a relay server. [Codespaces port forwarding](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace)
- **Capturing the server's frames:** Chrome's screencast, from the Chrome DevTools Protocol. [Page.startScreencast](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-startScreencast)

The layout is inspired by publicly published car-plant layouts. All names and numbers inside the twin are simulated.
