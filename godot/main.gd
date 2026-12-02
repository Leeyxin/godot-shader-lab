extends Node

var bridge: JavaScriptObject
var callback: JavaScriptObject
var surface := TextureRect.new()
var world := Node3D.new()
var mesh := MeshInstance3D.new()
var camera := Camera3D.new()
var material := ShaderMaterial.new()
var previous: ShaderMaterial
var previous_types := {}
var default_texture: Texture2D
var mode := "canvas_item"
var spinning := true
var elapsed := 0.0
var telemetry := 0.0
var yaw := 0.35
var pitch := 0.2
var distance := 3.6
var uniform_types := {}
var includes := {}

func _ready() -> void:
	Engine.max_fps = 60
	var image := Image.create(256, 256, false, Image.FORMAT_RGBA8)
	for y in range(256):
		for x in range(256):
			var uv := Vector2(x, y) / 255.0
			var col := Color(0.2 + uv.x * 0.6, 0.8 - uv.y * 0.4, 0.7, 1.0)
			if (x / 32 + y / 32) % 2 == 0:
				col = col.lightened(0.12)
			image.set_pixel(x, y, col)
	surface.texture = ImageTexture.create_from_image(image)
	default_texture = surface.texture
	surface.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	surface.stretch_mode = TextureRect.STRETCH_SCALE
	surface.mouse_filter = Control.MOUSE_FILTER_IGNORE
	surface.material = material
	add_child(surface)
	surface.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(world)
	world.add_child(mesh)
	set_mesh("sphere")
	mesh.material_override = material
	world.add_child(camera)
	camera.fov = 42
	update_camera()
	var environment := WorldEnvironment.new()
	environment.environment = Environment.new()
	environment.environment.background_mode = Environment.BG_COLOR
	environment.environment.background_color = Color("11141b")
	environment.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.environment.ambient_light_color = Color("b8c6e4")
	environment.environment.ambient_light_energy = 0.5
	world.add_child(environment)
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-35, -30, 0)
	light.light_energy = 1.6
	world.add_child(light)
	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = Vector3(25, 150, 0)
	fill.light_color = Color("82afef")
	fill.light_energy = 0.7
	world.add_child(fill)
	world.visible = false
	if OS.has_feature("web"):
		bridge = JavaScriptBridge.get_interface("shaderLab")
		callback = JavaScriptBridge.create_callback(receive)
		bridge.connectRuntime(callback)
		notify({"type": "ready", "version": Engine.get_version_info().string})

func notify(data: Dictionary) -> void:
	if bridge:
		bridge.onEvent(JSON.stringify(data))

func receive(args: Array) -> void:
	var message: Dictionary = JSON.parse_string(str(args[0]))
	match message.get("type", ""):
		"compile":
			compile_shader(message)
		"rollback":
			material = previous
			uniform_types = previous_types
			surface.material = material
			mesh.material_override = material
			if previous:
				if previous.shader:
					set_mode("spatial" if previous.shader.get_mode() == Shader.MODE_SPATIAL else "canvas_item")
		"default_texture":
			surface.texture = default_texture
		"uniform":
			set_uniform(message.name, message.value)
		"texture":
			load_texture(message)
		"include":
			var filename: String = message.name
			if filename != filename.get_file() or not filename.ends_with(".gdshaderinc"):
				notify({"type": "error", "message": "include 文件名无效。"})
				return
			var path := "res://" + filename
			var file := FileAccess.open(path, FileAccess.WRITE)
			if not file:
				notify({"type": "error", "message": "无法写入 include 文件。"})
				return
			file.store_string(message.code)
			file.close()
			var resource: ShaderInclude = includes.get(filename, ShaderInclude.new())
			resource.take_over_path(path)
			resource.code = message.code
			includes[filename] = resource
		"mesh":
			set_mesh(message.value)
		"pause":
			Engine.time_scale = 0.0 if message.value else 1.0
		"spin":
			spinning = message.value
		"orbit":
			yaw += float(message.x)
			pitch = clampf(pitch + float(message.y), -1.4, 1.4)
			update_camera()
		"zoom":
			distance = clampf(distance + float(message.value), 2.2, 7.0)
			update_camera()

func compile_shader(message: Dictionary) -> void:
	previous = material
	previous_types = uniform_types.duplicate()
	var shader := Shader.new()
	shader.resource_path = "res://preview_%s.gdshader" % message.id
	shader.code = str(message.code)
	material = ShaderMaterial.new()
	material.shader = shader
	surface.material = material
	mesh.material_override = material
	set_mode("spatial" if shader.get_mode() == Shader.MODE_SPATIAL else "canvas_item")
	# Querying the shader asks the native compiler for the actual uniform schema.
	var schema := shader.get_shader_uniform_list()
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var uniforms := []
	uniform_types.clear()
	for field in schema:
		if int(field.usage) & PROPERTY_USAGE_GROUP:
			continue
		var value: Variant = RenderingServer.shader_get_parameter_default(shader.get_rid(), field.name)
		uniform_types[field.name] = int(field.type)
		uniforms.append({"name": field.name, "type": field.type, "hint": field.hint,
			"hint_string": field.hint_string, "value": json_value(value)})
	notify({"type": "compiled", "id": message.id, "mode": mode, "uniforms": uniforms})

func json_value(value: Variant) -> Variant:
	if value is Color:
		return [value.r, value.g, value.b, value.a]
	if value is Vector2 or value is Vector2i:
		return [value.x, value.y]
	if value is Vector3 or value is Vector3i:
		return [value.x, value.y, value.z]
	if value is Vector4 or value is Vector4i:
		return [value.x, value.y, value.z, value.w]
	if value is Object:
		return null
	return value

func set_uniform(key: String, value: Variant) -> void:
	var kind: int = uniform_types.get(key, TYPE_NIL)
	match kind:
		TYPE_INT: value = int(value)
		TYPE_FLOAT: value = float(value)
		TYPE_VECTOR2: value = Vector2(value[0], value[1])
		TYPE_VECTOR2I: value = Vector2i(value[0], value[1])
		TYPE_VECTOR3: value = Vector3(value[0], value[1], value[2])
		TYPE_VECTOR3I: value = Vector3i(value[0], value[1], value[2])
		TYPE_VECTOR4: value = Vector4(value[0], value[1], value[2], value[3])
		TYPE_VECTOR4I: value = Vector4i(value[0], value[1], value[2], value[3])
		TYPE_COLOR: value = Color(value[0], value[1], value[2], value[3])
	material.set_shader_parameter(key, value)

func load_texture(message: Dictionary) -> void:
	var image := Image.new()
	var data := Marshalls.base64_to_raw(message.data)
	var error := image.load_png_from_buffer(data)
	if error != OK:
		notify({"type": "error", "message": "贴图加载失败。"})
		return
	var texture := ImageTexture.create_from_image(image)
	if message.name == "TEXTURE":
		surface.texture = texture
	else:
		material.set_shader_parameter(message.name, texture)
	notify({"type": "texture", "name": message.name})

func set_mode(value: String) -> void:
	mode = value
	surface.visible = mode == "canvas_item"
	world.visible = mode == "spatial"

func set_mesh(value: String) -> void:
	match value:
		"plane":
			var plane := QuadMesh.new()
			plane.size = Vector2(2, 2)
			plane.subdivide_width = 64
			plane.subdivide_depth = 64
			mesh.mesh = plane
		"cube": mesh.mesh = BoxMesh.new()
		_:
			var sphere := SphereMesh.new()
			sphere.radius = 0.9
			sphere.height = 1.8
			sphere.radial_segments = 96
			sphere.rings = 48
			mesh.mesh = sphere
	mesh.rotation = Vector3.ZERO

func update_camera() -> void:
	camera.position = Vector3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)) * distance
	camera.look_at(Vector3.ZERO)

func _process(delta: float) -> void:
	elapsed += delta
	telemetry += delta if delta > 0.0 else 0.016
	if spinning and mode == "spatial":
		mesh.rotate_y(delta * 0.2)
	if telemetry > 0.5:
		telemetry = 0.0
		notify({"type": "stats", "fps": Engine.get_frames_per_second(), "time": elapsed})
