import bpy, sys
path = sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.open_mainfile(filepath=path)
arm = bpy.data.objects['Armature']
print("ARM bones", [b.name for b in arm.data.bones])
print("ARM loc", tuple(arm.location), "rot", tuple(arm.rotation_euler), "scale", tuple(arm.scale), "anim", arm.animation_data.action.name if arm.animation_data and arm.animation_data.action else None)
for a in bpy.data.actions:
    fcs = a.fcurves if hasattr(a,'fcurves') else []
    try:
        fcs = list(a.layers[0].strips[0].channelbags[0].fcurves)
    except Exception:
        pass
    paths = sorted({f.data_path.split('"')[1] if '"' in f.data_path else f.data_path for f in fcs})
    print(" ACTION", a.name, "frames", tuple(a.frame_range), "users", a.users, "fcurves", len(fcs), "bones", paths[:6])
for o in bpy.data.objects:
    if o.type=='MESH':
        print(" ", o.name, "vgroups", [g.name for g in o.vertex_groups][:12], "uv", [u.name for u in o.data.uv_layers], "loc", tuple(round(v,3) for v in o.location), "shape", o.data.shape_keys is not None)
for m in bpy.data.materials:
    print(" MAT", m.name, "use_nodes", m.use_nodes, "diffuse", tuple(round(c,2) for c in m.diffuse_color), "images?", [n.type for n in m.node_tree.nodes] if m.node_tree else None)
print("IMAGES", [(i.name, i.size[:], i.filepath, i.packed_file is not None) for i in bpy.data.images])
sc=bpy.context.scene; print("FPS", sc.render.fps, "frames", sc.frame_start, sc.frame_end, "unit", sc.unit_settings.scale_length)
