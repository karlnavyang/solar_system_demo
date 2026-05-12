import os

import bpy


ROOT = r"C:\Users\shane\vibecoding\solar_system"
TEXTURE_DIR = os.path.join(ROOT, "realistic_earth_model", "Texture", "High res")
OUTPUT = os.path.join(ROOT, "public", "models", "realistic-earth", "globe.glb")


def image_texture(name):
    image = bpy.data.images.load(os.path.join(TEXTURE_DIR, name), check_existing=True)
    return image


def pbr_material(name, color_image=None, alpha=1.0, roughness=0.7, bump_image=None, bump_strength=0.035):
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    material.use_nodes = True
    material.blend_method = "BLEND" if alpha < 1 else "OPAQUE"
    material.use_screen_refraction = False

    nodes = material.node_tree.nodes
    links = material.node_tree.links
    for node in list(nodes):
        nodes.remove(node)

    output = nodes.new(type="ShaderNodeOutputMaterial")
    output.location = (520, 0)
    bsdf = nodes.new(type="ShaderNodeBsdfPrincipled")
    bsdf.location = (230, 0)
    links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = 0

    if color_image:
        texture = nodes.new(type="ShaderNodeTexImage")
        texture.location = (-360, 80)
        texture.image = image_texture(color_image)
        links.new(texture.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha < 1 and "Alpha" in texture.outputs and "Alpha" in bsdf.inputs:
            links.new(texture.outputs["Alpha"], bsdf.inputs["Alpha"])

    if bump_image:
        texture = nodes.new(type="ShaderNodeTexImage")
        texture.location = (-610, -230)
        texture.image = image_texture(bump_image)
        texture.image.colorspace_settings.name = "Non-Color"

        bump = nodes.new(type="ShaderNodeBump")
        bump.location = (-120, -220)
        if "Strength" in bump.inputs:
            bump.inputs["Strength"].default_value = bump_strength
        if "Distance" in bump.inputs:
            bump.inputs["Distance"].default_value = 0.08
        links.new(texture.outputs["Color"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return material


earth_material = pbr_material(
    "Earth",
    color_image="Albedo-diffuse.jpg",
    roughness=0.58,
    bump_image="Bump.jpg",
    bump_strength=0.025,
)
for obj in bpy.data.objects:
    if obj.type != "MESH":
        continue
    obj.data.materials.clear()
    lower = obj.name.lower()
    if lower == "earth":
        obj.data.materials.append(earth_material)
    else:
        obj.hide_viewport = True
        obj.hide_render = True

os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
for obj in bpy.data.objects:
    obj.select_set(obj.type == "MESH" and obj.name.lower() == "earth")

bpy.ops.export_scene.gltf(
    filepath=OUTPUT,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
)
