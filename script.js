const fireShaderVertex = `
    attribute vec2 position;
    varying vec2 vUv;

    void main() {
        vUv = position * 0.5 + 0.5;
        gl_Position = vec4(position, 0.0, 1.0);
    }
`;

// Modified fragment shader to output alpha
const fireShaderFragment = `
    precision highp float;
    uniform float time;
    uniform vec2 resolution;
    varying vec2 vUv;

    // Simplex noise implementation (simplified for fire effect)
    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

    float snoise(vec3 v) {
        const vec2 C = vec2(1.0/6.0, 1.0/3.0);
        const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

        vec3 i  = floor(v + dot(v, C.yyy));
        vec3 x0 = v - i + dot(i, C.xxx);

        vec3 g = step(x0.yzx, x0.xyz);
        vec3 l = 1.0 - g;
        vec3 i1 = min(g.xyz, l.zxy);
        vec3 i2 = max(g.xyz, l.zxy);

        vec3 x1 = x0 - i1 + C.xxx;
        vec3 x2 = x0 - i2 + C.yyy;
        vec3 x3 = x0 - D.yyy;

        i = mod289(i);
        vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));

        float n_ = 0.142857142857;
        vec3  ns = n_ * D.wyz - D.xzx;

        vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

        vec4 x_ = floor(j * ns.z);
        vec4 y_ = floor(j - 7.0 * x_);

        vec4 x = x_ *ns.x + ns.yyyy;
        vec4 y = y_ *ns.x + ns.yyyy;
        vec4 h = 1.0 - abs(x) - abs(y);

        vec4 b0 = vec4(x.xy, y.xy);
        vec4 b1 = vec4(x.zw, y.zw);

        vec4 s0 = floor(b0)*2.0 + 1.0;
        vec4 s1 = floor(b1)*2.0 + 1.0;
        vec4 sh = -step(h, vec4(0.0));

        vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
        vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;

        vec3 p0 = vec3(a0.xy, h.x);
        vec3 p1 = vec3(a0.zw, h.y);
        vec3 p2 = vec3(a1.xy, h.z);
        vec3 p3 = vec3(a1.zw, h.w);

        vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
        p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;

        vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
        m = m * m;
        return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }

    void main() {
        vec2 uv = vUv;
        uv.y = 1.0 - uv.y; // Flip Y for proper fire direction

        // Animate fire with movement
        float speed = 0.5;
        float scale = 5.0;
        float timeFactor = time * speed;

        // Create noise patterns for fire
        vec3 p = vec3(uv * scale, timeFactor);
        float noise1 = snoise(p);
        float noise2 = snoise(p * 1.3 + vec3(0.0, -timeFactor * 0.7, 0.0));
        float noise3 = snoise(p * 2.1 + vec3(0.0, -timeFactor * 0.5, 0.0));

        // Combine noises
        float combinedNoise = (noise1 + noise2 * 0.5 + noise3 * 0.25) * 0.8;

        // Create fire shape
        float fire = smoothstep(0.3, 0.8, uv.y + combinedNoise * 0.3);
        fire = pow(fire, 2.0);

        // Create color gradient
        vec3 color = mix(
            vec3(0.1, 0.1, 0.1),
            mix(
                vec3(1.0, 0.5, 0.1),
                mix(
                    vec3(1.0, 0.9, 0.1),
                    vec3(1.0, 0.9, 0.7),
                    fire * 1.5
                ),
                fire
            ),
            fire
        );

        // Add ember highlights
        float ember = pow(snoise(p * 5.0 + vec3(0.0, -timeFactor * 2.0, 0.0)), 4.0);
        color += ember * 0.5;

        // Use the fire intensity as alpha
        // Clamp fire intensity to [0, 1] range for alpha
        float alpha = clamp(fire * 1.2, 0.0, 1.0); // Adjust multiplier for desired transparency
        
        // Output color with calculated alpha
        gl_FragColor = vec4(color, alpha);
    }
`;

class FireShader {
    constructor(container) {
        this.container = container;
        this.canvas = document.createElement('canvas');
        this.container.appendChild(this.canvas);

        this.time = 0;
        this.initialized = false;

        this.initWebGL();
        if (this.initialized) {
            window.addEventListener('resize', this.onResize.bind(this));
            this.onResize(); // Initial size setup
            this.render();
        }
    }

    initWebGL() {
        try {
            this.gl = this.canvas.getContext('webgl', { alpha: true }) || this.canvas.getContext('experimental-webgl', { alpha: true });
            if (!this.gl) {
                console.error("WebGL not supported");
                return;
            }

            const vertexShader = this.compileShader(this.gl.VERTEX_SHADER, fireShaderVertex);
            const fragmentShader = this.compileShader(this.gl.FRAGMENT_SHADER, fireShaderFragment);

            if (!vertexShader || !fragmentShader) {
                 console.error("Failed to compile shaders");
                 return;
            }

            this.program = this.gl.createProgram();
            this.gl.attachShader(this.program, vertexShader);
            this.gl.attachShader(this.program, fragmentShader);
            this.gl.linkProgram(this.program);

            if (!this.gl.getProgramParameter(this.program, this.gl.LINK_STATUS)) {
                console.error("Shader program failed to link:", this.gl.getProgramInfoLog(this.program));
                // Cleanup
                this.gl.deleteProgram(this.program);
                this.gl.deleteShader(vertexShader);
                this.gl.deleteShader(fragmentShader);
                this.program = null;
                return;
            }

            // Enable blending for transparency
            this.gl.enable(this.gl.BLEND);
            this.gl.blendFunc(this.gl.SRC_ALPHA, this.gl.ONE_MINUS_SRC_ALPHA);

            this.positionAttributeLocation = this.gl.getAttribLocation(this.program, "position");
            this.timeUniformLocation = this.gl.getUniformLocation(this.program, "time");
            this.resolutionUniformLocation = this.gl.getUniformLocation(this.program, "resolution");

            const positionBuffer = this.gl.createBuffer();
            this.gl.bindBuffer(this.gl.ARRAY_BUFFER, positionBuffer);

            // Vertices for a square that covers the whole canvas
            const positions = [
                -1, -1,
                 1, -1,
                -1,  1,
                 1,  1
            ];
            this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(positions), this.gl.STATIC_DRAW);

            this.initialized = true;
        } catch (e) {
            console.error("FireShader initialization failed:", e);
            this.initialized = false; // Ensure initialized is false on error
        }
    }

    compileShader(type, source) {
        const shader = this.gl.createShader(type);
        this.gl.shaderSource(shader, source);
        this.gl.compileShader(shader);

        if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
            console.error("Shader compilation error:", this.gl.getShaderInfoLog(shader));
            this.gl.deleteShader(shader);
            return null;
        }

        return shader;
    }

    onResize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        if (this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas.width = width;
            this.canvas.height = height;
        }
    }

    render(timestamp = 0) {
        if (!this.initialized || !this.gl || !this.program) {
             // Re-check initialization status
             return;
        }

        this.time = timestamp / 1000;

        this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        // Clear with a fully transparent color
        this.gl.clearColor(0, 0, 0, 0);
        this.gl.clear(this.gl.COLOR_BUFFER_BIT);

        this.gl.useProgram(this.program);

        this.gl.enableVertexAttribArray(this.positionAttributeLocation);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.gl.getParameter(this.gl.ARRAY_BUFFER_BINDING)); // Re-bind the position buffer
        this.gl.vertexAttribPointer(this.positionAttributeLocation, 2, this.gl.FLOAT, false, 0, 0);

        this.gl.uniform1f(this.timeUniformLocation, this.time);
        this.gl.uniform2f(this.resolutionUniformLocation, this.canvas.width, this.canvas.height);

        this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);

        // Only request the next frame if initialized
        if (this.initialized) {
             requestAnimationFrame(this.render.bind(this));
        }
    }
}

// Initialize fire shader when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    const fireContainer = document.querySelector('.fire-container');
    if (fireContainer) {
        // Remove existing fire layers (in case of re-initialization)
        while (fireContainer.firstChild) {
            fireContainer.removeChild(fireContainer.firstChild);
        }

        // Create WebGL-based fire effect
        new FireShader(fireContainer);
    } else {
        console.error("Fire container element not found!");
    }
});

