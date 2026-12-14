# --- 3D lattice cell for notebook/shor_lattice.ipynb (paste as one code cell) ---
# Same lattice and bases as js/lwe.js (GOOD_BASIS_3D, BAD_BASIS_3D), so the
# notebook and the web demo show the same thing. Plotly 3D stays interactive
# (rotate, zoom) in a saved Kaggle notebook, no kernel needed.
import itertools
import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots

GOOD3 = np.array([[3, 1, 0], [-1, 3, 1], [1, -1, 3]])
U3 = np.array([[4, 3, 2], [3, 3, 1], [2, 2, 1]])          # det(U3) = 1
BAD3 = U3 @ GOOD3                                          # [[11,11,9],[7,11,6],[5,7,5]]
assert round(np.linalg.det(U3)) == 1

R = 9.5
pts = np.array([c @ GOOD3 for c in itertools.product(range(-6, 7), repeat=3)])
pts = pts[np.linalg.norm(pts, axis=1) <= R]

# Shortest non-zero vector by brute force (fine in 3D, hopeless in 768D)
nz = pts[np.linalg.norm(pts, axis=1) > 0]
sv = nz[np.argmin(np.linalg.norm(nz, axis=1))]
print(f"{len(pts)} lattice points shown; shortest vector {sv}, length {np.linalg.norm(sv):.2f}")
print("good basis lengths", np.round(np.linalg.norm(GOOD3, axis=1), 1), "| bad basis lengths", np.round(np.linalg.norm(BAD3, axis=1), 1))

def babai(B, t):
    """Round the coordinates of t in basis B (rows) to whole numbers."""
    return np.round(np.linalg.solve(B.T, t)) @ B

rng = np.random.default_rng(5)
print("\nNoisy points rounded back to the right lattice point (200 tries each):")
for noise in [0, 0.5, 1, 1.5, 2]:
    truth = rng.integers(-2, 3, size=(200, 3)) @ GOOD3
    noisy = truth + rng.uniform(-noise, noise, size=truth.shape)
    ok_g = sum(np.allclose(babai(GOOD3, t), x) for t, x in zip(noisy, truth))
    ok_b = sum(np.allclose(babai(BAD3, t), x) for t, x in zip(noisy, truth))
    print(f"  error ±{noise}: good basis {ok_g}/200, bad basis {ok_b}/200")

fig = make_subplots(rows=1, cols=2, specs=[[{"type": "scene"}, {"type": "scene"}]],
                    subplot_titles=("Good basis: short, nearly square", "Bad basis: same points, long skinny arrows"))
for col, (B, name) in enumerate([(GOOD3, "good"), (BAD3, "bad")], start=1):
    fig.add_trace(go.Scatter3d(x=pts[:, 0], y=pts[:, 1], z=pts[:, 2], mode="markers",
                               marker=dict(size=3, color="#1f45d6", opacity=0.6), name="lattice points", showlegend=col == 1), 1, col)
    for i, b in enumerate(B):
        fig.add_trace(go.Scatter3d(x=[0, b[0]], y=[0, b[1]], z=[0, b[2]], mode="lines+text", text=["", f"b{i+1}"],
                                   line=dict(width=6, color="#111318"), showlegend=False), 1, col)
    fig.add_trace(go.Scatter3d(x=[0, sv[0]], y=[0, sv[1]], z=[0, sv[2]], mode="lines", line=dict(width=9, color="#d9401e"),
                               name="shortest vector", showlegend=col == 1), 1, col)
fig.update_layout(height=520, margin=dict(l=0, r=0, t=40, b=0), legend=dict(orientation="h"))
fig.show()
