/** Raymarched liquid chrome. Modes: 0 beads and body, 1 the twelve months, 2 the app mark. */
export const FRAGMENT = `precision highp float;
uniform vec2 R; uniform float T, S, F; uniform int M; uniform vec4 B[21], TN; uniform float K[12]; uniform vec3 C;
vec3 cell; float amt;
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float cone(vec3 p, vec3 a, vec3 b, float ra, float rb){ vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.); return length(q - d * h) - mix(ra, rb, h); }
float map(vec3 p){
  float d = 9.;
  if (M == 0) {
    for (int i = 0; i < 21; i++) {
      if (B[i].w < .004) continue;
      vec2 a = abs(p.xy - B[i].xy); if (max(a.x, a.y) > B[i].w + .34 * S + .2) continue;
      d = smin(d, length(p - B[i].xyz) - B[i].w, i < 8 ? .02 : .2 * S);
    }
    return d + .008 * S * sin(p.x * 9. / S + T * 1.3) * sin(p.y * 8. / S - T) * sin(p.z * 9. / S + T);
  }
  if (M == 1) {
    vec3 q = p - cell; float s = .055 + .085 * amt, a = T * .4 + cell.x * 9. + cell.y * 5.;
    d = length(q) - s;
    for (int i = 0; i < 5; i++) {
      float f = float(i), on = clamp(amt * 6. - f, 0., 1.);
      vec3 o = vec3(cos(a + f * 2.4), sin(a * .8 + f * 1.9), sin(a + f)) * s * 1.05;
      if (on > .01) d = smin(d, length(q - o) - s * .62 * on, .09);
    }
    return d;
  }
  vec3 q = p / .62; float w = .04 * sin(T * 1.6);
  d = smin(cone(q, vec3(-.62, .62 + w, 0.), vec3(0., -.55, 0.), .25, .22), cone(q, vec3(.62, .62 - w, 0.), vec3(0., -.55, 0.), .25, .22), .3);
  return d * .62;
}
vec3 env(vec3 d){
  float y = d.y + .07 * sin(d.x * 2.2 + T * .3), x = d.x + .05 * sin(d.y * 3. - T * .25);
  vec3 sky = mix(vec3(1., .98, .96), mix(C, vec3(1.), .48), smoothstep(.02, .42, y));
  sky = mix(sky, C * .84, smoothstep(.38, .98, y));
  vec3 land = mix(C * .04 + .008, C * .42, smoothstep(-.05, -.5, y));
  land = mix(land, mix(C, vec3(1.), .12), smoothstep(-.42, -.95, y));
  vec3 c = mix(land, sky, smoothstep(-.035, .035, y));
  vec2 w = abs(vec2(x + .3, y - .62)) - vec2(.2, .13);
  c = mix(c, vec3(1.2), smoothstep(.05, -.03, length(max(w, 0.)) + min(max(w.x, w.y), 0.)));
  c += vec3(.5, .62, 1.) * .7 * smoothstep(.13, .0, abs(x - .76)) * smoothstep(-.6, .1, y);
  c += vec3(.25, .4, 1.) * .4 * smoothstep(.2, 0., abs(y + .62)) * smoothstep(.1, -.6, x);
  return mix(c, dot(c, vec3(.3, .55, .15)) * TN.rgb, TN.a);
}
void main(){
  float s = 2. / R.x; vec2 u = (gl_FragCoord.xy - .5 * R) * s;
  cell = vec3(0.); amt = 0.;
  if (M == 1) {
    float ch = 2. * R.y / R.x / 4.; vec2 g = clamp(vec2(floor((u.x + 1.) * 1.5), floor((R.y * s * .5 - u.y) / ch)), vec2(0.), vec2(2., 3.));
    cell = vec3((g.x + .5) / 1.5 - 1., R.y * s * .5 - (g.y + .42) * ch, 0.);
    int id = int(g.y * 3. + g.x + .5); for (int i = 0; i < 12; i++) if (i == id) amt = K[i];
  }
  vec3 p = vec3(u, 1.), q = p; float near = 9.; bool hit = false;
  for (int i = 0; i < 46; i++) {
    float d = map(p); if (d < near) { near = d; q = p; }
    if (d < .0015) { hit = true; break; }
    p.z -= d * .92; if (p.z < -1.) break;
  }
  float r = M == 1 ? .13 : M == 0 ? .2 * S : .2;
  float sh = .4 * smoothstep(r, -.1, map(vec3(u + vec2(-.25, .55) * r, 0.)));
  vec4 o = vec4(C * .3 * sh, sh);
  float cover = hit ? 1. : smoothstep(1.7 * s, 0., near);
  if (cover > 0.) {
    p = q; vec2 e = vec2(1., -1.) * .0025;
    vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
    vec3 c = env(reflect(vec3(0., 0., -1.), n));
    float f = 1. - max(n.z, 0.);
    vec3 film = .5 + .5 * cos(6.283 * (n.z * 1.25 + n.y * .3 + vec3(0., .33, .67)));
    c = mix(c, c * (.55 + film), F * smoothstep(.1, .8, f));
    c += pow(max(dot(n, normalize(vec3(-.45, .7, .62))), 0.), 90.) * .8;
    o = mix(o, vec4(min(c, 1.), 1.), cover);
  }
  gl_FragColor = o;
}`;
