# 題字 logo.svg を作る道具。使い方: python3 tools/make_logo.py
# 文字は1画ずつ手で決めた線（点と太さ）。フォントは使っていない
import math, random, os
random.seed(7)

def curve(pts, n=10):
    if len(pts) == 2: return [tuple(pts[0][k] + (pts[1][k] - pts[0][k]) * i / 6 for k in range(3)) for i in range(7)]
    P = [pts[0]] + pts + [pts[-1]]; out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for j in range(n):
            t = j / n; out.append(tuple(.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in range(3)))
    return out + [pts[-1]]
def stroke(pts, closed=False):          # 点(x,y,太さ)の列 → 輪郭の点
    c = curve(pts); L, R = [], []
    for i, (x, y, w) in enumerate(c):
        a, b = c[max(0, i - 1)], c[min(len(c) - 1, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1
        L.append((x + dy / l * w / 2, y - dx / l * w / 2)); R.append((x - dy / l * w / 2, y + dx / l * w / 2))
    return L + R[::-1]
H = lambda x0, x1, y, w=9.5: stroke([(x0, y + 1, w * .85), ((x0 + x1) / 2, y, w), (x1, y - 1.5, w * 1.25)])      # 横画：右へ太く
V = lambda x, y0, y1, w=12: stroke([(x, y0, w * 1.1), (x, (y0 + y1) / 2, w), (x - 1, y1, w * 1.05)])
S = lambda *p: stroke(list(p))
def flame(x, y, h, l, up=.25):          # 右へちぎれる炎のはし（左の辺が x、中心 y、高さ h、長さ l）
    p = [(x - 2, y - h / 2), (x + l * .45, y - h * .62), (x + l * 1.05, y - h * .75 - l * up), (x + l * .62, y - h * .2), (x + l * .95, y - h * .18), (x + l * .5, y + h * .12), (x + l * .78, y + h * .3), (x + l * .3, y + h * .36), (x - 2, y + h / 2)]
    return p

shin = [S((26, -3, 13), (27, 13, 10)), H(3, 53, 17), S((15, 21, 9), (19, 35, 8)), S((42, 21, 10), (36, 35, 7)), H(0, 55, 38), H(4, 53, 56),
  V(28, 38, 101, 13), S((25, 60, 10), (15, 76, 9), (-6, 90, 3)), S((34, 62, 7), (46, 74, 10), (52, 82, 11)),
  S((101, -6, 3), (86, 6, 11), (62, 14, 12)), S((64, 10, 12), (63, 50, 13), (56, 82, 11), (38, 112, 2)), H(63, 104, 43, 10.5), V(85, 43, 106, 14)]
kan = [H(1, 50, 14), V(26, -3, 28, 11), V(9, 25, 63, 10), V(43, 25, 63, 11), H(9, 43, 29, 8), H(9, 43, 44.5, 7.5), H(9, 43, 60, 8), H(-3, 53, 76, 10), V(26, 60, 103, 13),
  S((76, -5, 11), (67, 14, 11), (48, 32, 4)), S((74, -2, 10), (86, 16, 12), (106, 27, 5)), H(60, 93, 41, 9.5), H(53, 102, 62, 10.5), V(77, 41, 105, 14)]
sen = [S((27, -3, 11), (18, 10, 9), (7, 20, 9)), S((7, 18, 9), (16, 24, 9), (25, 31, 8)), S((41, 11, 10), (28, 28, 9), (8, 46, 8)), S((6, 46, 8), (24, 44, 8), (43, 41, 9)), S((33, 34, 7), (40, 42, 9), (46, 51, 9)),
  V(25, 45, 101, 11), S((14, 59, 10), (10, 72, 8), (0, 88, 4)), S((35, 58, 8), (41, 68, 10), (47, 80, 9)),
  S((80, -6, 11), (72, 4, 9), (66, 12, 8)), V(57, 9, 48, 10), V(95, 9, 48, 11), H(57, 95, 13, 8.5), H(57, 95, 29, 7.5), H(57, 95, 45, 8.5),
  S((76, 45, 12), (77, 80, 12), (74, 98, 11), (60, 97, 3)), S((52, 60, 8), (68, 58, 9)), S((67, 57, 9), (62, 74, 10), (47, 93, 3)), S((98, 53, 11), (90, 62, 9), (80, 68, 6)), S((79, 62, 7), (90, 80, 12), (108, 95, 15), (150, 92, 2))]
W = 27
def ring(w, h): 
    o, q = [], []
    for i in range(48):
        a = i / 48 * math.tau; o.append((w / 2 + math.cos(a) * w / 2 * (1 + .05 * math.cos(2 * a)), 50 + math.sin(a) * 51)); q.append((w / 2 + 2 + math.cos(a) * (w / 2 - W * .98), 49 + math.sin(a) * 25))
    return ('hole', o, q)
C_ = [S((74, 27, 25), (58, 13, 27), (30, 20, 29), (14, 52, 31), (30, 84, 29), (56, 88, 27), (86, 72, 7)), flame(76, 23, 30, 34)]
O_ = [ring(86, 100), flame(70, 24, 30, 36, .4)]
M_ = [S((12, 0, 25), (10, 50, 26), (4, 101, 30)), S((14, 2, 24), (32, 34, 24), (50, 66, 22)), S((50, 66, 22), (66, 34, 24), (84, 2, 24)), S((88, 0, 25), (90, 50, 27), (92, 101, 30)), flame(94, 13, 26, 30, .45)]
E_ = [S((15, -1, 28), (14, 50, 28), (12, 101, 30)), S((12, 12, 25), (62, 11, 25)), S((12, 50, 21), (52, 49, 21)), S((12, 89, 25), (66, 86, 26)), flame(61, 11, 25, 32, .4), flame(51, 49, 21, 26), flame(65, 86, 26, 36, .5)]
N_ = [S((13, 0, 27), (12, 50, 27), (8, 101, 30)), S((12, 3, 27), (40, 48, 27), (72, 97, 28)), S((78, -6, 25), (77, 50, 26), (76, 101, 29)), flame(84, 6, 28, 38, .5)]
X_ = [S((30, -24, 40), (24, 30, 31), (18, 64, 17)), [(4, 78), (27, 74), (30, 97), (6, 101)], flame(38, -16, 28, 34, .5)]

def warp(x, y):                          # 左が手前に大きく、まん中がくびれ、右はしでまたはね上がる
    u = max(0, min(1, x / 720)); k = 1.16 - .5 * math.sin(u * math.pi * .92) ** 1.4 * .55 + .1 * u
    y = 205 + (y - 205) * k; x += (230 - y) * .24
    return x + 14, y - x * .15 + 118 + 22 * math.sin(u * math.pi)
def place(shapes, x, y, sx, sy):
    f = lambda p: warp(x + p[0] * sx, y + p[1] * sy); out = []
    for s in shapes: out.append([[f(p) for p in s[1]], [f(p) for p in s[2]]] if s[0] == 'hole' else [[f(p) for p in s]])
    return out
# 画を太らせて、頭の字と「！」を思いきり大きく
top = [(place(shin, 6, -52, 2.35, 2.12), 't'), (place(kan, 270, 4, 1.62, 1.62), 't'), (place(sen, 448, -14, 1.66, 1.74), 't')]
bot = []; x = -34
for sh, w, k, dy in [(C_, 84, 1.95, -14), (O_, 88, 1.2, 36), (M_, 106, 1.2, 36), (E_, 76, 1.2, 36), (None, 18, 1, 0), (O_, 88, 1.34, 22), (N_, 96, 1.4, 16), (X_, 44, 1.9, -22)]:
    if sh: bot.append((place(sh, x, 186 + dy, k * .98, k), 'b'))
    x += w * k * .98 + 9
def d(polys): return ''.join('M' + 'L'.join(f'{p[0]:.1f} {p[1]:.1f}' for p in q) + 'Z' for q in polys)
def bbox(ls): P = [p for s in ls for q in s for p in q]; return min(p[0] for p in P), min(p[1] for p in P), max(p[0] for p in P), max(p[1] for p in P)
allp = ''.join(f'<path d="{d(s)}"/>' for l, _ in top + bot for s in l)
bx = bbox([s for l, _ in top + bot for s in l]); DX, DY = 19, 25; pad = 24
vb = (bx[0] - pad, bx[1] - pad, bx[2] - bx[0] + DX + pad * 2, bx[3] - bx[1] + DY + pad * 2)
o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.0f} {vb[1]:.0f} {vb[2]:.0f} {vb[3]:.0f}" role="img" aria-label="新幹線COME ON！"><title>新幹線COME ON！</title><defs>']
tb = bbox([s for l, _ in top for s in l])
o.append(f'<linearGradient id="t" gradientUnits="userSpaceOnUse" x1="{tb[0]:.0f}" y1="0" x2="{tb[2]:.0f}" y2="-40"><stop offset="0" stop-color="#ee3f97"/><stop offset=".3" stop-color="#f78cc4"/><stop offset=".52" stop-color="#fff"/><stop offset=".76" stop-color="#fff"/><stop offset="1" stop-color="#f472b4"/></linearGradient>')
dots = []
for i, (l, _) in enumerate(bot):
    a = bbox(l); w, h = a[2] - a[0], a[3] - a[1]
    o.append(f'<linearGradient id="b{i}" gradientUnits="userSpaceOnUse" x1="{a[0] + w * .3:.0f}" y1="{a[3] - h * .25:.0f}" x2="{a[2]:.0f}" y2="{a[1] + h * .1:.0f}"><stop offset="0" stop-color="#e8201c"/><stop offset=".42" stop-color="#ee3b1c"/><stop offset=".72" stop-color="#fb9a1e"/><stop offset="1" stop-color="#ffe14d"/></linearGradient><clipPath id="c{i}">{"".join(f"<path clip-rule=&quot;evenodd&quot; d=&quot;{d(s)}&quot;/>".replace("&quot;", chr(34)) for s in l)}</clipPath>')
    g = ''
    for r in range(int(h / 13) + 1):
        for c in range(int(w / 13) + 1):
            X, Y = a[0] + (c + (r % 2) * .5) * 13, a[1] + r * 11.5; u = ((X - a[0]) / w) * .75 + (1 - (Y - a[1]) / h) * .25
            if u > .6: g += f'<circle cx="{X + random.uniform(-1.5, 1.5):.1f}" cy="{Y + random.uniform(-1.5, 1.5):.1f}" r="{min(4.4, (u - .56) * 13):.1f}"/>'
    dots.append(f'<g clip-path="url(#c{i})">{g}</g>')
o.append(f'<g id="a" fill-rule="evenodd" stroke-linejoin="round">{allp}</g></defs>')
cx, cy = (bx[0] + bx[2]) / 2 + 8, (bx[1] + bx[3]) / 2 + 12; rx, ry = (bx[2] - bx[0]) / 2, (bx[3] - bx[1]) / 2
def burst(k, seed):
    R = random.Random(seed); q = []; n = 23
    for i in range(n * 2):
        a = i / (n * 2) * math.tau; e = (1.0 + R.uniform(.02, .2)) if i % 2 else R.uniform(.72, .84)
        q.append((max(vb[0] + 6, min(vb[0] + vb[2] - 6, cx + math.cos(a) * (rx + 6) * e * k)), max(vb[1] + 8, min(vb[1] + vb[3] - 8, cy + math.sin(a) * (ry + 4) * e * k - math.cos(a) * 40))))
    return d([q])
sh = lambda k: f'<use href="#a" x="{DX * k:.1f}" y="{DY * k:.1f}"/>'
ks = [i / 6 for i in range(7)]
ht = ''.join(f'<circle cx="{X + (r % 2) * 11:.0f}" cy="{Y:.0f}" r="{max(0, min(8.5, 1.5 + 9 * (abs(X - cx) / rx) ** 1.6)):.1f}"/>' for r, Y in enumerate(range(int(vb[1]), int(vb[1] + vb[3]), 19)) for X in range(int(vb[0]), int(vb[0] + vb[2]), 22))
B = burst(1, 5); o.append(f'<clipPath id="k"><path d="{B}"/></clipPath><path d="{B}" fill="#ffd91a"/><g clip-path="url(#k)" fill="#ff8a00">{ht}</g><path d="{B}" fill="none" stroke="#0b0b12" stroke-width="9" stroke-linejoin="round"/>')
o.append(f'<g fill="#fff" stroke="#fff" stroke-width="22">{"".join(map(sh, ks[::2]))}</g><g fill="#0b0b12" stroke="#0b0b12" stroke-width="12">{"".join(map(sh, ks))}</g>')
o.append('<g fill="url(#t)" fill-rule="evenodd">' + ''.join(f'<path d="{d(s)}"/>' for l, _ in top for s in l) + '</g>')
for i, (l, _) in enumerate(bot): o.append(f'<g fill="#0b0b12" stroke="#0b0b12" stroke-width="9" stroke-linejoin="round" fill-rule="evenodd">' + ''.join(f'<path d="{d(s)}"/>' for s in l) + f'</g><g fill="url(#b{i})" fill-rule="evenodd">' + ''.join(f'<path d="{d(s)}"/>' for s in l) + '</g>' + dots[i])
o.append('</svg>')
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'logo.svg'); open(p, 'w').write(''.join(o)); print(vb, os.path.getsize(p))
