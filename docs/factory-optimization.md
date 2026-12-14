# How the factory twin is optimized

Intrino's challenge: a 1:1 3D twin of a whole factory lags when it runs in the cloud. Our demo is a car plant (welding robot cells, paint booths, assembly lines, forklifts, robot carts, workers) that you can view in three modes. All three show the same factory. Only the way it is drawn changes.

## The three modes

**Naive (how a twin is usually exported).** Every part of every machine is its own object with its own material, so each one is a separate draw call (one instruction from the processor to the graphics chip). Everything is drawn at full detail, even a robot 300 m away that covers two pixels, and the whole scene is redrawn every frame even when nothing moves.

**Optimized.**
- **Instancing:** all copies of the same machine (every welding robot in the plant, say) are drawn in one draw call, with only their positions differing.
- **Merged geometry:** the parts of each machine are merged into one shape with the colours baked in, so a robot is one piece, not twenty.
- **Level of detail (LOD):** far-away machines swap to a simpler shape.
- **Frustum culling:** things outside the camera's view are skipped.
- **Render on demand:** if nothing moves, nothing is redrawn. That is why the frame counter says "still" instead of a number when the scene is paused. It isn't slow, it simply has nothing to do.

**Cloud.** Everything in Optimized, plus:
- **Distance tiers, like the Distant Horizons mod for Minecraft:** full detail within 40 m, simple shapes further out, and beyond about 95 m each floor zone becomes one merged block (one draw call per zone).
- **Haze cut-off:** nothing past the view distance is drawn, and fog hides the edge. The view distance grows as you zoom out, so the whole plant stays visible as blocks.
- **Culling by zone:** whole zones off screen or past the haze are skipped in one check. True occlusion (hiding things behind walls) gains little here, because the hall is open with low walls.
- **Drawn on the server, streamed as pictures:** a server draws the factory and streams it like a video call. The viewer's phone or laptop does no 3D work at all.
- **Adaptive resolution and lighter pictures:** the server draws at 55 to 100% size to keep up, sends lower-quality pictures while you drag, and sends nothing while nothing changes.

## Results

Only numbers we measured. Each says where it was measured.

**Drawn on the device, 8 production lines.** Measured in our test environment with software rendering (no graphics chip), 1280 px wide:

| | Draw calls | Triangles | Objects | Time to find what you tapped |
|---|---|---|---|---|
| Naive | 8,962 | 2,012,828 | 9,362 | 10.1 ms |
| Optimized | 100 | 29,212 | 169 | 2.3 ms |

That is about **90× fewer draw calls** and **69× fewer triangles**.

**Earlier version of the same plant, on a laptop graphics chip with a 144 Hz screen** (measured by Antigravity with the built-in 5-second camera flight; the machine model wasn't recorded): Naive **35** frames a second, 3,673 draw calls, 2,070,391 triangles. Optimized **141** frames a second, 79 draw calls, 68,193 triangles.

**Drawn in the cloud and streamed.** Pictures a second reaching the viewer, measured on a 4-core server with software rendering (the same size as the GitHub Codespace we run it on), 1280×720:

| Plant size | Naive | Optimized | Cloud |
|---|---|---|---|
| 8 lines | about 1 | 9 to 10 | 11 to 15 |
| 32 lines | 0 (froze the server: 36,998 draw calls, 8.3 million triangles) | 5 to 7 (339 draw calls) | 10 to 14 (69 draw calls) |
| Giant, 64 lines | switched off | 3 to 4 (659 draw calls) | 10 to 13 (about 130 draw calls) |

At 8 lines, each Cloud picture is about 45 to 80 KB against 107 KB for Optimized. With the scene paused, Optimized and Cloud send no pictures at all, while Naive keeps redrawing.

A server with a real graphics chip would be much faster than these software-rendering numbers, but we haven't tested one.

## Where these techniques come from

Each one is standard in professional engines:

- **Drawing on a server and streaming to a browser:** Unreal Engine Pixel Streaming. [Overview of Pixel Streaming](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-pixel-streaming-in-unreal-engine)
- **Simpler shapes with distance, nothing at the last level:** Unity LOD Group. [Unity Manual: LOD Group](https://docs.unity.com/en-us/engine/6000.7/manual/analysis/graphics-performance-profiling/lod/lod-group/class-lodgroup)
- **One merged block per far zone:** Unreal Engine HLOD (Hierarchical Level of Detail). [HLOD overview](https://dev.epicgames.com/documentation/en-us/unreal-engine/hierarchical-level-of-detail-overview-in-unreal-engine)
- **One draw call for many copies:** three.js InstancedMesh and BatchedMesh. [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html), [BatchedMesh](https://threejs.org/docs/pages/BatchedMesh.html)
- **Streaming video between browser and server:** WebRTC, used by Pixel Streaming. [MDN: WebRTC API](https://developer.mozilla.org/en-us/docs/web/api/webrtc_api). Our stream sends JPEG pictures over a WebSocket instead, because GitHub Codespaces only forwards TCP connections and WebRTC video needs UDP or a relay server. [Codespaces port forwarding](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace)
- **Capturing the server's frames:** the Chrome DevTools Protocol screencast. [Page.startScreencast](https://pkg.go.dev/github.com/chromedp/cdproto/page)

The layout is inspired by publicly published car-plant layouts. All names and numbers inside the twin are simulated.
