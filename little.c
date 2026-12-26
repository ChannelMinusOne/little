// A small transformer that reads a text and learns to go on with it: forward, backward, one step of AdamW, and speaking.
// The page runs this file as WebAssembly (build.sh), try.py runs it as a normal library.
// Weights: letters V x D, places T x D, then for each layer: ask D x 3D, tell D x D, wide D x 4D, back 4D x D.

#ifdef __wasm__
#define OUT(name) __attribute__((export_name(#name))) name
extern unsigned char __heap_base;
static unsigned long top;
static void *room(long n) {
  if (!top) top = ((unsigned long)&__heap_base + 63) & ~63ul;
  void *p = (void *)top; top += (n + 63) & ~63l;
  long have = __builtin_wasm_memory_size(0) << 16;
  if ((long)top > have) __builtin_wasm_memory_grow(0, ((long)top - have + 65535) >> 16);
  return p;
}
void *memset(void *p, int c, unsigned long n) { unsigned char *q = p; while (n--) *q++ = c; return p; }
void *memcpy(void *a, const void *b, unsigned long n) { unsigned char *p = a; const unsigned char *q = b; while (n--) *p++ = *q++; return a; }
#else
#include <stdlib.h>
#include <string.h>
#define OUT(name) name
static void *room(long n) { return calloc(n + 64, 1); }
#endif

static int V, D, L, H, T, N;                    // pieces, width, layers, heads, span, how many numbers in all
static float *W, *G, *M, *S;                    // the numbers, their gradients, Adam's two memories
static int *page;                               // T + 1 pieces to read
static float *x, *h, *r, *qkv, *att, *o, *h2, *r2, *w, *g, *gq, *gw, *gs, *score, *near, *near2;
static int kind = 7;                            // 1: distance instead of places, 2 and 4: half of what attention and the wide layer see is the piece before
void OUT(style)(int bits) { kind = bits; }

static float *Wl(float *base, int l, int k) {   // where layer l keeps ask, tell, wide, back
  float *p = base + (V + T) * D + l * 12 * D * D;
  return p + (k == 0 ? 0 : k == 1 ? 3 : k == 2 ? 4 : 8) * D * D;
}

static float power(float x) {                   // e^x
  if (x < -87.f) return 0;
  if (x > 88.f) x = 88.f;
  float n = __builtin_floorf(x * 1.44269504f + .5f), y = x - n * .693359375f + n * 2.12194440e-4f;
  float p = 1.9875691500e-4f;
  p = p * y + 1.3981999507e-3f; p = p * y + 8.3334519073e-3f; p = p * y + 4.1665795894e-2f; p = p * y + 1.6666665459e-1f; p = p * y + 5.0000001201e-1f;
  union { int i; float f; } u; u.i = ((int)n + 127) << 23;
  return (p * y * y + y + 1.f) * u.f;
}

// c[n x p] += a[n x m] b[m x p]
static void mul(const float *restrict a, const float *restrict b, float *restrict c, int n, int m, int p) {
  for (int i = 0; i < n; i++, a += m, c += p) {
    int k = 0;
    for (; k + 4 <= m; k += 4) {
      const float *b0 = b + k * p, *b1 = b0 + p, *b2 = b1 + p, *b3 = b2 + p;
      const float a0 = a[k], a1 = a[k + 1], a2 = a[k + 2], a3 = a[k + 3];
      if (a0 == 0 && a1 == 0 && a2 == 0 && a3 == 0) continue;
      for (int j = 0; j < p; j++) c[j] += a0 * b0[j] + a1 * b1[j] + a2 * b2[j] + a3 * b3[j];
    }
    for (; k < m; k++) for (int j = 0; j < p; j++) c[j] += a[k] * b[k * p + j];
  }
}
// c[m x p] += a'[m x n] b[n x p]
static void mulT(const float *restrict a, const float *restrict b, float *restrict c, int n, int m, int p) {
  int i = 0;
  for (; i + 4 <= n; i += 4) {
    const float *a0 = a + i * m, *a1 = a0 + m, *a2 = a1 + m, *a3 = a2 + m, *b0 = b + i * p, *b1 = b0 + p, *b2 = b1 + p, *b3 = b2 + p;
    for (int k = 0; k < m; k++) {
      const float s0 = a0[k], s1 = a1[k], s2 = a2[k], s3 = a3[k];
      if (s0 == 0 && s1 == 0 && s2 == 0 && s3 == 0) continue;
      float *restrict y = c + k * p;
      for (int j = 0; j < p; j++) y[j] += s0 * b0[j] + s1 * b1[j] + s2 * b2[j] + s3 * b3[j];
    }
  }
  for (; i < n; i++) for (int k = 0; k < m; k++) { const float s = a[i * m + k]; for (int j = 0; j < p; j++) c[k * p + j] += s * b[i * p + j]; }
}
// c[n x m] += a[n x p] b'[p x m]
static void mulB(const float *restrict a, const float *restrict b, float *restrict c, int n, int m, int p) {
  for (int i = 0; i < n; i++, a += p, c += m) {
    int k = 0;
    for (; k + 4 <= m; k += 4) {
      const float *b0 = b + k * p, *b1 = b0 + p, *b2 = b1 + p, *b3 = b2 + p;
      float s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      for (int j = 0; j < p; j++) { s0 += a[j] * b0[j]; s1 += a[j] * b1[j]; s2 += a[j] * b2[j]; s3 += a[j] * b3[j]; }
      c[k] += s0; c[k + 1] += s1; c[k + 2] += s2; c[k + 3] += s3;
    }
    for (; k < m; k++) { float s = 0; for (int j = 0; j < p; j++) s += a[j] * b[k * p + j]; c[k] += s; }
  }
}
static void zero(float *p, long n) { for (long i = 0; i < n; i++) p[i] = 0; }

static void level(const float *restrict from, float *restrict to, float *restrict by, int n) {  // every row to length sqrt(D)
  for (int t = 0; t < n; t++) {
    float s = 0; for (int j = 0; j < D; j++) s += from[t * D + j] * from[t * D + j];
    by[t] = 1.f / __builtin_sqrtf(s / D + 1e-5f);
    for (int j = 0; j < D; j++) to[t * D + j] = from[t * D + j] * by[t];
  }
}
static void level_back(float *restrict gr, const float *restrict y, const float *restrict by, float *restrict add, int n) {
  for (int t = 0; t < n; t++) {
    float s = 0; for (int j = 0; j < D; j++) s += gr[t * D + j] * y[t * D + j];
    s /= D; for (int j = 0; j < D; j++) add[t * D + j] += by[t] * (gr[t * D + j] - y[t * D + j] * s);
  }
}

// Half of the numbers come from the piece before: it sees pairs without having to learn how to look.
static void glance(const float *restrict from, float *restrict to, int n) {
  for (int t = 0; t < n; t++) for (int j = 0; j < D; j++) to[t * D + j] = j < D / 2 ? (t ? from[(t - 1) * D + j] : 0) : from[t * D + j];
}
static void glance_back(float *y, int n) {
  for (int t = 0; t < n; t++) for (int j = 0; j < D / 2; j++) y[t * D + j] = t + 1 < n ? y[(t + 1) * D + j] : 0;
}

int OUT(setup)(int v, int d, int l, int heads, int t, int training) {
  V = v; D = d; L = l; H = heads; T = t; N = (V + T) * D + L * 12 * D * D;
  W = room(4l * N);
  if (training) { G = room(4l * N); M = room(4l * N); S = room(4l * N); zero(G, N); zero(M, N); zero(S, N); }
  page = room(4l * (T + 1));
  x = room(4l * T * D); g = room(4l * T * D); gs = room(4l * T * D);
  h = room(4l * (L + 1) * T * D); r = room(4l * (L + 1) * T); h2 = room(4l * L * T * D); near = room(4l * L * T * D); near2 = room(4l * L * T * D); r2 = room(4l * L * T);
  qkv = room(4l * L * T * 3 * D); att = room(4l * L * H * T * T); o = room(4l * L * T * D); w = room(4l * L * T * 4 * D);
  gq = room(4l * T * 3 * D); gw = room(4l * T * 4 * D); score = room(4l * T * V);
  return N;
}
float *OUT(weights)(void) { return W; }
float *OUT(gradients)(void) { return G; }
int *OUT(sheet)(void) { return page; }
float *OUT(scores)(void) { return score; }

static unsigned dice;
static unsigned roll(void) { dice ^= dice << 13; dice ^= dice >> 17; dice ^= dice << 5; return dice; }
static float bell(void) { float s = -6; for (int i = 0; i < 12; i++) s += (roll() >> 8) / 16777216.f; return s; }
void OUT(born)(unsigned seed) {                 // starts it with random numbers
  dice = seed * 2654435761u | 1; for (int i = 0; i < 20; i++) roll();
  for (int i = 0; i < (V + T) * D; i++) W[i] = .02f * bell();
  const float a = 1.f / __builtin_sqrtf(D);
  for (int l = 0; l < L; l++) {
    for (int i = 0; i < 3 * D * D; i++) Wl(W, l, 0)[i] = a * bell();
    for (int i = 0; i < D * D; i++) Wl(W, l, 1)[i] = .5f * a * bell();
    for (int i = 0; i < 4 * D * D; i++) Wl(W, l, 2)[i] = a * bell();
    for (int i = 0; i < 4 * D * D; i++) Wl(W, l, 3)[i] = .25f * a * bell();
  }
}

static void forward(int n, int from) {          // reads the first n pieces of the page, gives scores for the places from `from` on
  const int Q = D / H; const float scale = 1.f / __builtin_sqrtf(Q);
  for (int t = 0; t < n; t++) for (int j = 0; j < D; j++) x[t * D + j] = W[page[t] * D + j] + (kind & 1 ? 0 : W[(V + t) * D + j]);
  for (int l = 0; l < L; l++) {
    float *hl = h + l * T * D, *ql = qkv + l * T * 3 * D, *ol = o + l * T * D, *h2l = h2 + l * T * D, *wl = w + l * T * 4 * D;
    level(x, hl, r + l * T, n);
    if (kind & 2) { glance(hl, near + l * T * D, n); hl = near + l * T * D; }
    zero(ql, n * 3 * D); mul(hl, Wl(W, l, 0), ql, n, D, 3 * D);
    zero(ol, n * D);
    for (int k = 0; k < H; k++) for (int t = 0; t < n; t++) {
      const float far = kind & 1 && k < H - 1 ? 1.f / (2 << 2 * k) : 0;    // one head looks nearby, one farther, one farther still, one anywhere
      float *a = att + ((l * H + k) * T + t) * T, *q = ql + t * 3 * D + k * Q, best = -1e30f, sum = 0;
      for (int s = 0; s <= t; s++) { const float *key = ql + s * 3 * D + D + k * Q; float v = 0; for (int j = 0; j < Q; j++) v += q[j] * key[j]; a[s] = v * scale - far * (t - s); if (a[s] > best) best = a[s]; }
      for (int s = 0; s <= t; s++) { a[s] = power(a[s] - best); sum += a[s]; }
      float *y = ol + t * D + k * Q;
      for (int s = 0; s <= t; s++) { const float *val = ql + s * 3 * D + 2 * D + k * Q; const float v = a[s] /= sum; for (int j = 0; j < Q; j++) y[j] += v * val[j]; }
    }
    mul(ol, Wl(W, l, 1), x, n, D, D);
    level(x, h2l, r2 + l * T, n);
    if (kind & 4) { glance(h2l, near2 + l * T * D, n); h2l = near2 + l * T * D; }
    zero(wl, n * 4 * D); mul(h2l, Wl(W, l, 2), wl, n, D, 4 * D);
    for (int i = 0; i < n * 4 * D; i++) if (wl[i] < 0) wl[i] = 0;
    mul(wl, Wl(W, l, 3), x, n, 4 * D, D);
  }
  level(x, h + L * T * D, r + L * T, n);
  zero(score + from * V, (n - from) * V); mulB(h + (L * T + from) * D, W, score + from * V, n - from, V, D);
}

// Reads one page, compares what it expected with what came, and adds to the gradients. A piece below zero doesn't count.
// Returns the surprise, summed over the page, in units of ln.
float OUT(read)(int n, float share) {
  const int Q = D / H; const float scale = 1.f / __builtin_sqrtf(Q); float surprise = 0;
  forward(n, 0);
  for (int t = 0; t < n; t++) {
    float *s = score + t * V, best = -1e30f, sum = 0; const int next = page[t + 1];
    if (next < 0) { zero(s, V); continue; }
    for (int i = 0; i < V; i++) if (s[i] > best) best = s[i];
    for (int i = 0; i < V; i++) { s[i] = power(s[i] - best); sum += s[i]; }
    for (int i = 0; i < V; i++) s[i] *= share / sum;
    float p = s[next] / share; if (p < 1e-12f) p = 1e-12f;
    union { float f; int i; } u; u.f = p;                              // ln p from the exponent and a short series
    float e = (float)((u.i >> 23) - 127); u.i = (u.i & 0x7fffff) | 0x3f800000; float z = (u.f - 1.f) / (u.f + 1.f), z2 = z * z;
    surprise -= e * .69314718f + 2.f * z * (1.f + z2 * (1.f / 3 + z2 * (1.f / 5 + z2 * (1.f / 7 + z2 / 9))));
    s[next] -= share;
  }
  mulT(score, h + L * T * D, G, n, V, D);
  zero(gs, n * D); mul(score, W, gs, n, V, D);
  zero(g, n * D); level_back(gs, h + L * T * D, r + L * T, g, n);
  for (int l = L - 1; l >= 0; l--) {
    float *hl = h + l * T * D, *ql = qkv + l * T * 3 * D, *ol = o + l * T * D, *h2l = h2 + l * T * D, *wl = w + l * T * 4 * D;
    mulT(wl, g, Wl(G, l, 3), n, 4 * D, D);
    zero(gw, n * 4 * D); mulB(g, Wl(W, l, 3), gw, n, 4 * D, D);
    for (int i = 0; i < n * 4 * D; i++) if (wl[i] <= 0) gw[i] = 0;
    mulT(kind & 4 ? near2 + l * T * D : h2l, gw, Wl(G, l, 2), n, D, 4 * D);
    zero(gs, n * D); mulB(gw, Wl(W, l, 2), gs, n, D, 4 * D); if (kind & 4) glance_back(gs, n); level_back(gs, h2l, r2 + l * T, g, n);
    mulT(ol, g, Wl(G, l, 1), n, D, D);
    zero(gs, n * D); mulB(g, Wl(W, l, 1), gs, n, D, D);
    zero(gq, n * 3 * D);
    for (int k = 0; k < H; k++) for (int t = 0; t < n; t++) {
      const float *a = att + ((l * H + k) * T + t) * T, *go = gs + t * D + k * Q, *q = ql + t * 3 * D + k * Q; float *dq = gq + t * 3 * D + k * Q, mean = 0;
      static float ga[1024];
      for (int s = 0; s <= t; s++) { const float *val = ql + s * 3 * D + 2 * D + k * Q; float v = 0; for (int j = 0; j < Q; j++) v += go[j] * val[j]; ga[s] = v; mean += v * a[s]; }
      for (int s = 0; s <= t; s++) {
        const float v = a[s] * (ga[s] - mean) * scale, u = a[s]; const float *key = ql + s * 3 * D + D + k * Q; float *dk = gq + s * 3 * D + D + k * Q, *dv = gq + s * 3 * D + 2 * D + k * Q;
        for (int j = 0; j < Q; j++) dq[j] += v * key[j];
        for (int j = 0; j < Q; j++) dk[j] += v * q[j];
        for (int j = 0; j < Q; j++) dv[j] += u * go[j];
      }
    }
    mulT(kind & 2 ? near + l * T * D : hl, gq, Wl(G, l, 0), n, D, 3 * D);
    zero(gs, n * D); mulB(gq, Wl(W, l, 0), gs, n, D, 3 * D); if (kind & 2) glance_back(gs, n); level_back(gs, hl, r + l * T, g, n);
  }
  for (int t = 0; t < n; t++) for (int j = 0; j < D; j++) { G[page[t] * D + j] += g[t * D + j]; if (!(kind & 1)) G[(V + t) * D + j] += g[t * D + j]; }
  return surprise;
}

// Muon (Keller Jordan and others, 2024): turns a matrix of gradients into one that pushes equally hard in every direction.
static float *mx, *ma, *mb, *my;
static void even(float *restrict m, int rows, int cols, int rounds) {   // m is rows x cols; works on the short side
  const int turned = rows > cols, a = turned ? cols : rows, b = turned ? rows : cols;
  float s = 1e-12f; for (int i = 0; i < rows * cols; i++) s += m[i] * m[i];
  s = 1.f / __builtin_sqrtf(s);
  for (int i = 0; i < rows; i++) for (int j = 0; j < cols; j++) mx[turned ? j * b + i : i * b + j] = m[i * cols + j] * s;
  for (int k = 0; k < rounds; k++) {
    zero(ma, a * a); mulB(mx, mx, ma, a, a, b);
    zero(mb, a * a); mul(ma, ma, mb, a, a, a);
    for (int i = 0; i < a * a; i++) mb[i] = 2.0315f * mb[i] - 4.7750f * ma[i];
    for (int i = 0; i < a; i++) mb[i * a + i] += 3.4445f;
    zero(my, a * b); mul(mb, mx, my, a, a, b);
    float *z = mx; mx = my; my = z;
  }
  for (int i = 0; i < rows; i++) for (int j = 0; j < cols; j++) m[i * cols + j] = mx[turned ? j * b + i : i * b + j];
}

// b1 = 1 - .9^t, b2 = 1 - .99^t. With turn > 0 the matrices inside the layers go by Muon at that rate, the rest by AdamW.
void OUT(step)(float rate, float decay, float b1, float b2, float turn) {
  const int inner = turn > 0 ? (V + T) * D : N;
  double all = 0; for (int i = 0; i < N; i++) all += G[i] * G[i];
  const float size = __builtin_sqrtf((float)all), clip = size > 1.f ? 1.f / size : 1.f, keep = 1.f - rate * decay;
  for (int i = 0; i < inner; i++) {
    const float d = G[i] * clip;
    M[i] += .1f * (d - M[i]); S[i] += .01f * (d * d - S[i]);
    W[i] = W[i] * keep - rate * (M[i] / b1) / (__builtin_sqrtf(S[i] / b2) + 1e-8f);
  }
  if (turn > 0) {
    if (!mx) { mx = room(16l * D * D); my = room(16l * D * D); ma = room(4l * D * D); mb = room(4l * D * D); }
    const float hold = 1.f - turn * decay;
    for (int l = 0; l < L; l++) for (int k = 0; k < 4; k++) {
      const int rows = k == 3 ? 4 * D : D, cols = k == 0 ? 3 * D : k == 2 ? 4 * D : D;
      float *w = Wl(W, l, k), *d = Wl(G, l, k), *m = Wl(M, l, k), *v = Wl(S, l, k);
      for (int i = 0; i < rows * cols; i++) { m[i] = .95f * m[i] + d[i]; v[i] = d[i] + .95f * m[i]; }
      even(v, rows, cols, 5);
      for (int i = 0; i < rows * cols; i++) w[i] = w[i] * hold - turn * v[i];
    }
  }
  zero(G, N);
}

float *OUT(next)(int n) { forward(n, n - 1); return score + (n - 1) * V; }   // scores for the piece after the first n
