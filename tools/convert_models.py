"""Convert the user-supplied CS models to browser-ready GLB files.

Usage (run with Blender's bpy module, e.g. `pip install bpy`):
  python3 -I tools/convert_models.py bomb   <bomb.blend>  <out_dir> <work_dir>
  python3 -I tools/convert_models.py nades  <nades_root>  <out_dir> <work_dir>

Nothing here touches the game itself; it only produces assets/models/*.glb.
"""
import os
import sys
import bpy
from PIL import Image

TEX = 1024  # max texture size written to the GLB


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def save_small(src_path, dst_path, size=TEX, force_jpeg=True):
    im = Image.open(src_path)
    has_alpha = im.mode in ("RGBA", "LA") and im.getchannel("A").getextrema()[0] < 250
    im.thumbnail((size, size), Image.LANCZOS)
    if has_alpha or not force_jpeg:
        im.save(dst_path.rsplit(".", 1)[0] + ".png", optimize=True)
        return dst_path.rsplit(".", 1)[0] + ".png"
    im.convert("RGB").save(dst_path.rsplit(".", 1)[0] + ".jpg", quality=90)
    return dst_path.rsplit(".", 1)[0] + ".jpg"


def pbr_material(name, color_path=None, normal_path=None, base=(0.8, 0.8, 0.8, 1.0),
                 rough=0.6, metal=0.0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Base Color"].default_value = base
    if color_path:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(color_path)
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    if normal_path:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(normal_path)
        t.image.colorspace_settings.name = "Non-Color"
        n = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(t.outputs["Color"], n.inputs["Color"])
        nt.links.new(n.outputs["Normal"], bsdf.inputs["Normal"])
    if emission:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = 2.0
    return mat


def export(path, **kw):
    opts = dict(filepath=path, export_format="GLB", export_yup=True, export_apply=True,
                export_lights=False, export_cameras=False, export_image_format="AUTO")
    opts.update(kw)
    bpy.ops.export_scene.gltf(**opts)
    print("WROTE", path, os.path.getsize(path), "bytes")


def do_bomb(blend, out_dir, work):
    reset()
    bpy.ops.wm.open_mainfile(filepath=blend)
    os.makedirs(work, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)

    # 1. dump the packed textures, shrink them
    shrunk = {}
    for img in bpy.data.images:
        if not img.packed_file or img.name == "index.jpg":
            continue
        raw = os.path.join(work, img.name.replace(" ", "_") + "_raw.png")
        img.filepath_raw = raw
        img.file_format = "PNG"
        img.save()
        small = save_small(raw, os.path.join(work, img.name.replace(" ", "_") + ".x"), TEX)
        shrunk[img.name] = small
        os.remove(raw)
    print("textures", sorted(shrunk))

    # 2. material -> texture mapping (by the names the artist used)
    def tex(mname, kind):
        key = ("Material Diffuse Color" if kind == "Diffuse Color" else "Material Normal") if mname == "Material" \
            else f"{mname} {kind}"
        return shrunk.get(key)

    plain = {"blinker": ((19.96, 0.02, 0.0, 1.0), None), }
    for m in list(bpy.data.materials):
        if m.name in plain:
            continue
        col, nor = tex(m.name, "Diffuse Color"), tex(m.name, "Normal")
        base = tuple(m.diffuse_color) if not col else (1, 1, 1, 1)
        if m.node_tree:
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    base = tuple(n.inputs["Base Color"].default_value) if not col else (1, 1, 1, 1)
        new = pbr_material(m.name + "_pbr", col, nor, base, rough=0.55, metal=0.0)
        m.user_remap(new)
    # blinker: unlit red LED
    b = bpy.data.materials.get("blinker")
    if b:
        new = pbr_material("blinker_pbr", None, None, (1.0, 0.02, 0.0, 1.0), rough=0.4, emission=(1.0, 0.05, 0.0, 1.0))
        b.user_remap(new)

    # 3. drop the helper light + stray image, keep armature+meshes
    for o in list(bpy.data.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o)

    export(os.path.join(out_dir, "c4.glb"),
           export_animations=True, export_animation_mode="ACTIONS",
           export_skins=True, export_def_bones=False, export_force_sampling=True,
           export_optimize_animation_size=True)


def do_nades(root, out_dir, work):
    os.makedirs(work, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)
    jobs = {
        "flash":      ("02 Flashgang/Exports/Flashgang.obj",
                       "02 Flashgang/Textures/Color-Flashbang.png", "02 Flashgang/Textures/Normal map -Flashbang.png"),
        "he":         ("03 High Explosive/Export/High Explosive.obj",
                       "03 High Explosive/Textures/Color-Grened.png", "03 High Explosive/Textures/Normal Map-Grened.png"),
        "incendiary": ("04 Incendiary/Export/Incendiary.obj",
                       "04 Incendiary/Textures/Color-Moly.png", "04 Incendiary/Textures/Normal Map-Moly.png"),
        "molotov":    ("05 Molotov cocktails/Export/Molotov cocktails.obj",
                       "05 Molotov cocktails/Textures/Color-Molotov cocktails.png",
                       "05 Molotov cocktails/Textures/Normal Map-Molotov cocktails.png"),
        "smoke":      ("06 Smok Grenade/Export/Smok Grenade.obj",
                       "06 Smok Grenade/Textures/Color-Smoke.png", "06 Smok Grenade/Textures/Normal Map-Smoke.png"),
    }
    base = os.path.join(root, "Counter Strike Grenades (CsGo)")
    for key, (obj, col, nor) in jobs.items():
        reset()
        bpy.ops.wm.obj_import(filepath=os.path.join(base, obj))
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        c = save_small(os.path.join(base, col), os.path.join(work, key + "_c.x"))
        n = save_small(os.path.join(base, nor), os.path.join(work, key + "_n.x"))
        mat = pbr_material(key + "_pbr", c, n, rough=0.5, metal=0.15 if key != "molotov" else 0.0)
        for o in meshes:
            o.data.materials.clear()
            o.data.materials.append(mat)
            print(key, o.name, "dims", tuple(round(v, 3) for v in o.dimensions), "polys", len(o.data.polygons))
        export(os.path.join(out_dir, f"{key}.glb"), export_animations=False)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    mode, src, out, work = a[0], a[1], a[2], a[3]
    {"bomb": do_bomb, "nades": do_nades}[mode](src, out, work)
