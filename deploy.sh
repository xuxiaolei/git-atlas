#!/usr/bin/env bash
#
# GitAtlas 一键部署脚本
#
# 功能：测试 → 以指定基路径构建生产包（dist/）→ 同步到静态空间仓库（默认 ../gitlas）→
#       提交并推送到远端，触发 GitCode AI Space 静态站点更新。
#
# 用法：
#   ./deploy.sh                     # 测试 + 构建 + 同步 + 提交 + 推送
#   ./deploy.sh --skip-tests        # 跳过单元测试
#   ./deploy.sh --no-push           # 只本地提交，不推送（演练）
#   ./deploy.sh --skip-build        # 复用现有 dist/（不重新构建）
#   ./deploy.sh -m "部署说明"        # 自定义提交信息
#   ./deploy.sh -h                  # 查看帮助
#
# 可用环境变量：
#   SPACE_BASE     站点部署前缀，默认 /online-space/bb95afc3deab43eb89464942fb5e912e
#   DEPLOY_DIR     静态空间仓库目录，默认 <项目目录>/../gitlas
#   DEPLOY_BRANCH  推送分支，默认 main
#   REMOTE_NAME    远端名，默认 origin
#
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

SPACE_BASE="${SPACE_BASE:-/online-space/bb95afc3deab43eb89464942fb5e912e}"
DEPLOY_DIR="${DEPLOY_DIR:-${ROOT_DIR}/../gitlas}"
DEPLOY_BRANCH="${DEPLOY_BRANCH:-main}"
REMOTE_NAME="${REMOTE_NAME:-origin}"

RUN_TESTS=1
RUN_BUILD=1
PUSH=1
MESSAGE=""
DIST_DIR="${ROOT_DIR}/dist"

usage() {
  cat <<'EOF'
GitAtlas 一键部署脚本

用法：
  ./deploy.sh                     测试 + 构建 + 同步到静态空间仓库 + 提交 + 推送
  ./deploy.sh --skip-tests        跳过单元测试
  ./deploy.sh --skip-build        复用现有 dist/，只做同步与提交
  ./deploy.sh --no-push           只同步并本地提交，不推送（演练）
  ./deploy.sh -m "部署说明"        自定义提交信息
  ./deploy.sh -h, --help          显示本帮助

环境变量：
  SPACE_BASE     站点部署前缀（默认 /online-space/bb95afc3deab43eb89464942fb5e912e）
  DEPLOY_DIR     静态空间仓库目录（默认 ../gitlas）
  DEPLOY_BRANCH  推送分支（默认 main）
  REMOTE_NAME    远端名（默认 origin）

示例：
  SPACE_BASE=/online-space/your-space-id DEPLOY_DIR=../my-space ./deploy.sh
EOF
}

log() { printf '\033[1;36m[deploy]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[warn]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-tests) RUN_TESTS=0 ;;
    --skip-build) RUN_BUILD=0 ;;
    --no-push) PUSH=0 ;;
    -m|--message)
      [[ $# -ge 2 ]] || die "$1 需要一个提交信息参数"
      MESSAGE="$2"
      shift
      ;;
    -h|--help) usage; exit 0 ;;
    *) die "未知参数：$1（使用 -h 查看帮助）" ;;
  esac
  shift
done

# ---------------------------------------------------------------------------
# 1. 规范部署前缀：必须以 / 开头、不以 / 结尾（根路径除外）
# ---------------------------------------------------------------------------
SPACE_BASE="/${SPACE_BASE#/}"
SPACE_BASE="${SPACE_BASE%/}"
[[ -n "${SPACE_BASE}" ]] || SPACE_BASE="/"
if [[ "${SPACE_BASE}" == "/" ]]; then
  BUILD_BASE="/"
else
  BUILD_BASE="${SPACE_BASE}/"
fi

# ---------------------------------------------------------------------------
# 2. 环境与路径检查
# ---------------------------------------------------------------------------
command -v node >/dev/null 2>&1 || die "未找到 node，请先安装 Node.js 20.19+"
command -v npm >/dev/null 2>&1 || die "未找到 npm"
command -v git >/dev/null 2>&1 || die "未找到 git"

[[ -d "${DEPLOY_DIR}" ]] || die "部署目录不存在：${DEPLOY_DIR}（请先 clone 静态空间仓库，或用 DEPLOY_DIR 指定路径）"
DEPLOY_DIR="$(cd "${DEPLOY_DIR}" && pwd)"
[[ -d "${DEPLOY_DIR}/.git" ]] || die "部署目录不是 git 仓库：${DEPLOY_DIR}"
[[ "${DEPLOY_DIR}" != "/" ]] || die "拒绝操作根目录作为部署目录"
[[ "${DEPLOY_DIR}" != "${ROOT_DIR}" ]] || die "部署目录不能是项目目录自身"
[[ "${DEPLOY_DIR}" != "${HOME}" ]] || die "拒绝操作主目录作为部署目录"

cd "${ROOT_DIR}"

# ---------------------------------------------------------------------------
# 3. 依赖、测试与构建
# ---------------------------------------------------------------------------
if [[ ! -d "${ROOT_DIR}/node_modules" ]]; then
  log "安装依赖（npm ci）"
  npm ci
fi

if [[ "${RUN_TESTS}" -eq 1 ]]; then
  log "运行单元测试（npm test）"
  npm test
fi

if [[ "${RUN_BUILD}" -eq 1 ]]; then
  log "构建生产包：APP_BASE=${BUILD_BASE}"
  rm -rf "${DIST_DIR}"
  APP_BASE="${BUILD_BASE}" npm run build
fi

[[ -f "${DIST_DIR}/index.html" ]] || die "构建产物缺失：${DIST_DIR}/index.html"
if [[ "${BUILD_BASE}" != "/" ]] && ! grep -Fq "${BUILD_BASE}" "${DIST_DIR}/index.html"; then
  die "dist/index.html 未包含部署前缀 ${BUILD_BASE}，请检查 vite.config.ts 的 base 配置"
fi

# ---------------------------------------------------------------------------
# 4. 切换部署仓库分支
# ---------------------------------------------------------------------------
if [[ "${PUSH}" -eq 1 ]]; then
  git -C "${DEPLOY_DIR}" remote get-url "${REMOTE_NAME}" >/dev/null 2>&1 \
    || die "部署仓库没有远端 ${REMOTE_NAME}，无法推送"
fi

CURRENT_BRANCH="$(git -C "${DEPLOY_DIR}" rev-parse --abbrev-ref HEAD)"
if [[ "${CURRENT_BRANCH}" != "${DEPLOY_BRANCH}" ]]; then
  if git -C "${DEPLOY_DIR}" show-ref --verify --quiet "refs/heads/${DEPLOY_BRANCH}"; then
    log "切换部署仓库分支：${CURRENT_BRANCH} → ${DEPLOY_BRANCH}"
    git -C "${DEPLOY_DIR}" checkout "${DEPLOY_BRANCH}"
  else
    die "部署仓库当前在 ${CURRENT_BRANCH} 分支，且不存在本地分支 ${DEPLOY_BRANCH}"
  fi
fi

# ---------------------------------------------------------------------------
# 5. 同步 dist/ 到部署仓库（保留 .git 与 README.md 空间元数据）
# ---------------------------------------------------------------------------
log "同步构建产物：${DIST_DIR} → ${DEPLOY_DIR}（保留 .git 与 README.md）"
find "${DEPLOY_DIR}" -mindepth 1 -maxdepth 1 \
  ! -name '.git' ! -name 'README.md' \
  -exec rm -rf {} +
cp -R "${DIST_DIR}/." "${DEPLOY_DIR}/"

# ---------------------------------------------------------------------------
# 6. 提交并推送
# ---------------------------------------------------------------------------
git -C "${DEPLOY_DIR}" add -A
if git -C "${DEPLOY_DIR}" diff --cached --quiet; then
  log "部署仓库无变更，无需提交。"
  exit 0
fi

if [[ -z "${MESSAGE}" ]]; then
  MESSAGE="deploy: GitAtlas $(date '+%Y-%m-%d %H:%M:%S')"
fi
git -C "${DEPLOY_DIR}" commit -q -m "${MESSAGE}"
COMMIT_SHA="$(git -C "${DEPLOY_DIR}" rev-parse --short HEAD)"
log "已提交：${COMMIT_SHA} ${MESSAGE}"

if [[ "${PUSH}" -eq 1 ]]; then
  REMOTE_URL_SAFE="$(git -C "${DEPLOY_DIR}" remote get-url "${REMOTE_NAME}" | sed -E 's#(https?://)[^/@]+@#\1***@#')"
  log "推送 ${COMMIT_SHA} → ${REMOTE_NAME}/${DEPLOY_BRANCH}（${REMOTE_URL_SAFE}）"
  git -C "${DEPLOY_DIR}" push "${REMOTE_NAME}" "${DEPLOY_BRANCH}"
  log "部署完成：${DEPLOY_BRANCH} 已更新"
else
  log "已跳过推送（--no-push）；可稍后手动执行：git -C \"${DEPLOY_DIR}\" push ${REMOTE_NAME} ${DEPLOY_BRANCH}"
fi

log "站点基路径：${BUILD_BASE}"
log "全部完成。"
