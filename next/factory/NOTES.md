# Making a 1:1 3D Factory Twin Fast on the Web

## Why it lags on cloud — and the fix

A 1:1 twin lags when thousands of separate objects trigger thousands of draw calls, heavy meshes stay loaded, and every frame redraws. Cloud GPU rendering ([Pixel Streaming](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-pixel-streaming-in-unreal-engine)) adds video encoding, megabits/sec of streaming frames per viewer, input delay, and steep GPU costs.

The fix: **render the 3D scene on the client GPU** and push only tiny machine and worker updates (positions, status, alerts) as JSON over [WebSockets](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API). Sending kilobytes/sec (**47 KB/s** for 400 workers here) instead of video cuts lag and scales cheaply.

## How big web digital twins stay fast

| Technique | What it fixes | Source |
|---|---|---|
| **GPU instancing** (`InstancedMesh`) | Draws thousands of identical parts in one GPU call. | [Three.js](https://threejs.org/docs/#api/en/objects/InstancedMesh) |
| **Merged/batched geometry** (`BatchedMesh`) | Packs distinct meshes sharing a material into one call. | [Three.js](https://threejs.org/docs/#api/en/objects/BatchedMesh) |
| **LOD & impostors** | Swaps distant machines for simpler meshes or flat cutouts. | [Three.js](https://threejs.org/docs/#api/en/objects/LOD) |
| **Frustum & occlusion culling** | Skips parts outside camera view or hidden behind walls. | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebGLQuery) |
| **BVH picking** (`three-mesh-bvh`) | Keeps clicking machines instant in dense CAD scenes. | [GitHub](https://github.com/gkjohnson/three-mesh-bvh) |
| **Draco / Meshopt / KTX2** | Shrinks glTF downloads and keeps GPU textures small. | [Khronos](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0) |
| **Progressive streaming** | Loads only visible plant zones instead of everything upfront. | [3D Tiles](https://www.ogc.org/standard/3d-tiles/) |
| **Render-on-demand + DPR cap** | Redraws only on change and caps retina scaling. | [Three.js](https://threejs.org/manual/#en/rendering-on-demand) |
| **Client vs. pixel streaming** | Uses browser GPUs + JSON state to avoid video lag. | [Epic](https://dev.epicgames.com/documentation/en-us/unreal-engine/pixel-streaming-in-unreal-engine) |

## Demo results (`next/factory/`, 8 lines, 400 workers)

Measured via the built-in 5-second camera flight:

| Mode | FPS | Draw calls | Triangles | Objects |
|---|---|---|---|---|
| Naive | 35 | 3,673 | 2,070,391 | 7,203 |
| Optimized | 141 | 79 | 68,193 | 172 |

**46× fewer draw calls**, **30× fewer triangles**, and **0.7 ms vs. 28.2 ms** CPU/frame (144 Hz cap).

## For Intrino's real factory

1. **Shrink CAD:** export glTF with Draco/Meshopt + KTX2, instanced repeats, LODs, and zone tiles.
2. **Render locally:** load visible zones on each operator's GPU with BVH picking and render-on-demand.
3. **Stream state:** push live PLC telemetry and worker alerts as small WebSocket JSON.
