#!/usr/bin/env bash
# 抖音首发构建脚本：把 Cocos 工程编译成 bytedance-mini-game 产物
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

COCOS_BIN="${COCOS_BIN:-}"
if [ -z "$COCOS_BIN" ]; then
  COCOS_BIN="$(ls -d /Applications/Cocos/Creator/*/CocosCreator.app/Contents/MacOS/CocosCreator 2>/dev/null | tail -1 || true)"
fi

if [ -z "$COCOS_BIN" ] || [ ! -x "$COCOS_BIN" ]; then
  echo "未找到 Cocos Creator。装好后重试，或用 COCOS_BIN=/path/to/CocosCreator 指定。" >&2
  exit 1
fi

OUT="$ROOT/build/bytedance-mini-game"
echo "引擎: $COCOS_BIN"
echo "工程: $ROOT"

"$COCOS_BIN" --project "$ROOT" --build "platform=bytedance-mini-game;debug=false"

if [ ! -d "$OUT" ]; then
  echo "构建结束但没有找到产物目录 $OUT，请检查构建日志。" >&2
  exit 1
fi

echo
echo "构建完成: $OUT"
echo
echo "下一步（需先安装抖音开发者工具）："
echo "  douyinide open-project-window -c Trae --path \"$OUT\" --type microgame"
echo "  douyinide create-preview-qrcode -c Trae --path \"$OUT\""
