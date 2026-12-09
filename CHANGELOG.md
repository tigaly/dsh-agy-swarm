# CHANGELOG

- 0.4.2：会话面板改为「宿主滚动 + 吸顶页签」，修掉真机讨论板滚轮失效（根因 `overflow:auto + overscroll-behavior:contain` 吞掉链式滚动）；自动滚底兼容面板/宿主祖先/window 三种滚动器，「最新 ↓」固定到视口并按 `--dsh-composer-height` 避让输入栏；关系图六边形改回正六边形（`rx = ry·2/√3`，原 1.45 宽高比导致压扁）；离线 harness 复刻真机 DOM 链并新增 2 项回归用例。
- 0.3.1：字号/圆角对齐 DSH token。
