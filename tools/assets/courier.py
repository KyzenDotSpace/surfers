import glob
import importlib
import math
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

pack, motion, output, preview = sys.argv[sys.argv.index("--") + 1 :]
FPS = 30
package = next(name for name in sys.modules if name.endswith(".mpfb") or name == "mpfb")
HumanService = importlib.import_module(package + ".services.humanservice").HumanService
TargetService = importlib.import_module(package + ".services.targetservice").TargetService

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
scene = bpy.context.scene
scene.render.fps = FPS

shape = {
    "gender": 0.35,
    "age": 0.5,
    "muscle": 0.62,
    "weight": 0.45,
    "proportions": 0.7,
    "height": 0.6,
    "cupsize": 0.4,
    "firmness": 0.6,
    "race": {"asian": 0.34, "caucasian": 0.33, "african": 0.33},
}
body = HumanService.create_human(macro_detail_dict=shape)
rig = HumanService.add_builtin_rig(body, "cmu_mb")


def locate(name):
    return glob.glob(f"{pack}/**/{name}", recursive=True)[0]


def wear(name, kind):
    return HumanService.add_mhclo_asset(
        locate(name + ".mhclo"), body, asset_type=kind, subdiv_levels=0, material_type="MAKESKIN"
    )


suit = wear("male_casualsuit05", "Clothes")
shoes = wear("shoes02", "Clothes")
hair = wear("ponytail01", "Hair")
HumanService.set_character_skin(locate("young_asian_female.mhmat"), body, skin_type="MAKESKIN")


def select(item):
    bpy.ops.object.select_all(action="DESELECT")
    item.select_set(True)
    bpy.context.view_layer.objects.active = item


def settle(item):
    select(item)
    if item.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for modifier in list(item.modifiers):
        if modifier.type == "MASK":
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        elif modifier.type == "SUBSURF":
            item.modifiers.remove(modifier)


for item in (body, suit, shoes, hair):
    settle(item)

names = {group.index: group.name for group in body.vertex_groups}
visible = ("Head", "Neck", "Neck1", "Hand", "Thumb", "Finger")
keep = set()
for vertex in body.data.vertices:
    strongest = max(
        (g for g in vertex.groups if names[g.group] in rig.data.bones),
        key=lambda g: g.weight,
        default=None,
    )
    if strongest and any(part in names[strongest.group] for part in visible):
        keep.add(vertex.index)
mesh = bmesh.new()
mesh.from_mesh(body.data)
mesh.verts.ensure_lookup_table()
bmesh.ops.delete(mesh, geom=[v for v in mesh.verts if v.index not in keep], context="VERTS")
mesh.to_mesh(body.data)
mesh.free()

select(suit)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.separate(type="LOOSE")
bpy.ops.object.mode_set(mode="OBJECT")
parts = list(bpy.context.selected_objects)
floor = min((shoes.matrix_world @ v.co).z for v in shoes.data.vertices)
trousers, coat = [], []
for part in parts:
    lowest = min((part.matrix_world @ v.co).z for v in part.data.vertices) - floor
    (trousers if lowest < 0.4 else coat).append(part)


def join(items, name):
    bpy.ops.object.select_all(action="DESELECT")
    for item in items:
        item.select_set(True)
    bpy.context.view_layer.objects.active = items[0]
    if len(items) > 1:
        bpy.ops.object.join()
    items[0].name = name
    return items[0]


trousers = join(trousers, "Trousers")
coat = join(coat, "Coat")
points = [coat.matrix_world @ v.co for v in coat.data.vertices]
low, high = min(p.z for p in points), max(p.z for p in points)
print("COAT", round(low, 3), round(high, 3), "PARTS", len(parts))


def garment(item, name, color, tape, roughness):
    source = next(
        node.image
        for slot in item.material_slots
        for node in slot.material.node_tree.nodes
        if node.type == "TEX_IMAGE" and node.image and "norm" not in node.image.name.lower()
    )
    material = bpy.data.materials.new(name + "Bake")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = source
    grey = nodes.new("ShaderNodeRGBToBW")
    links.new(texture.outputs[0], grey.inputs[0])
    level = nodes.new("ShaderNodeMapRange")
    level.inputs[1].default_value = tape["dark"]
    level.inputs[2].default_value = tape["light"]
    level.inputs[3].default_value = 0.35
    level.inputs[4].default_value = 1.15
    links.new(grey.outputs[0], level.inputs[0])
    tint = nodes.new("ShaderNodeVectorMath")
    tint.operation = "SCALE"
    tint.inputs[0].default_value = color
    links.new(level.outputs[0], tint.inputs["Scale"])
    result = tint.outputs[0]
    place = nodes.new("ShaderNodeNewGeometry")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(place.outputs["Position"], split.inputs[0])
    for centre, half, shade in tape["bands"]:
        offset = nodes.new("ShaderNodeMath")
        offset.operation = "SUBTRACT"
        offset.inputs[1].default_value = centre
        links.new(split.outputs["Z"], offset.inputs[0])
        size = nodes.new("ShaderNodeMath")
        size.operation = "ABSOLUTE"
        links.new(offset.outputs[0], size.inputs[0])
        inside = nodes.new("ShaderNodeMath")
        inside.operation = "LESS_THAN"
        inside.inputs[1].default_value = half
        links.new(size.outputs[0], inside.inputs[0])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        links.new(inside.outputs[0], mix.inputs["Factor"])
        links.new(result, mix.inputs["A"])
        mix.inputs["B"].default_value = (*shade, 1)
        result = mix.outputs["Result"]
    emission = nodes.new("ShaderNodeEmission")
    links.new(result, emission.inputs[0])
    end = nodes.new("ShaderNodeOutputMaterial")
    links.new(emission.outputs[0], end.inputs[0])
    image = bpy.data.images.new(name + "Color", 1024, 1024)
    target = nodes.new("ShaderNodeTexImage")
    target.image = image
    nodes.active = target
    item.data.materials.clear()
    item.data.materials.append(material)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    select(item)
    bpy.ops.object.bake(type="EMIT", margin=8)
    image.pack()
    final = bpy.data.materials.new(name)
    final.use_nodes = True
    shader = final.node_tree.nodes["Principled BSDF"]
    picture = final.node_tree.nodes.new("ShaderNodeTexImage")
    picture.image = image
    final.node_tree.links.new(picture.outputs[0], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    item.data.materials.clear()
    item.data.materials.append(final)


tall = high - low
garment(
    coat,
    "Coat",
    (0.86, 0.5, 0.025),
    {
        "dark": 0.02,
        "light": 0.12,
        "bands": [
            (low + tall * 0.2, 0.034, (0.05, 0.055, 0.06)),
            (low + tall * 0.2, 0.021, (0.72, 0.74, 0.76)),
            (low + tall * 0.47, 0.034, (0.05, 0.055, 0.06)),
            (low + tall * 0.47, 0.021, (0.72, 0.74, 0.76)),
        ],
    },
    0.38,
)
garment(trousers, "Trousers", (0.03, 0.036, 0.046), {"dark": 0.02, "light": 0.3, "bands": []}, 0.7)


def plain(name, color, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return material


bones = rig.data.bones
spine = rig.matrix_world @ bones["Spine1"].head_local
back = max(
    (coat.matrix_world @ v.co).y
    for v in coat.data.vertices
    if abs((coat.matrix_world @ v.co).x) < 0.1 and abs((coat.matrix_world @ v.co).z - spine.z) < 0.12
)


def block(name, centre, size, bevel, material, bone="Spine1"):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    item = bpy.context.object
    item.name = name
    item.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    edge = item.modifiers.new("Bevel", "BEVEL")
    edge.width = bevel
    edge.segments = 4
    bpy.ops.object.modifier_apply(modifier="Bevel")
    bpy.ops.object.shade_smooth()
    item.data.materials.append(material)
    group = item.vertex_groups.new(name=bone)
    group.add(range(len(item.data.vertices)), 1, "REPLACE")
    return item


canvas = plain("Bag", (0.012, 0.17, 0.18), 0.42)
webbing = plain("Webbing", (0.02, 0.022, 0.025), 0.8)
shine = plain("Tape", (0.74, 0.76, 0.78), 0.3)
middle = Vector((0, back + 0.06, spine.z + 0.03))
bag = [
    block("BagBody", middle, (0.27, 0.15, 0.36), 0.055, canvas),
    block("BagRoll", middle + Vector((0, -0.005, 0.2)), (0.25, 0.085, 0.075), 0.034, canvas),
    block("BagPocket", middle + Vector((0, 0.075, -0.07)), (0.2, 0.05, 0.16), 0.02, canvas),
    block("BagTape", middle + Vector((0, 0.071, 0.07)), (0.2, 0.014, 0.022), 0.004, shine),
    block("BagStrapA", middle + Vector((-0.075, 0.004, 0.02)), (0.022, 0.158, 0.39), 0.012, webbing),
    block("BagStrapB", middle + Vector((0.075, 0.004, 0.02)), (0.022, 0.158, 0.39), 0.012, webbing),
]
bag = join(bag, "Bag")
bag.parent = rig
bag.modifiers.new("Armature", "ARMATURE").object = rig

rest = {bone.name: (rig.matrix_world @ bone.matrix_local).to_quaternion() for bone in bones}
order = [bone.name for bone in bones if bone.parent is None]
for name in order:
    order.extend(child.name for child in bones[name].children)
legs = (bones["LeftUpLeg"].head_local - bones["LeftFoot"].head_local).length


def capture(name):
    bpy.ops.import_anim.bvh(
        filepath=f"{motion}/{name}.bvh", axis_forward="-Z", axis_up="Y", global_scale=1, use_fps_scale=False
    )
    source = bpy.context.object
    count = int(source.animation_data.action.frame_range[1])
    base = {b.name: (source.matrix_world @ b.matrix_local) for b in source.data.bones}
    ends = {b.name: (source.matrix_world.to_3x3() @ (b.tail_local - b.head_local)) for b in source.data.bones}
    unit = legs / ((source.matrix_world @ source.data.bones["LeftUpLeg"].head_local) - (source.matrix_world @ source.data.bones["LeftFoot"].head_local)).length
    poses, roots, feet = [], [], []
    for frame in range(2, count + 1, 120 // FPS):
        scene.frame_set(frame)
        pose = {}
        for bone in source.pose.bones:
            now = (source.matrix_world @ bone.matrix).to_quaternion()
            pose[bone.name] = now @ base[bone.name].to_quaternion().inverted()
        poses.append(pose)
        roots.append((source.matrix_world @ source.pose.bones["Hips"].head) * unit)
        feet.append(
            [
                (source.matrix_world @ source.pose.bones[n].head) * unit
                for n in ("LeftToeBase", "RightToeBase")
            ]
        )
    travel = roots[-1] - roots[0]
    turn = Quaternion((0, 0, 1), -math.pi / 2 - math.atan2(travel.y, travel.x))
    align = {}
    for name in rest:
        if name in ends and ends[name].length > 1e-4:
            mine = (rig.matrix_world.to_3x3() @ (bones[name].tail_local - bones[name].head_local)).normalized()
            theirs = ends[name].normalized()
            facing = Quaternion((0, 0, 1), 0)
            align[name] = mine.rotation_difference(facing @ theirs)
    for pose in poses:
        for name in pose:
            pose[name] = turn @ pose[name]
    roots = [turn @ r for r in roots]
    feet = [[turn @ f for f in pair] for pair in feet]
    bpy.data.objects.remove(source)
    return poses, roots, feet, align


def features(pose):
    keys = ("LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg", "LeftArm", "RightArm")
    return np.array([c for k in keys for c in (pose[k] @ Vector((0, 0, -1)))])


def write(name, poses, roots, align):
    action = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = action
    world = rig.matrix_world.to_quaternion().inverted()
    hip = rig.matrix_world @ bones["Hips"].head_local
    for frame, (pose, root) in enumerate(zip(poses, roots)):
        final = {}
        for bone in order:
            parent = bones[bone].parent
            if bone in pose:
                final[bone] = pose[bone] @ align.get(bone, Quaternion()) @ rest[bone]
            else:
                final[bone] = final[parent.name] @ rest[parent.name].inverted() @ rest[bone]
            held = (
                final[parent.name] @ rest[parent.name].inverted() @ rest[bone] if parent else rest[bone]
            )
            target = rig.pose.bones[bone]
            target.rotation_mode = "QUATERNION"
            value = held.inverted() @ final[bone]
            if frame and target.rotation_quaternion.dot(value) < 0:
                value.negate()
            target.rotation_quaternion = value
            target.keyframe_insert("rotation_quaternion", frame=frame + 1)
        shift = rest["Hips"].inverted() @ (Vector(root) - hip)
        rig.pose.bones["Hips"].location = shift
        rig.pose.bones["Hips"].keyframe_insert("location", frame=frame + 1)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)
    rig.animation_data.action = None
    print("CLIP", name, len(poses), "frames")


hip_height = (rig.matrix_world @ bones["Hips"].head_local).z
sole = min((rig.matrix_world @ bones[n].head_local).z for n in ("LeftToeBase", "RightToeBase"))

poses, roots, feet, align = capture("09_06")
table = np.array([features(p) for p in poses])
best = None
for start in range(1, len(table) - 14):
    for length in range(15, min(28, len(table) - start - 1)):
        gap = np.linalg.norm(table[start] - table[start + length]) + np.linalg.norm(
            table[start + 1] - table[(start + length + 1) % len(table)]
        )
        if best is None or gap < best[0]:
            best = (gap, start, length)
gap, start, length = best
ground = min(f.z for pair in feet[start : start + length] for f in pair)
print("RUN", "gap", round(float(gap), 3), "start", start, "length", length, "speed", round((roots[start + length] - roots[start]).length / (length / FPS), 2))
cycle, lift = [], []
drop = roots[start + length].z - roots[start].z
for i in range(length + 1):
    pose = {k: q.copy() for k, q in poses[start + i].items()}
    fade = i / length
    for key in pose:
        first, last = poses[start][key], poses[start + length][key]
        pose[key] = Quaternion().slerp(first @ last.inverted(), fade) @ pose[key]
    cycle.append(pose)
    lift.append(Vector((0, 0, roots[start + i].z - drop * fade - ground + sole)))
write("Run", cycle, lift, align)
run_pose = cycle[0]
run_align = align

poses, roots, feet, align = capture("49_04")
heights = [min(f.z for f in pair) for pair in feet]
peak = max(range(4, len(heights) - 4), key=lambda i: heights[i])
span = range(max(0, peak - 7), min(len(poses), peak + 8))
print("LEAP", "peak", peak, "of", len(poses), "height", round(heights[peak] - min(heights), 2))
write("Leap", [poses[i] for i in span], [Vector((0, 0, hip_height)) for _ in span], align)


def turned(pitch, side=0.0, twist=0.0):
    return (
        Quaternion((0, 0, 1), math.radians(twist))
        @ Quaternion((0, 1, 0), math.radians(side))
        @ Quaternion((1, 0, 0), math.radians(pitch))
    )


def posed(parts):
    pose = {}
    for name in order:
        for key, value in parts.items():
            if name in key.split():
                pose[name] = value
    return pose


down = {}
for side, sign in (("Left", 1), ("Right", -1)):
    for name in (side + "Arm", side + "ForeArm", side + "Hand"):
        mine = (rig.matrix_world.to_3x3() @ (bones[name].tail_local - bones[name].head_local)).normalized()
        down[name] = mine.rotation_difference(Vector((0.1 * sign, -0.06, -1)).normalized())

stand = []
for i in range(61):
    breath = math.sin(i / 60 * math.tau)
    stand.append(
        posed(
            {
                "Hips LHipJoint RHipJoint": turned(0, 1.5),
                "LowerBack Spine": turned(1 + breath * 0.5),
                "Spine1 LeftShoulder RightShoulder": turned(2 + breath * 1.2),
                "Neck Neck1 Head": turned(-2 - breath * 0.6, 0, 9 * math.sin(i / 60 * math.tau * 1)),
                "LeftArm": turned(2 + breath),
                "LeftForeArm LeftHand": turned(-14 + breath),
                "RightArm": turned(2 + breath),
                "RightForeArm RightHand": turned(-14 + breath),
                "LeftUpLeg LeftLeg LeftFoot": turned(0, 1),
                "RightUpLeg RightLeg RightFoot": turned(0, -1),
            }
        )
    )
write("Stand", stand, [Vector((0, 0, hip_height)) for _ in stand], down)

slide = posed(
    {
        "Hips LHipJoint RHipJoint": turned(-58, 10),
        "LowerBack Spine": turned(-46, 8),
        "Spine1 LeftShoulder RightShoulder": turned(-36, 6),
        "Neck Neck1 Head": turned(-8, 2),
        "LeftUpLeg": turned(-86, 4),
        "LeftLeg LeftFoot LeftToeBase": turned(-78, 4),
        "RightUpLeg": turned(-104, -14),
        "RightLeg RightFoot RightToeBase": turned(-8, -24),
        "LeftArm": turned(48, 34),
        "LeftForeArm LeftHand": turned(22, 24),
        "RightArm": turned(-62, -34),
        "RightForeArm RightHand": turned(-104, -20),
    }
)
write("Slide", [slide] * 8, [Vector((0, 0, 0.24))] * 8, down)

fall = []
for i in range(25):
    amount = 1 - (1 - i / 24) ** 2.4
    fall.append(
        posed(
            {
                "Hips LHipJoint RHipJoint": turned(-84 * amount, 6 * amount, 24 * amount),
                "LowerBack Spine": turned(-78 * amount, 4, 18 * amount),
                "Spine1 LeftShoulder RightShoulder": turned(-80 * amount, 0, 12 * amount),
                "Neck Neck1 Head": turned(-62 * amount, 6, 10),
                "LeftUpLeg": turned(-112 * amount, 12),
                "LeftLeg LeftFoot LeftToeBase": turned(-52 * amount, 12),
                "RightUpLeg": turned(-88 * amount, -16),
                "RightLeg RightFoot RightToeBase": turned(-70 * amount, -20),
                "LeftArm": turned(-60 * amount, 66 * amount),
                "LeftForeArm LeftHand": turned(-96 * amount, 50 * amount),
                "RightArm": turned(-40 * amount, -70 * amount),
                "RightForeArm RightHand": turned(-84 * amount, -60 * amount),
            }
        )
    )
write("Fall", fall, [Vector((0, 0, hip_height + (0.2 - hip_height) * (i / 24) ** 1.6)) for i in range(25)], down)

for item in (body, trousers, coat, shoes, hair, bag):
    for polygon in item.data.polygons:
        polygon.use_smooth = True
body.name = "Body"
shoes.name = "Shoes"
hair.name = "Hair"
for material in {slot.material for item in (body, hair, shoes) for slot in item.material_slots}:
    nodes, links = material.node_tree.nodes, material.node_tree.links
    image = next(
        (n.image for n in nodes if n.type == "TEX_IMAGE" and n.image and "norm" not in n.image.name.lower()), None
    )
    owner = next(item.name for item in (body, hair, shoes) for s in item.material_slots if s.material == material)
    nodes.clear()
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    end = nodes.new("ShaderNodeOutputMaterial")
    links.new(shader.outputs[0], end.inputs[0])
    shader.inputs["Roughness"].default_value = {"Body": 0.52, "Hair": 0.46, "Shoes": 0.6}[owner]
    material.name = owner
    if image:
        picture = nodes.new("ShaderNodeTexImage")
        picture.image = image
        links.new(picture.outputs[0], shader.inputs["Base Color"])
        if owner == "Hair":
            links.new(picture.outputs[1], shader.inputs["Alpha"])

if preview != "none":
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 360
    scene.render.resolution_y = 420
    scene.world = bpy.data.worlds.new("Preview")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.55, 0.6, 1)
    light = bpy.data.objects.new("Light", bpy.data.lights.new("Light", "SUN"))
    light.data.energy = 3
    light.rotation_euler = (0.9, 0.2, 2.6)
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    camera.data.lens = 50
    scene.collection.objects.link(light)
    scene.collection.objects.link(camera)
    scene.camera = camera
    tracks = rig.animation_data.nla_tracks
    shots = [("Run", 1, 160), ("Run", 6, 160), ("Run", 11, 90), ("Leap", 8, 160), ("Leap", 8, 90), ("Slide", 3, 160), ("Slide", 3, 90), ("Fall", 25, 120), ("Stand", 1, 25), ("Stand", 1, 180)]
    for index, (clip, frame, angle) in enumerate(shots):
        for track in tracks:
            track.mute = track.name != clip
        scene.frame_set(frame)
        turn = math.radians(angle)
        camera.location = (3.7 * math.sin(turn), -3.7 * math.cos(turn), 1.5)
        camera.rotation_euler = (Vector((0, 0, 0.85)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{preview}/shot-{index}.png"
        bpy.ops.render.render(write_still=True)
    for track in tracks:
        track.mute = False

bpy.ops.object.select_all(action="DESELECT")
for item in (rig, body, trousers, coat, shoes, hair, bag):
    item.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(
    filepath=output,
    export_format="GLB",
    use_selection=True,
    export_animation_mode="NLA_TRACKS",
    export_force_sampling=True,
    export_yup=True,
    export_image_format="WEBP",
)
print("DONE", sum(len(i.data.polygons) for i in (body, trousers, coat, shoes, hair, bag)), "polygons")
