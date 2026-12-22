/*!
 * grain.js — full-page grey noise behind the whole site that only changes while the mouse moves.
 * Standing still = frozen image. Moving = the noise gets fed a new parameter.
 * Settings: src/data/settings.json → "grain" (window.__SITE_GRAIN, written by BaseLayout).
 * Visitors can switch it off with the header button (#grain-toggle; remembered in localStorage "grain").
 * The editor adjusts it live: window.__grain.set({...}).
 */
(function () {
  'use strict';
  if (window.__grain) return;   // once per visit (the page swaps of the site keep it)

  var SPEED = { static: 0.25, drift: 0.004, scrub: 0, smoke: 0.003 };
  var MODE_ID = { static: 0, drift: 1, scrub: 2, smoke: 3 };
  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var FRAG = [
    'precision highp float;',
    'uniform vec2 u_res; uniform float u_t; uniform vec2 u_m; uniform float u_grain;',
    'uniform int u_mode; uniform float u_base; uniform float u_amp;',
    'float hash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }',
    'float vnoise(vec3 p){',
    '  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);',
    '  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),',
    '             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);',
    '}',
    'float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec3(17.1,9.2,3.7); a*=.5; } return s; }',
    'void main(){',
    '  vec2 cell = floor(gl_FragCoord.xy / u_grain);',
    '  vec2 uv = gl_FragCoord.xy / u_res.y;',
    '  float t = mod(u_t, 997.);',
    '  float v;',
    '  if (u_mode == 0) {',
    '    v = hash(vec3(cell, floor(t)));',
    '  } else if (u_mode == 1) {',
    '    float n = fbm(vec3(uv*2.6, t));',
    '    float g = hash(vec3(cell, floor(t*60.)));',
    '    v = mix(smoothstep(.15,.85,n), g, .45);',
    '  } else if (u_mode == 2) {',
    '    vec3 q = vec3(uv*2.6 + vec2(u_m.y,-u_m.x)*.8, u_m.x*1.7 + u_m.y*1.1);',
    '    float n = fbm(q);',
    '    float g = hash(vec3(cell, floor(u_m.x*90.) + floor(u_m.y*90.)*131.));',
    '    v = mix(smoothstep(.15,.85,n), g, .45);',
    '  } else {',
    '    vec2 w = vec2(fbm(vec3(uv*1.8, t*.6)), fbm(vec3(uv*1.8+5.2, t*.6+1.3)));',
    '    float n = fbm(vec3(uv*1.8 + w*1.8, t*.4));',
    '    float g = hash(vec3(cell, floor(t*60.)));',
    '    v = mix(smoothstep(.2,.8,n), g, .4);',
    '  }',
    '  gl_FragColor = vec4(vec3(clamp(u_base + (v-.5)*u_amp, 0., 1.)), 1.);',
    '}'
  ].join('\n');

  var cfg = Object.assign({ enabled: true, visitorToggle: true, mode: 'static', grain: 1.5, speed: 1,
    light: { base: 0.9, amp: 0.14 }, dark: { base: 0.11, amp: 0.2 } }, window.__SITE_GRAIN || {});
  var canvas = null, gl = null, U = {}, raf = 0, dirty = true;
  var dpr = 1, t = Math.random() * 100, mx = 0.5, my = 0.5, last = null;

  function dark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function visitorOff() { return cfg.visitorToggle && localStorage.getItem('grain') === 'off'; }
  function wanted() { return cfg.enabled && !visitorOff(); }

  function sh(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function start() {
    if (canvas) return true;
    canvas = document.createElement('canvas');
    canvas.id = 'grain-bg';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1';
    gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) { canvas = null; return false; }
    try {
      var prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog); gl.useProgram(prog);
    } catch (e) { canvas = null; gl = null; return false; }
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var prog2 = gl.getParameter(gl.CURRENT_PROGRAM);
    var loc = gl.getAttribLocation(prog2, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['u_res', 'u_t', 'u_m', 'u_grain', 'u_mode', 'u_base', 'u_amp'].forEach(function (n) { U[n] = gl.getUniformLocation(prog2, n); });
    // on <html>, outside <body>: the site's page changes swap the body, the background stays
    document.documentElement.prepend(canvas);
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onLeave);
    raf = requestAnimationFrame(draw);
    return true;
  }
  function stop() {
    if (!canvas) return;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('mouseleave', onLeave);
    canvas.remove(); canvas = null; gl = null;
  }
  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    dirty = true;
  }
  function onMove(e) {
    var x = e.clientX, y = e.clientY;
    if (last) t += Math.hypot(x - last.x, y - last.y) * (SPEED[cfg.mode] || 0) * cfg.speed;
    last = { x: x, y: y };
    mx = x / innerWidth; my = y / innerHeight;
    dirty = true;
  }
  function onLeave() { last = null; }
  function draw() {
    raf = requestAnimationFrame(draw);
    if (!dirty || !gl) return;      // nothing moved -> the image stays frozen, no GPU work
    dirty = false;
    var tone = dark() ? cfg.dark : cfg.light;
    gl.uniform2f(U.u_res, canvas.width, canvas.height);
    gl.uniform1f(U.u_t, t);
    gl.uniform2f(U.u_m, mx, my);
    gl.uniform1f(U.u_grain, Math.max(1, cfg.grain * dpr));
    gl.uniform1i(U.u_mode, MODE_ID[cfg.mode] != null ? MODE_ID[cfg.mode] : 0);
    gl.uniform1f(U.u_base, tone.base);
    gl.uniform1f(U.u_amp, tone.amp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function apply() {
    var on = wanted() && start();
    if (!wanted()) stop();
    document.documentElement.classList.toggle('grain-on', !!on);
    var btn = document.getElementById('grain-toggle');
    if (btn) {
      btn.hidden = !(cfg.enabled && cfg.visitorToggle);
      btn.textContent = visitorOff() ? '◌' : '◍';
      btn.title = visitorOff() ? 'Grain on' : 'Grain off';
      btn.setAttribute('aria-pressed', String(!visitorOff()));
    }
    dirty = true;
  }

  window.__grain = {
    get: function () { return JSON.parse(JSON.stringify(cfg)); },
    set: function (o) { Object.assign(cfg, o); apply(); },
  };
  // the theme switch (light / dark) changes the grain's tone
  new MutationObserver(function () { dirty = true; }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  function bind() {
    var btn = document.getElementById('grain-toggle');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () {
        localStorage.setItem('grain', visitorOff() ? 'on' : 'off');
        apply();
      });
    }
    apply();
  }
  document.addEventListener('astro:page-load', bind);
  document.addEventListener('astro:after-swap', apply);   // the swap resets the classes of <html>
  bind();
})();
