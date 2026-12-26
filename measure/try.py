"""Raises one on a text and shows what it says along the way.   python try.py TEXT PIECES WIDTH LAYERS SPAN STEPS [RATE] [TURN] [BATCH] [STYLE]"""
import collections, ctypes, math, re, sys, time
import random

text = open(sys.argv[1], encoding="utf-8").read()
PIECES, D, L, T, STEPS = map(int, sys.argv[2:7])
RATE = float(sys.argv[7]) if len(sys.argv) > 7 else 3e-3
TURN = float(sys.argv[8]) if len(sys.argv) > 8 else 0
HEAT, B, H, SPLIT = .75, int(sys.argv[9]) if len(sys.argv) > 9 else 24, 4, re.compile(r"\n| ?[^\s]+|[^\S\n]")

def pieces(text, n):
    words = collections.Counter(SPLIT.findall(text)); cut = [list(w) for w in words]; many = list(words.values())
    have = sorted(set(text)); count = collections.Counter(); where = collections.defaultdict(set)
    for i, (c, k) in enumerate(zip(cut, many)):
        for a in zip(c, c[1:]): count[a] += k; where[a].add(i)
    while len(have) < n and count:
        (a, b), k = max(count.items(), key=lambda z: (z[1], z[0]))
        if k < 3: break
        have.append(a + b)
        for i in list(where[a, b]):
            c = cut[i]
            for p in zip(c, c[1:]): count[p] -= many[i]
            j = 0
            while j < len(c) - 1:
                if c[j] == a and c[j + 1] == b: c[j:j + 2] = [a + b]
                j += 1
            for p in zip(c, c[1:]): count[p] += many[i]; where[p].add(i)
        del count[a, b]
    return have, dict(zip(words, cut))

have, cut = pieces(text, PIECES); number = {p: i for i, p in enumerate(have)}; V = len(have)
told = [number[p] for w in SPLIT.findall(text) for p in cut[w]]
net = ctypes.CDLL("./little.so")
for f in ("weights", "gradients", "scores", "next"): getattr(net, f).restype = ctypes.POINTER(ctypes.c_float)
net.sheet.restype = ctypes.POINTER(ctypes.c_int); net.read.restype = ctypes.c_float
net.read.argtypes = [ctypes.c_int, ctypes.c_float]; net.step.argtypes = [ctypes.c_float] * 5
if len(sys.argv) > 10: net.style(int(sys.argv[10]))
HELD = max(T + 1, len(told) // 12); unseen, told = told[-HELD:], told[:-HELD]      # a part it never reads, to see what it understood
N = net.setup(V, D, L, H, T, 1); net.born(7); sheet = net.sheet(); dice = random.Random(1)
print(f"{len(text):,} letters, {V} pieces, {len(told):,} pieces of text, {N:,} numbers", flush=True)

def say(start, n, seed, heat=HEAT, back=T):
    d = random.Random(seed); s = list(start)
    for _ in range(n):
        last = s[-back:]
        for i, p in enumerate(last): sheet[i] = p
        z = net.next(len(last)); z = [z[i] / heat for i in range(V)]; top = max(z); z = [math.exp(a - top) for a in z]
        order = sorted(range(V), key=lambda i: -z[i]); total = sum(z); keep = 0; pick = []
        for i in order:
            pick.append(i); keep += z[i]
            if keep > .95 * total: break
        s.append(d.choices(pick, [z[i] for i in pick])[0])
    return "".join(have[i] for i in s[len(start):])

line = [number["\n"]]; began = time.time(); mean = None; talk = 0; show = {0, 10, 25, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000}
for s in range(STEPS + 1):
    if s in show or s == STEPS:
        t = time.time(); print(f"--- {s}  {t - began - talk:.0f} s  {mean or 0:.2f}\n" + " / ".join(say(line, 40, s).strip().split("\n")), flush=True); talk += time.time() - t
    if s == STEPS: break
    all_ = 0
    for _ in range(B):
        a = dice.randrange(max(1, len(told) - T)); part = told[a:a + T + 1]; n = len(part) - 1
        for i, p in enumerate(part): sheet[i] = p
        all_ += net.read(n, 1 / (B * T)) / n
    k = all_ / B; mean = k if mean is None else .97 * mean + .03 * k
    slope = min(1, (s + 1) / 40) * (.05 + .95 * .5 * (1 + math.cos(math.pi * s / STEPS)))
    net.step(RATE * slope, .05, 1 - .9 ** (s + 1), 1 - .99 ** (s + 1), TURN * slope)
took = time.time() - began - talk
def lost(some):
    n = all_ = 0
    for a in range(0, len(some) - T, T // 2):
        for i, p in enumerate(some[a:a + T + 1]): sheet[i] = p
        all_ += net.read(T, 1.0) / T; n += 1
    return all_ / max(1, n)
print(f"=== surprise: {lost(told[:len(unseen)]):.3f} in what it read, {lost(unseen):.3f} in what it never saw")
print(f"=== {took:.0f} s, {6 * N * B * T * STEPS / took / 1e9:.1f} billion a second")
known = set(re.findall(r"[^\W\d_]+", text))
for heat in (.5, .7):
    for back in (5, 8, 12, 20, T):               # how far back it may look while it speaks
        said = [say(line, 60, 100 + z, heat, back) for z in range(12)]
        joined = "\n".join(said); words = re.findall(r"[^\W\d_]+", joined); grams = [joined[i:i + 30] for i in range(len(joined) - 30)]
        print(f"=== heat {heat}, looks back {back}: {sum(w in known for w in words) / max(1, len(words)):.0%} real words, {sum(g in text for g in grams) / max(1, len(grams)):.0%} of the runs of 30 letters copied")
        for a in said[:4]: print("*", " / ".join(a.strip().split("\n")))
