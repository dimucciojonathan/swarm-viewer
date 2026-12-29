// The look both views share: size, far-side fade, and the globe's surface.
import * as THREE from './three/three.module.js'

THREE.ColorManagement.enabled = false // the shaders write screen colors directly
export const R = 100
// things on the far side fade, so the front reads clearly
export const FADE = `float facing(vec3 p){ vec3 c = normalize(cameraPosition); float d = dot(normalize(p), c); float h = ${R.toFixed(1)} / length(cameraPosition); return smoothstep(h - .75, h + .02, d); }`

/** On a small globe, a soft light on the surface around each session: { dir, color, reach, power }. Light, not dots, so it can't be taken for activity. */
export function addGlow(scene, U, lights) {
  const g = new THREE.SphereGeometry(R * 1.002, 128, 96), pos = g.attributes.position, c = new Float32Array(pos.count * 3), at = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    at.fromBufferAttribute(pos, i).normalize()
    for (const l of lights) { const w = l.power * Math.exp(-((at.angleTo(l.dir) / l.reach) ** 2)); c[i * 3] += l.color.r * w; c[i * 3 + 1] += l.color.g * w; c[i * 3 + 2] += l.color.b * w }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  scene.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 color; varying vec3 c; ${FADE} void main(){ c = color * (.1 + .9 * facing(position)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec3 c; float grain(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5) - .5; } void main(){ gl_FragColor = vec4(c + grain(gl_FragCoord.xy) * .008, 1.); }`,
  })))
}

export function addSkin(scene, U) {
  // the globe itself: a faint skin of dots and a soft edge
  {
    const n = 5200, p = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963
      p.set([Math.cos(a) * r * R * 0.985, y * R * 0.985, Math.sin(a) * r * R * 0.985], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    scene.add(new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false,
      vertexShader: `uniform float px; varying float a; ${FADE} void main(){ vec4 m = modelViewMatrix * vec4(position,1.); a = .10 + .62 * facing(position); gl_PointSize = px * clamp(620. / -m.z, 1.7, 3.4); gl_Position = projectionMatrix * m; }`,
      fragmentShader: `varying float a; void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(.42,.53,.66, a); }`,
    })))
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.0, 96, 64), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `varying vec3 n; varying vec3 v; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); v = normalize(-m.xyz); gl_Position = projectionMatrix * m; }`,
      fragmentShader: `varying vec3 n; varying vec3 v; void main(){ float f = pow(1. - max(dot(n, v), 0.), 3.2); gl_FragColor = vec4(mix(vec3(.035,.058,.085), vec3(.30,.43,.58), f), .30 + .34 * f); }`,
    })))
  }
}
