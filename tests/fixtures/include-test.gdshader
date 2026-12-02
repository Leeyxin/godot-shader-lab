shader_type canvas_item;
#include "palette.gdshaderinc"
uniform sampler2D image;
uniform bool enabled = true;
uniform vec2 offset = vec2(0.1, 0.2);
void fragment() {
    vec4 base = texture(image, UV + offset);
    COLOR = enabled ? vec4(palette(UV), 1.0) : base;
}
