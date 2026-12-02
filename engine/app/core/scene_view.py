"""从 MuJoCo 编译模型与世界位姿提取前端场景，不创建渲染器。"""

import mujoco
import numpy as np


_GEOM_TYPES = {
    int(mujoco.mjtGeom.mjGEOM_MESH): "mesh",
    int(mujoco.mjtGeom.mjGEOM_BOX): "box",
    int(mujoco.mjtGeom.mjGEOM_SPHERE): "sphere",
    int(mujoco.mjtGeom.mjGEOM_CYLINDER): "cylinder",
    int(mujoco.mjtGeom.mjGEOM_CAPSULE): "capsule",
    int(mujoco.mjtGeom.mjGEOM_ELLIPSOID): "ellipsoid",
}


def _observation_view(obs):
    """保留原有观测 view 字段。"""
    view = {}
    for source, target in (
        ("robot0_joint_pos", "joint_pos"),
        ("robot0_eef_pos", "eef_pos"),
        ("robot0_eef_quat", "eef_quat"),
        ("robot0_gripper_qpos", "gripper_qpos"),
    ):
        if source in obs:
            view[target] = np.asarray(obs[source]).tolist()
    for key in ("cube_pos", "object_pos", "object-state", "object"):
        if key in obs:
            arr = np.asarray(obs[key])
            if arr.ndim == 1 and arr.shape[0] >= 3:
                view["object_pos"] = arr[:3].tolist()
            break
    return view


def _geom_rgba(model, geom_id):
    """遵循 MuJoCo 默认 geom 颜色使用材质颜色的规则。"""
    rgba = model.geom_rgba[geom_id]
    material_id = int(model.geom_matid[geom_id])
    if material_id >= 0 and np.array_equal(
        rgba, np.asarray([0.5, 0.5, 0.5, 1.0], dtype=rgba.dtype)
    ):
        return model.mat_rgba[material_id]
    return rgba


def _visible_geoms(model):
    """按 body 优先 group 1，否则取 group 0；地面由前端统一绘制。"""
    visual_bodies = set(model.geom_bodyid[model.geom_group == 1].tolist())
    visible = []
    for geom_id in range(model.ngeom):
        group = 1 if int(model.geom_bodyid[geom_id]) in visual_bodies else 0
        if int(model.geom_group[geom_id]) != group:
            continue
        if int(model.geom_type[geom_id]) not in _GEOM_TYPES:
            continue
        rgba = _geom_rgba(model, geom_id)
        if rgba[3] <= 0:
            continue
        visible.append((geom_id, rgba))
    return visible


def _geometry(model, geom_id, rgba):
    geom_type = _GEOM_TYPES[int(model.geom_type[geom_id])]
    geometry = {
        "id": geom_id,
        "type": geom_type,
        "size": model.geom_size[geom_id].tolist(),
        "rgba": rgba.tolist(),
    }
    if geom_type == "mesh":
        mesh_id = int(model.geom_dataid[geom_id])
        vertex_start = int(model.mesh_vertadr[mesh_id])
        vertex_count = int(model.mesh_vertnum[mesh_id])
        face_start = int(model.mesh_faceadr[mesh_id])
        face_count = int(model.mesh_facenum[mesh_id])
        # 编译顶点已包含 mesh scale；面索引相对于当前 mesh，无需加全局偏移。
        geometry["vertices"] = model.mesh_vert[
            vertex_start : vertex_start + vertex_count
        ].reshape(-1).tolist()
        geometry["indices"] = model.mesh_face[
            face_start : face_start + face_count
        ].reshape(-1).tolist()
    return geometry


def extract_view(env, obs, include_scene=False):
    """reset 发送静态场景；reset/step 均发送全部可见 geom 世界位姿。"""
    model, data = env.sim.model, env.sim.data
    visible = _visible_geoms(model)
    view = _observation_view(obs)
    poses = []
    quaternion = np.empty(4, dtype=np.float64)
    for geom_id, _ in visible:
        mujoco.mju_mat2Quat(
            quaternion, np.asarray(data.geom_xmat[geom_id]).reshape(9)
        )
        poses.append({
            "id": geom_id,
            "position": data.geom_xpos[geom_id].tolist(),
            "quaternion": quaternion[[1, 2, 3, 0]].tolist(),
        })
    view["poses"] = poses
    if include_scene:
        view["scene"] = {
            "signature": f"{id(env):x}:{id(model):x}",
            "geometries": [_geometry(model, gid, rgba) for gid, rgba in visible],
        }
    return view
