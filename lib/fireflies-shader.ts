/**
 * The firefly pass from the Unicorn Studio scene (layer speed 0.5, 60fps).
 * uTime is frame-accumulated: elapsed seconds × speed × fps.
 * The gradient pass under it is flat black, so this pass is the whole plate.
 */

export const FIREFLY_VERTEX = `#version 300 es
precision highp float;
in vec3 aVertexPosition;
in vec2 aTextureCoord;
out vec2 vTextureCoord;
out vec3 vVertexPosition;
void main() {
  gl_Position = vec4(aVertexPosition, 1.0);
  vTextureCoord = aTextureCoord;
  vVertexPosition = aVertexPosition;
}
`;

export const FIREFLY_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;

in vec2 vTextureCoord;

uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform float uTime;

out vec4 fragColor;

uvec2 pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.y * 1664525u + 1013904223u;
  v.y += v.x * v.x * 1664525u + 1013904223u;
  v ^= v >> 16;
  v.x += v.y * v.y * 1664525u + 1013904223u;
  v.y += v.x * v.x * 1664525u + 1013904223u;
  return v;
}

float randFibo(vec2 p) {
  uvec2 v = floatBitsToUint(p);
  v = pcg2d(v);
  uint r = v.x ^ v.y;
  return float(r) / float(0xffffffffu);
}

float deband() {
  return (randFibo(gl_FragCoord.xy) - 0.5) / 255.0;
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uvAspect = vec2(vTextureCoord.x * aspect, vTextureCoord.y);
  vec2 center = vec2(0.4714814814814815, 0.5648148148148148);
  vec2 centerAspect = vec2(center.x * aspect, center.y);
  float tSec = uTime * 0.03333;
  float interval = mix(1.1, 4.2, 0.3500);
  float totalTarget = mix(3.0, 11.0, 0.5000);
  float maxDrift = mix(0.12, 0.45, 0.5000);
  float baseRadius = mix(0.010, 0.040, 0.0000);
  float pulseRateBase = mix(0.35, 1.5, 0.1000);

  vec3 accumColor = vec3(0.0);
  float accumAlpha = 0.0;
  const int MAX_FIREFLIES = 11;

  for (int i = 0; i < MAX_FIREFLIES; i++) {
    float fi = float(i);
    if (fi >= totalTarget) {
      break;
    }
    float birthTime = (i == 0) ? -0.8 : fi * interval;
    float age = tSec - birthTime;
    if (age <= 0.0) {
      continue;
    }
    float birthProgress = smoothstep(0.0, 1.9, age);
    float capFactor = clamp(totalTarget - fi, 0.0, 1.0);
    birthProgress *= capFactor;
    if (birthProgress <= 0.001) {
      continue;
    }

    float seedA = fi * 13.123 + 2.718;
    float seedB = fi * 79.432 + 5.141;
    float seedC = fi * 47.917 + 8.653;
    float randA = fract(sin(seedA) * 43758.5453);
    float randB = fract(sin(seedB) * 43758.5453);
    float randC = fract(sin(seedC) * 43758.5453);

    float tMotion = tSec * 0.28;
    float fx1 = 0.65 + 0.35 * randA;
    float fx2 = 1.25 + 0.40 * randB;
    float fx3 = 0.22 + 0.12 * randC;
    float fy1 = 0.58 + 0.32 * randB;
    float fy2 = 1.15 + 0.45 * randC;
    float fy3 = 0.18 + 0.10 * randA;

    vec2 baseOffset = vec2((randA - 0.5) * 1.5, (randB - 0.5) * 1.5) * maxDrift;
    vec2 wander = vec2(
      sin(tMotion * fx1 + seedA) * 0.55 + sin(tMotion * fx2 + seedB * 2.0) * 0.30 + sin(tMotion * fx3 + seedC) * 0.15,
      cos(tMotion * fy1 + seedB) * 0.55 + cos(tMotion * fy2 + seedC * 2.0) * 0.30 + cos(tMotion * fy3 + seedA) * 0.15
    ) * maxDrift;

    float tFlutter = tSec * (1.8 + randC * 0.9);
    vec2 flutter = vec2(
      sin(tFlutter + seedA * 4.0) * 0.007,
      cos(tFlutter * 1.25 + seedB * 3.5) * 0.011
    );

    vec2 flyPos = centerAspect + baseOffset + wander + flutter;
    float d = length(uvAspect - flyPos);
    float flyPulseFreq = pulseRateBase * (0.80 + 0.42 * randB);
    float pulseTimer = fract(tSec * flyPulseFreq + randA * 6.71);
    float flash = 0.0;
    if (pulseTimer < 0.45) {
      float norm = pulseTimer / 0.45;
      float rise = smoothstep(0.0, 0.28, norm);
      float decay = 1.0 - smoothstep(0.28, 1.0, norm);
      flash = pow(rise * decay, 1.35);
    }
    float restGlow = 0.07 + 0.05 * (0.5 + 0.5 * sin(tSec * 1.4 + seedC * 2.5));
    float pulseBrightness = mix(restGlow, 1.0, flash) * birthProgress;
    float depthScale = 0.72 + 0.52 * randC;
    float r = baseRadius * depthScale;
    float core = pow(1.0 - smoothstep(0.0, r * 0.38, d), 2.2);
    float inner = exp(-(d * d) / (r * r * 1.15));
    float outer = (r * 0.11) / (d + r * 0.38);
    float cutoff = 1.0 - smoothstep(r * 3.5, r * 11.5, d);
    outer *= cutoff;

    vec3 flyCoreCol = vec3(1.0, 0.96, 0.72) * 1.4;
    vec3 flyHaloCol = vec3(0.8588235294117647, 0.7725490196078432, 0.13725490196078433);
    float radianceCore = core * 2.6 + inner * 0.85;
    float radianceHalo = inner * 0.45 + outer * 0.55;
    vec3 flyLight = (flyCoreCol * radianceCore + flyHaloCol * radianceHalo) * pulseBrightness;
    float flyCoverage = (core * 1.0 + inner * 0.75 + outer * 0.35) * pulseBrightness;

    accumColor += flyLight;
    accumAlpha += flyCoverage;
  }

  vec4 bg = texture(uTexture, vTextureCoord);
  vec3 generated = accumColor / max(accumAlpha, 0.001);
  float alpha = clamp(accumAlpha, 0.0, 1.0);
  vec3 finalRgb = mix(bg.rgb, generated, alpha);
  finalRgb += deband();
  fragColor = vec4(clamp(finalRgb, 0.0, 1.0), max(bg.a, alpha));
}
`;
