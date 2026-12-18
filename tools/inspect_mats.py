import bpy, sys
path = sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.open_mainfile(filepath=path)
for m in bpy.data.materials:
    info=[]
    if m.node_tree:
        for n in m.node_tree.nodes:
            if n.type=='TEX_IMAGE': info.append(('IMG', n.image.name if n.image else None, [ (l.to_node.type, l.to_socket.name) for o in n.outputs for l in o.links]))
            elif n.type=='BSDF_PRINCIPLED':
                info.append(('BSDF', {k: (round(n.inputs[k].default_value,2) if hasattr(n.inputs[k].default_value,'__float__') else None) for k in ('Metallic','Roughness')}, tuple(round(c,2) for c in n.inputs['Base Color'].default_value), 'emis', tuple(round(c,2) for c in n.inputs['Emission Color'].default_value)[:3], round(n.inputs['Emission Strength'].default_value,2)))
            else: info.append(n.type)
    print("MAT", m.name, info)
