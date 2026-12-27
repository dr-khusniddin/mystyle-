// Фон «шёлк»: медленно движущиеся складки ткани. Рисуется видеокартой в уменьшенном размере, чтобы не греть телефон.
(function () {
    'use strict';
    const cv = document.getElementById('silk');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gl = cv && cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return;                                    // останется спокойный градиент из style.css
    const vs = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    const fs = `precision highp float;
uniform vec2 r; uniform float t; uniform float day;
float H(vec2 p){
    float w = sin(p.x*.9 + t*.11)*.9 + sin(p.x*1.7 - p.y*.6 - t*.07)*.45 + sin(p.y*1.3 + t*.05)*.35;
    float a = sin(p.y*3.1 + w*1.5 + t*.10);
    float b = sin(p.y*6.3 - p.x*1.1 + w*2.3 - t*.08)*.42;
    float c = sin(p.y*12.5 + p.x*2.1 + w*3.4 + t*.06)*.13*(.5+.5*sin(p.x*1.3+t*.04));
    return a + b + c;
}
float N(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
    vec2 u = (gl_FragCoord.xy - .5*r)/min(r.x, r.y*1.4);
    float s = sin(.42), c = cos(.42);
    vec2 p = mat2(c,-s,s,c)*u*2.5 + vec2(1.7,.6);
    float e = .012, h = H(p);
    vec2 g = vec2(H(p+vec2(e,0.))-h, H(p+vec2(0.,e))-h)/e;
    vec3 n = normalize(vec3(-g*.24, 1.));
    float d = max(dot(n, normalize(vec3(-.25,.75,.55))), 0.);
    float hi = pow(max(dot(n, normalize(vec3(-.1,.62,.78))), 0.), 14.);
    float v = smoothstep(-1.5, 1.4, h);
    float big = .55 + .45*sin(p.x*.8 - p.y*.55 + t*.06);
    vec3 k = mix(vec3(.004,.040,.058), vec3(.030,.205,.262), smoothstep(.15,.95,d)*(.35+.65*v));
    k += vec3(.080,.300,.365)*hi*(.25+.55*v)*big;
    vec3 l = mix(vec3(.66,.80,.84), vec3(.90,.965,.975), d*.75+v*.3) + .06*hi;
    k = mix(k, l, day);
    k += (N(gl_FragCoord.xy)-.5)*mix(.030,.018,day);
    gl_FragColor = vec4(k, 1.);
}`;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(pr, 'a');
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const R = gl.getUniformLocation(pr, 'r'), TT = gl.getUniformLocation(pr, 't'), D = gl.getUniformLocation(pr, 'day');
    const isDay = () => document.documentElement.dataset.theme === 'light' ? 1 : 0;
    let day = isDay(), last = 0, time = 12, stop = false;

    function size() {
        const k = Math.min(.6, 900 / Math.max(innerWidth, innerHeight));
        cv.width = Math.round(cv.clientWidth * k); cv.height = Math.round(cv.clientHeight * k);
        gl.viewport(0, 0, cv.width, cv.height);
        draw();
    }
    function draw() { gl.uniform2f(R, cv.width, cv.height); gl.uniform1f(TT, time); gl.uniform1f(D, day); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    function frame(now) {
        if (stop) return;
        requestAnimationFrame(frame);
        if (document.hidden || now - last < 32) return;       // не чаще 30 кадров в секунду
        const dt = Math.min(.1, (now - last) / 1000);
        last = now; time += dt * 1.5;
        day += (isDay() - day) * Math.min(1, dt * 2.5);
        draw();
    }
    cv.addEventListener('webglcontextlost', () => { stop = true; cv.hidden = true; });
    let w = 0;
    addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; size(); } });
    w = innerWidth; size();
    cv.classList.add('ready');
    if (calm) new MutationObserver(() => { day = isDay(); draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    else requestAnimationFrame(frame);
})();
