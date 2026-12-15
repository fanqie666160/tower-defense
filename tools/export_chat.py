# -*- coding: utf-8 -*-
"""把 WorkBuddy 的对话 jsonl 导出为可读 Markdown。纯标准库，无第三方依赖。"""
import json, os, re, sys, datetime, time

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT = os.path.join(os.path.dirname(HERE), "..", "对话记录.md")


def find_latest():
    """在 WorkBuddy 会话目录里找最近修改的 jsonl（即当前/最近一次对话）。"""
    base = os.path.join(os.path.expanduser("~"), ".workbuddy", "projects")
    best, best_t = None, -1
    if os.path.isdir(base):
        for root, _, files in os.walk(base):
            for fn in files:
                if fn.endswith(".jsonl") and not fn.endswith("rollback.ndjson"):
                    p = os.path.join(root, fn)
                    try:
                        t = os.path.getmtime(p)
                    except OSError:
                        continue
                    if t > best_t:
                        best, best_t = p, t
    return best


SRC = sys.argv[1] if len(sys.argv) > 1 else find_latest()
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.normpath(DEFAULT_OUT)
TMP = OUT + ".tmp"

if not SRC or not os.path.isfile(SRC):
    print("找不到对话记录文件，请把 jsonl 路径作为第一个参数传入")
    sys.exit(1)
print("来源: %s" % SRC)


def text_of(content):
    """content 可能是 str 或 block 列表，抽取纯文本。"""
    if isinstance(content, str):
        return content
    parts = []
    if isinstance(content, list):
        for b in content:
            if not isinstance(b, dict):
                continue
            t = b.get("type")
            if t in ("input_text", "text", "output_text"):
                parts.append(b.get("text") or "")
            elif t == "tool_use":
                pass  # 工具调用不导出
            elif t == "tool_result":
                pass
    return "\n".join(p for p in parts if p)


NOISE = [
    re.compile(r"<conversation_history_summary[\s\S]*?</conversation_history_summary>", re.I),
    re.compile(r"<cb_summary[\s\S]*?</cb_summary>", re.I),
    re.compile(r"<system-reminder[\s\S]*?</system-reminder>", re.I),
    re.compile(r"<user-context>[\s\S]*?</user-context>", re.I),
    re.compile(r"<additional-data>[\s\S]*?</additional-data>", re.I),
    re.compile(r"<identity_context>[\s\S]*?</identity_context>", re.I),
    re.compile(r"<memory>[\s\S]*?</memory>", re.I),
    re.compile(r"<panel_tabs>[\s\S]*?</panel_tabs>", re.I),
    re.compile(r"<craft_mode>[\s\S]*?</craft_mode>", re.I),
    re.compile(r"<previous_(?:user_message|tool_call|assistant_message)[\s\S]*?</previous_(?:user_message|tool_call|assistant_message)>", re.I),
]


TAGS = ["user_query"]


def clean(s):
    if not s:
        return ""
    for p in NOISE:
        s = p.sub("", s)
    for t in TAGS:
        s = re.sub(r"</?%s>" % t, "", s)
    s = s.replace("\r\n", "\n").strip()
    if s.lower() in ("interrupted by user", "[request interrupted by user]"):
        return ""
    # 去掉空行堆积
    s = re.sub(r"\n{4,}", "\n\n\n", s)
    return s.strip()


msgs = []
raw = 0
with open(SRC, "r", encoding="utf-8", errors="replace") as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except Exception:
            continue
        if obj.get("type") != "message":
            continue
        role = obj.get("role")
        if role not in ("user", "assistant"):
            continue
        raw += 1
        txt = clean(text_of(obj.get("content")))
        if not txt:
            continue
        # 跳过上下文压缩摘要（被塞进 user 消息的历史总结，非真实对话）
        if txt.lstrip().startswith("<cb_summary") or "Summary of the conversation so far" in txt[:300]:
            continue
        # 跳过纯工具结果回填
        if txt.startswith("<") and len(txt) < 40:
            continue
        ts = obj.get("timestamp")
        msgs.append((role, txt, ts))

print("原始 message 行: %d, 有效: %d" % (raw, len(msgs)))

# 合并相邻同角色片段（助手一次回复常被拆成多条）
merged = []
for role, txt, ts in msgs:
    if merged and merged[-1][0] == role:
        merged[-1] = (role, merged[-1][1] + "\n\n" + txt, merged[-1][2])
    else:
        merged.append((role, txt, ts))
msgs = merged
print("合并后: %d" % len(msgs))

# 时间
def fmt(ts):
    if not ts:
        return ""
    try:
        d = datetime.datetime.fromtimestamp(ts / 1000.0)
        return d.strftime("%Y-%m-%d %H:%M")
    except Exception:
        return ""

date_start = fmt(msgs[0][2]) if msgs else ""
date_end = fmt(msgs[-1][2]) if msgs else ""

lines = []
lines.append("# WorkBuddy 对话记录")
lines.append("")
# 会话 ID 从来源 jsonl 文件名动态读取（不再写死，避免导出旧值）
_session_id = os.path.splitext(os.path.basename(SRC))[0]
lines.append("- 会话 ID：`%s`" % _session_id)
if date_start:
    lines.append("- 时间跨度：%s ~ %s" % (date_start, date_end))
n_turn = sum(1 for r, _, _ in msgs if r == "user")
lines.append("- 对话轮次：%d 轮（助手回复 %d 段）" % (n_turn, len(msgs) - n_turn))
lines.append("- 导出时间：%s" % datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))
lines.append("")
lines.append("> 说明：已过滤系统注入块与工具调用细节，只保留人机对话正文。")
lines.append("")
lines.append("---")
lines.append("")

n_user = 0
for role, txt, ts in msgs:
    if role == "user":
        n_user += 1
        head = "## 🧑 用户 · 第 %d 轮%s" % (n_user, (" · " + fmt(ts)) if fmt(ts) else "")
    else:
        head = "### 🤖 助手%s" % ((" · " + fmt(ts)) if fmt(ts) else "")
    lines.append(head)
    lines.append("")
    lines.append(txt)
    lines.append("")

with open(TMP, "w", encoding="utf-8") as f:
    f.write("\n".join(lines))

# 移动硬盘上偶发文件占用，重试替换
for i in range(6):
    try:
        os.replace(TMP, OUT)
        break
    except PermissionError:
        time.sleep(0.4)
else:
    OUT = TMP
    print("目标文件被占用，已写入临时文件")

print("已写出: %s" % OUT)
print("大小: %.1f KB" % (os.path.getsize(OUT) / 1024.0))
