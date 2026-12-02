export const examples = [
  {
    id: 'aurora', name: '流动极光', english: 'Aurora', mode: 'canvas_item', color: 'aurora',
    description: '用 UV 和 TIME 绘制流动的光带。试着调节速度与色彩。',
    code: `shader_type canvas_item;

// 原生 Godot Shader · 改动后自动运行
uniform float speed : hint_range(0.0, 2.0, 0.01) = 0.35;
uniform float ribbons : hint_range(1.0, 8.0, 0.1) = 3.0;
uniform vec4 mint : source_color = vec4(0.27, 0.96, 0.71, 1.0);
uniform vec4 violet : source_color = vec4(0.42, 0.27, 0.95, 1.0);

void fragment() {
    vec2 p = UV * 2.0 - 1.0;
    float t = TIME * speed;
    float wave = sin(p.x * ribbons + t)
               + sin(p.y * 2.0 - t * 0.7) * 0.65;
    float fold = sin(wave * 2.2 + p.y * 2.0 + t);
    float glow = pow(0.5 + 0.5 * fold, 2.0);
    vec3 color = mix(violet.rgb, mint.rgb,
                     0.5 + 0.5 * sin(wave + p.x));
    color *= 0.16 + glow * 0.95;
    color += vec3(0.02, 0.03, 0.06);
    color *= 1.0 - length(p) * 0.22;
    COLOR = vec4(color, 1.0);
}`
  },
  {
    id: 'ripple', name: '水波涟漪', english: 'Ripple', mode: 'canvas_item', color: 'ripple',
    description: '径向距离形成同心波纹。使用原生 UV、TIME 和颜色参数。',
    code: `shader_type canvas_item;

uniform float speed : hint_range(0.0, 4.0, 0.01) = 1.0;
uniform float frequency : hint_range(5.0, 60.0, 1.0) = 28.0;
uniform vec4 tint : source_color = vec4(0.18, 0.65, 0.95, 1.0);

void fragment() {
    vec2 p = UV - 0.5;
    float d = length(p);
    float wave = sin(d * frequency - TIME * speed * 3.0);
    float light = pow(0.5 + 0.5 * wave, 6.0);
    vec3 col = tint.rgb * (0.16 + light * 0.84);
    col += vec3(0.1, 0.15, 0.2) * exp(-d * 5.0);
    COLOR = vec4(col, 1.0);
}`
  },
  {
    id: 'dissolve', name: '噪声溶解', english: 'Dissolve', mode: 'canvas_item', color: 'dissolve',
    description: '上传一张图片，再拖动 progress 查看溶解边缘。',
    code: `shader_type canvas_item;

uniform float progress : hint_range(0.0, 1.0, 0.01) = 0.35;
uniform float edge_width : hint_range(0.01, 0.2, 0.01) = 0.06;
uniform vec4 edge_color : source_color = vec4(1.0, 0.55, 0.15, 1.0);

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)),
                   hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void fragment() {
    vec4 tex = texture(TEXTURE, UV);
    float n = noise(UV * 12.0);
    float visible = step(progress, n);
    float edge = 1.0 - smoothstep(progress, progress + edge_width, n);
    COLOR = vec4(mix(tex.rgb, edge_color.rgb, edge), tex.a * visible);
}`
  },
  {
    id: 'hologram', name: '全息材质', english: 'Hologram', mode: 'spatial', color: 'hologram',
    description: '3D 菲涅耳边缘与扫描线。拖动模型旋转视角，滚轮缩放。',
    code: `shader_type spatial;
render_mode unshaded;

uniform vec4 tint : source_color = vec4(0.3, 0.9, 0.78, 1.0);
uniform float scan_speed : hint_range(0.0, 3.0, 0.01) = 0.6;
uniform float rim_power : hint_range(0.5, 6.0, 0.1) = 2.5;

void fragment() {
    float rim = pow(1.0 - max(dot(NORMAL, VIEW), 0.0), rim_power);
    float scan = sin(UV.y * 160.0 - TIME * scan_speed * 8.0);
    float band = smoothstep(0.6, 1.0, scan);
    ALBEDO = tint.rgb * (0.12 + rim * 1.3 + band * 0.2);
}`
  },
  {
    id: 'waves', name: '顶点波浪', english: 'Vertex waves', mode: 'spatial', color: 'waves',
    description: 'vertex() 改变真实网格。选择平面可观察顶点位移。',
    code: `shader_type spatial;
render_mode cull_disabled;

uniform float amplitude : hint_range(0.0, 0.4, 0.01) = 0.12;
uniform float frequency : hint_range(1.0, 12.0, 0.1) = 6.0;
uniform vec4 tint : source_color = vec4(0.54, 0.4, 0.92, 1.0);

void vertex() {
    float phase = VERTEX.x * frequency + TIME * 1.5;
    VERTEX += NORMAL * sin(phase) * amplitude;
}

void fragment() {
    ALBEDO = tint.rgb * (0.7 + 0.3 * sin(UV.y * 30.0));
    METALLIC = 0.35;
    ROUGHNESS = 0.3;
}`
  },
  {
    id: 'blank', name: '空白画布', english: 'Start fresh', mode: 'canvas_item', color: 'blank',
    description: '从一个最简单的 Godot Shader 开始。',
    code: `shader_type canvas_item;

void fragment() {
    COLOR = vec4(UV, 0.5, 1.0);
}`
  }
];
