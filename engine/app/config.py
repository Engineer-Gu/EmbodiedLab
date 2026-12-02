"""引擎全局配置。"""

# 预置仿真任务（robosuite 环境名）。
TASKS = ["Lift", "PickPlace", "Stack", "Door", "NutAssembly", "Wipe", "TwoArmLift"]

# 预置机器人型号（robosuite 支持的机械臂）。
ROBOTS = ["Panda", "Sawyer", "IIWA", "Jaco", "UR5e"]

# 预置控制器。
CONTROLLERS = ["OSC_POSE", "OSC_POSITION", "IK_POSE", "JOINT_POSITION"]

# 每个仿真回合的最大步数。
DEFAULT_HORIZON = 200
