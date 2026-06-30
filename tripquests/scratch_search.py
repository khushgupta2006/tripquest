import re

with open("static/index.html", "r", encoding="utf-8") as f:
    lines = f.readlines()

keywords = ["<body", "<nav", "id=\"ci\"", "class=\"brand\"", "class=\"mob-bar\"", "id=\"chat-header\"", "id=\"hero\"", "class=\"hero\"", "class=\"bub\"", "class=\"msg\"", "<header"]

for idx, line in enumerate(lines):
    for kw in keywords:
        if kw in line:
            print(f"Line {idx+1}: {line.strip()[:100]}")
            break
