# Making a 1:1 3D Factory Twin Fast on the Web

## Why it lags, and the fixes

A 1:1 twin lags when thousands of objects mean thousands of draw calls and every frame redraws. Cloud rendering ([Pixel Streaming](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-pixel-streaming-in-unreal-engine)) adds video encoding, input delay and GPU cost per viewer.

We built both fixes. **On the device:** draw on the viewer's GPU and push only small updates as JSON over [WebSockets](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) (about 47 KB/s for 400 workers). **In the cloud** (`cloud.html`): stream pictures, but draw far less per frame.

## How big web digital twins stay fast

| Technique | What it fixes | Source |
|---|---|---|
| **GPU instancing** (`InstancedMesh`) | Draws thousands of identical parts in one GPU call. | [Three.js](https://threejs.org/docs/#api/en/objects/InstancedMesh) |
| **Merged/batched geometry** (`BatchedMesh`) | Packs distinct meshes sharing a material into one call. | [Three.js](https://threejs.org/docs/#api/en/objects/BatchedMesh) |
| **LOD & impostors** | Swaps distant machines for simpler shapes. | [Three.js](https://threejs.org/docs/#api/en/objects/LOD) |
| **Frustum & occlusion culling** | Skips parts outside camera view or hidden behind walls. | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebGLQuery) |
| **BVH picking** (`three-mesh-bvh`) | Keeps clicking machines instant in dense scenes. | [GitHub](https://github.com/gkjohnson/three-mesh-bvh) |
| **Draco / Meshopt / KTX2** | Shrinks glTF downloads and keeps GPU textures small. | [Khronos](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0) |
| **Progressive streaming** | Loads only visible plant zones, not everything upfront. | [3D Tiles](https://www.ogc.org/standard/3d-tiles/) |
| **Render-on-demand + DPR cap** | Redraws only on change and caps retina scaling. | [Three.js](https://threejs.org/manual/#en/rendering-on-demand) |
| **Client vs. pixel streaming** | Trade-off: browser GPUs + JSON state, or video from the cloud. | [Epic](https://dev.epicgames.com/documentation/en-us/unreal-engine/pixel-streaming-in-unreal-engine) |

## Demo results (car plant, 8 lines)

On the device (FPS varies by device; see the live readout):

| Mode | Draw calls | Triangles | Objects |
|---|---|---|---|
| Naive | 8,962 | 2,012,828 | 9,362 |
| Optimized | 100 | 29,212 | 169 |

About **90× fewer draw calls** and **69× fewer triangles**. An earlier, smaller factory measured 35 vs 141 FPS.

Cloud stream, pictures per second on 4 cores: 8 lines Naive about 1, Optimized 9–10, Cloud 11–15; 64 lines Optimized 3–4, Cloud 10–13.

## For Intrino's real factory

1. **Shrink CAD:** glTF with Draco/Meshopt + KTX2, instancing, LODs, zone tiles.
2. **Render where it fits:** on each operator's GPU for many viewers, or in the cloud with Cloud mode for no-install access.
3. **Stream state:** live PLC telemetry and alerts as small WebSocket JSON.
