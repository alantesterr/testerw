"""QR-код сайта для презентации (без сторонних библиотек).
Запуск:  python tools/make-qr.py  [ссылка]
Создаёт assets/qr-site.png и assets/qr-site.svg (QR версии 1–6, уровень M, байтовый режим).
"""
import sys, zlib, struct, os

URL = sys.argv[1] if len(sys.argv) > 1 else 'https://alantesterr.github.io/testerw/'

# (версия: (всего кодовых слов, ECC на блок, блоков)) для уровня M
TABLE = {1: (26, 10, 1), 2: (44, 16, 1), 3: (70, 26, 1), 4: (100, 18, 2), 5: (134, 24, 2), 6: (172, 16, 4)}
ALIGN = {1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34]}

def gmul(x, y):
    z = 0
    for i in range(7, -1, -1):
        z = (z << 1) ^ ((z >> 7) * 0x11D)
        z ^= ((y >> i) & 1) * x
    return z & 0xFF

def rs_divisor(deg):
    res = [0] * (deg - 1) + [1]; root = 1
    for _ in range(deg):
        for j in range(deg):
            res[j] = gmul(res[j], root)
            if j + 1 < deg: res[j] ^= res[j + 1]
        root = gmul(root, 2)
    return res

def rs_rem(data, div):
    res = [0] * len(div)
    for b in data:
        f = b ^ res.pop(0); res.append(0)
        for i, c in enumerate(div): res[i] ^= gmul(c, f)
    return res

def encode(text):
    data = text.encode('utf-8')
    for ver in sorted(TABLE):
        total, ecc, nb = TABLE[ver]
        if len(data) + 2 <= total - ecc * nb: break
    else: raise SystemExit('ссылка слишком длинная')
    dcap = total - ecc * nb
    bits = '0100' + format(len(data), '08b') + ''.join(format(b, '08b') for b in data)
    bits += '0' * min(4, dcap * 8 - len(bits)); bits += '0' * (-len(bits) % 8)
    cw = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
    pad = [0xEC, 0x11]; i = 0
    while len(cw) < dcap: cw.append(pad[i % 2]); i += 1
    # блоки (короткие первыми) и перемешивание
    short = total // nb; nshort = nb - total % nb; div = rs_divisor(ecc)
    blocks, k = [], 0
    for b in range(nb):
        dl = short - ecc + (0 if b < nshort else 1)
        d = cw[k:k + dl]; k += dl
        blocks.append((d, rs_rem(d, div)))
    out = []
    for i in range(max(len(d) for d, _ in blocks)):
        for d, _ in blocks:
            if i < len(d): out.append(d[i])
    for i in range(ecc):
        for _, e in blocks: out.append(e[i])
    return ver, out

def build(ver, cws):
    n = ver * 4 + 17
    M = [[False] * n for _ in range(n)]; F = [[False] * n for _ in range(n)]
    def fset(x, y, v): M[y][x] = v; F[y][x] = True
    for i in range(n): fset(6, i, i % 2 == 0); fset(i, 6, i % 2 == 0)
    for cx, cy in ((3, 3), (n - 4, 3), (3, n - 4)):
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                x, y = cx + dx, cy + dy
                if 0 <= x < n and 0 <= y < n: fset(x, y, max(abs(dx), abs(dy)) not in (2, 4))
    al = ALIGN[ver]
    for a in al:
        for b in al:
            if (a == 6 and b == 6) or (a == 6 and b == al[-1]) or (a == al[-1] and b == 6): continue
            for dy in range(-2, 3):
                for dx in range(-2, 3): fset(a + dx, b + dy, max(abs(dx), abs(dy)) != 1)
    fmt(M, F, n, 0, fset)   # резерв мест под формат
    i = 0; total = len(cws) * 8; right = n - 1
    while right >= 1:
        if right == 6: right = 5
        for vert in range(n):
            for j in range(2):
                x = right - j; up = ((right + 1) & 2) == 0; y = n - 1 - vert if up else vert
                if not F[y][x] and i < total:
                    M[y][x] = (cws[i >> 3] >> (7 - (i & 7))) & 1 == 1; i += 1
        right -= 2
    return M, F, n, fset

MASKS = [lambda x, y: (x + y) % 2 == 0, lambda x, y: y % 2 == 0, lambda x, y: x % 3 == 0, lambda x, y: (x + y) % 3 == 0,
         lambda x, y: (x // 3 + y // 2) % 2 == 0, lambda x, y: x * y % 2 + x * y % 3 == 0,
         lambda x, y: (x * y % 2 + x * y % 3) % 2 == 0, lambda x, y: ((x + y) % 2 + x * y % 3) % 2 == 0]

def fmt(M, F, n, mask, fset):
    data = (0 << 3) | mask   # уровень M = 00
    rem = data
    for _ in range(10): rem = (rem << 1) ^ ((rem >> 9) * 0x537)
    bits = ((data << 10) | rem) ^ 0x5412
    g = lambda i: (bits >> i) & 1 == 1
    for i in range(6): fset(8, i, g(i))
    fset(8, 7, g(6)); fset(8, 8, g(7)); fset(7, 8, g(8))
    for i in range(9, 15): fset(14 - i, 8, g(i))
    for i in range(8): fset(n - 1 - i, 8, g(i))
    for i in range(8, 15): fset(8, n - 15 + i, g(i))
    fset(8, n - 8, True)

def penalty(M, n):
    p = 0
    for lines in (M, [list(c) for c in zip(*M)]):
        for row in lines:
            run = 1
            for i in range(1, n + 1):
                if i < n and row[i] == row[i - 1]: run += 1
                else:
                    if run >= 5: p += 3 + run - 5
                    run = 1
            s = ''.join('1' if v else '0' for v in row)
            p += 40 * (s.count('10111010000') + s.count('00001011101'))
    for y in range(n - 1):
        for x in range(n - 1):
            if M[y][x] == M[y][x + 1] == M[y + 1][x] == M[y + 1][x + 1]: p += 3
    dark = sum(sum(r) for r in M); tot = n * n
    p += 10 * max(0, -(-abs(dark * 20 - tot * 10) // tot) - 1)
    return p

ver, cws = encode(URL)
best = None
for mk in range(8):
    M, F, n, fset = build(ver, cws)
    for y in range(n):
        for x in range(n):
            if not F[y][x] and MASKS[mk](x, y): M[y][x] = not M[y][x]
    fmt(M, F, n, mk, fset)
    sc = penalty(M, n)
    if best is None or sc < best[0]: best = (sc, M, n, mk)
_, M, n, mk = best

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
Q, S = 4, 16   # поле вокруг (модули) и размер модуля (пиксели)
size = (n + 2 * Q) * S
rows = []
for py in range(size):
    y = py // S - Q
    row = bytearray([0])
    for px in range(size):
        x = px // S - Q
        dark = 0 <= x < n and 0 <= y < n and M[y][x]
        row.append(0 if dark else 255)
    rows.append(bytes(row))
def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 0, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(b''.join(rows), 9)) + chunk(b'IEND', b'')
open(os.path.join(root, 'qr-site.png'), 'wb').write(png)
path = ''.join('M%d %dh1v1h-1z' % (x + Q, y + Q) for y in range(n) for x in range(n) if M[y][x])
svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" shape-rendering="crispEdges"><rect width="100%%" height="100%%" fill="#fff"/><path d="%s" fill="#000"/></svg>' % (n + 2 * Q, n + 2 * Q, path)
open(os.path.join(root, 'qr-site.svg'), 'w', encoding='utf-8').write(svg)
print('QR версии %d, маска %d, %dx%d модулей -> assets/qr-site.png, assets/qr-site.svg' % (ver, mk, n, n))
