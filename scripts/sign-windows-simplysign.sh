#!/usr/bin/env bash
# Certum SimplySign Local Windows Authenticode Signing Script
# Supports three modes on macOS via jsign + RFC 3161 timestamp:
#   - otp    (recommended): Enter email + current 6-digit code from SimplySign mobile App (no Base32 seed, no Desktop app!)
#   - cloud               : jsign --storetype CERTUMCLOUD with email + Base32 TOTP seed
#   - pkcs11 (legacy)     : jsign --storetype PKCS11 via SimplySign Desktop macOS .dylib
# Signs all 3 required Windows artifact groups:
#   1) Windows PowerShell scripts (windows/*.ps1)
#   2) Windows self-installing GUI launchers (output/Antigravity-Customized-*-win32-*.exe)
#   3) Windows native 3D/2D desktop pet binaries (output/pet-release/unpacked/antigravity-pet-win32-*.exe)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

CERT_DIR="${CERTUM_CERT_DIR:-${REPO_ROOT}/../Certum_code_sign}"
PET_OUT_DIR="${REPO_ROOT}/output/pet-release"
LAUNCHER_OUT_DIR="${REPO_ROOT}/output"
TARGET="all" # all | ps1 | launcher | pet
MODE="${CERTUM_SIGN_MODE:-otp}" # otp | cloud | pkcs11
CLOUD_EMAIL="${CERTUM_EMAIL:-}"
CLOUD_OTP="${CERTUM_OTP:-}"
CLOUD_CREDS="${CERTUM_CLOUD_CREDS:-}" # "<email>|<TOTP_SEED>"
CLOUD_CARD="${CERTUM_CLOUD_CARD:-}"
CLOUD_ALIAS="${CERTUM_CLOUD_ALIAS:-}"
PROXY_URL="${CERTUM_PROXY_URL:-}"
NO_PROXY=0
SKIP_PS1=0
SKIP_BUILD=0
SKIP_LAUNCHER=0
SKIP_PET=0
SKIP_REPACK=0
FORCE_OTP=0
DRY_RUN=0
TSA_URL="${CERTUM_TSA_URL:-http://time.certum.pl}"
PKCS11_LIB="${SIMPLYSIGN_PKCS11_LIB:-}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --cert-dir) CERT_DIR="$2"; shift 2 ;;
    --target) TARGET="$2"; shift 2 ;;
    --mode) MODE="$2"; shift 2 ;;
    --email) CLOUD_EMAIL="$2"; shift 2 ;;
    --otp) CLOUD_OTP="$2"; shift 2 ;;
    --cloud-creds) CLOUD_CREDS="$2"; shift 2 ;;
    --cloud-card) CLOUD_CARD="$2"; shift 2 ;;
    --cloud-alias) CLOUD_ALIAS="$2"; shift 2 ;;
    --proxy-url) PROXY_URL="$2"; shift 2 ;;
    --no-proxy) NO_PROXY=1; shift ;;
    --pkcs11-lib) PKCS11_LIB="$2"; shift 2 ;;
    --skip-ps1) SKIP_PS1=1; shift ;;
    --skip-build|--no-rebuild-launcher) SKIP_BUILD=1; shift ;;
    --skip-launcher) SKIP_LAUNCHER=1; shift ;;
    --skip-pet) SKIP_PET=1; shift ;;
    --skip-repack) SKIP_REPACK=1; shift ;;
    --force-otp) FORCE_OTP=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/sign-windows-simplysign.sh [options]

Options:
  --mode <otp|cloud|pkcs11>   otp (default): email + current 6-digit SimplySign mobile App code!
                              cloud: email + Base32 TOTP seed via CERTUMCLOUD
                              pkcs11: SimplySign Desktop local PKCS#11 .dylib
  --email <email>             Certum SimplySign account email (otp mode)
  --otp <6-digit-code>        Current 6-digit code from SimplySign mobile App (otp mode)
  --force-otp                 Always prompt for a fresh 6-digit OTP even if cached token is valid
  --cloud-creds <email|seed>  Certum SimplySign credentials for cloud mode (or env CERTUM_CLOUD_CREDS)
  --cloud-card <card-no>      Optional 16-digit SimplySign virtual card number (if multiple cards)
  --cloud-alias <cn|sha1>     Optional certificate alias / SHA-1 fingerprint (if multiple certs)
  --proxy-url <url>           HTTP proxy URL (auto-detected from env or macOS scutil --proxy by default)
  --no-proxy                  Disable proxy auto-detection and connect directly
  --cert-dir <dir>            Folder containing Certum leaf + CA PEM files (default: ../Certum_code_sign)
  --target <scope>            all | ps1 | launcher | pet (default: all)
  --skip-ps1                  Skip signing windows/*.ps1 scripts
  --skip-build                Skip rebuilding Windows GUI launcher .exe (alias: --no-rebuild-launcher)
  --skip-launcher             Skip both building and signing Windows GUI launcher .exe
  --skip-pet                  Skip signing Windows native pet .exe and repacking pet archives
  --skip-repack               Skip repacking pet archives & SHA256SUMS.txt after signing pets
  --pkcs11-lib <path>         Explicit path to SimplySign PKCS#11 .dylib (pkcs11 mode)
  --dry-run                   Validate certificate chain & list planned [RUN]/[SKIP] targets
EOF
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

RUN_PS1=0
RUN_BUILD_LAUNCHER=0
RUN_SIGN_LAUNCHER=0
RUN_PET=0
RUN_REPACK=0

case "${TARGET}" in
  all)
    RUN_PS1=1
    RUN_BUILD_LAUNCHER=1
    RUN_SIGN_LAUNCHER=1
    RUN_PET=1
    RUN_REPACK=1
    ;;
  ps1)
    RUN_PS1=1
    ;;
  launcher)
    RUN_BUILD_LAUNCHER=1
    RUN_SIGN_LAUNCHER=1
    ;;
  pet)
    RUN_PET=1
    RUN_REPACK=1
    ;;
  *)
    echo "ERROR: Unknown --target '${TARGET}' (expected: all | ps1 | launcher | pet)" >&2
    exit 1
    ;;
esac

[[ "${SKIP_PS1}" -eq 1 ]] && RUN_PS1=0
[[ "${SKIP_BUILD}" -eq 1 ]] && RUN_BUILD_LAUNCHER=0
if [[ "${SKIP_LAUNCHER}" -eq 1 ]]; then
  RUN_BUILD_LAUNCHER=0
  RUN_SIGN_LAUNCHER=0
fi
if [[ "${SKIP_PET}" -eq 1 ]]; then
  RUN_PET=0
  RUN_REPACK=0
fi
[[ "${SKIP_REPACK}" -eq 1 ]] && RUN_REPACK=0

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

# 1. Discover & assemble ordered certificate chain (Leaf -> Intermediate CA)
if [[ ! -d "${CERT_DIR}" ]]; then
  echo "ERROR: Certum certificate directory not found: ${CERT_DIR}" >&2
  exit 1
fi

LEAF_PEM=""
ISSUING_CA_PEMS=()
ROOT_CA_PEMS=()
for f in "${CERT_DIR}"/*.pem "${CERT_DIR}"/*.crt; do
  [[ -f "${f}" ]] || continue
  subj="$(openssl x509 -in "${f}" -noout -subject 2>/dev/null || true)"
  [[ -n "${subj}" ]] || continue
  if echo "${subj}" | grep -qi "Trusted Network CA"; then
    ROOT_CA_PEMS+=("${f}")
  elif echo "${subj}" | grep -qi "CA"; then
    ISSUING_CA_PEMS+=("${f}")
  else
    LEAF_PEM="${f}"
  fi
done

if [[ -z "${LEAF_PEM}" ]]; then
  echo "ERROR: Could not locate leaf code-signing PEM certificate in ${CERT_DIR}" >&2
  exit 1
fi

CHAIN_PEM="${TMP_DIR}/certum-chain.pem"
cat "${LEAF_PEM}" > "${CHAIN_PEM}"
printf '\n' >> "${CHAIN_PEM}"
for ca in "${ISSUING_CA_PEMS[@]}" "${ROOT_CA_PEMS[@]}"; do
  cat "${ca}" >> "${CHAIN_PEM}"
  printf '\n' >> "${CHAIN_PEM}"
done

# Auto-detect HTTP proxy (env first, then macOS scutil --proxy) so Java/jsign & curl reach Certum reliably
if [[ "${NO_PROXY}" -eq 0 && -z "${PROXY_URL}" ]]; then
  for env_p in "${HTTPS_PROXY:-}" "${https_proxy:-}" "${HTTP_PROXY:-}" "${http_proxy:-}"; do
    if [[ -n "${env_p}" ]]; then
      PROXY_URL="${env_p}"
      break
    fi
  done
  if [[ -z "${PROXY_URL}" && "$(uname -s)" == "Darwin" ]] && command -v scutil >/dev/null 2>&1; then
    eval "$(scutil --proxy 2>/dev/null | awk '
      /HTTPEnable : 1/ { en=1 }
      /HTTPProxy : / { host=$3 }
      /HTTPPort : / { port=$3 }
      END { if (en && host && port) printf("PROXY_URL=http://%s:%s\n", host, port) }
    ')"
  fi
fi

echo "==> Verified Certum Certificate Chain:"
echo "    Leaf: $(openssl x509 -in "${LEAF_PEM}" -noout -subject -dates | tr '\n' ' ')"
for ca in "${ISSUING_CA_PEMS[@]}" "${ROOT_CA_PEMS[@]}"; do
  echo "    CA:   $(openssl x509 -in "${ca}" -noout -subject | tr '\n' ' ')"
done
if [[ -n "${PROXY_URL}" ]]; then
  echo "    Proxy: ${PROXY_URL}"
fi

# 2. Discover SimplySign Desktop PKCS#11 library on macOS
find_pkcs11_lib() {
  if [[ -n "${PKCS11_LIB}" && -f "${PKCS11_LIB}" ]]; then
    echo "${PKCS11_LIB}"
    return 0
  fi
  local found=""
  for base in \
    "/Applications" \
    "${HOME}/Applications" \
    "/Library/SimplySign" \
    "/Library/Application Support" \
    "/usr/local/lib" \
    "/opt/homebrew/lib"; do
    [[ -d "${base}" ]] || continue
    found="$(find "${base}" -maxdepth 5 -type f \( -iname "*SimplySign*PKCS*.dylib" -o -iname "libSimplySign*.dylib" -o -iname "*cryptoCertum*PKCS*.dylib" \) 2>/dev/null | head -n 1 || true)"
    if [[ -n "${found}" ]]; then
      echo "${found}"
      return 0
    fi
  done
  return 1
}

PS1_FILES=(
  "${REPO_ROOT}/windows/install.ps1"
  "${REPO_ROOT}/windows/start.ps1"
  "${REPO_ROOT}/windows/autostart.ps1"
  "${REPO_ROOT}/windows/disable.ps1"
  "${REPO_ROOT}/windows/migrate.ps1"
  "${REPO_ROOT}/windows/extract-driver.ps1"
)

PET_EXES=(
  "${PET_OUT_DIR}/unpacked/antigravity-pet-win32-x64.exe"
  "${PET_OUT_DIR}/unpacked/antigravity-pet-win32-arm64.exe"
)

VERSION="$(node -e 'process.stdout.write(require(process.argv[1]).suite)' "${REPO_ROOT}/common/versions.cjs")"
LAUNCHER_EXES=(
  "${LAUNCHER_OUT_DIR}/Antigravity-Customized-${VERSION}-win32-x64.exe"
  "${LAUNCHER_OUT_DIR}/Antigravity-Customized-${VERSION}-win32-arm64.exe"
)

tag_state() { [[ "$1" -eq 1 ]] && echo "RUN" || echo "SKIP"; }
echo "==> Planned steps (scope: ${TARGET}):"
echo "    [$(tag_state "${RUN_PS1}")] 1. Sign windows/*.ps1 scripts"
echo "    [$(tag_state "${RUN_BUILD_LAUNCHER}")] 2a. Rebuild Windows GUI launcher .exe"
echo "    [$(tag_state "${RUN_SIGN_LAUNCHER}")] 2b. Sign Windows GUI launcher .exe"
echo "    [$(tag_state "${RUN_PET}")] 3a. Sign Windows native desktop pet .exe"
echo "    [$(tag_state "${RUN_REPACK}")] 3b. Repack pet archives & refresh SHA256SUMS.txt"

if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo "==> [DRY RUN] File targets:"
  if [[ "${RUN_PS1}" -eq 1 ]]; then
    echo "  [1] PowerShell scripts:"
    for f in "${PS1_FILES[@]}"; do [[ -f "${f}" ]] && echo "      - ${f}"; done
  fi
  if [[ "${RUN_SIGN_LAUNCHER}" -eq 1 ]]; then
    echo "  [2] Windows GUI launchers:"
    for f in "${LAUNCHER_EXES[@]}"; do echo "      - ${f} ($( [[ -f "${f}" ]] && echo exists || echo "build pending" ))"; done
  fi
  if [[ "${RUN_PET}" -eq 1 ]]; then
    echo "  [3] Windows native pet binaries:"
    for f in "${PET_EXES[@]}"; do echo "      - ${f} ($( [[ -f "${f}" ]] && echo exists || echo "build pending" ))"; done
  fi
  echo "==> Timestamp server: ${TSA_URL} (RFC 3161, SHA-256)"
  exit 0
fi

if [[ "${RUN_PS1}" -eq 0 && "${RUN_BUILD_LAUNCHER}" -eq 0 && "${RUN_SIGN_LAUNCHER}" -eq 0 && "${RUN_PET}" -eq 0 ]]; then
  echo "==> All steps skipped; nothing to do."
  exit 0
fi

if [[ "${RUN_PS1}" -eq 0 && "${RUN_SIGN_LAUNCHER}" -eq 0 && "${RUN_PET}" -eq 0 ]]; then
  echo "==> Signing skipped; running launcher build only..."
  bash "${REPO_ROOT}/windows/build-launcher.sh" --output "${LAUNCHER_OUT_DIR}"
  exit 0
fi

if ! command -v jsign >/dev/null 2>&1; then
  echo "ERROR: jsign is not installed. Run: brew install jsign" >&2
  exit 1
fi

if [[ "${MODE}" == "auto" ]]; then
  if [[ -n "${CLOUD_CREDS}" ]]; then
    MODE="cloud"
  else
    MODE="otp"
  fi
fi

PKCS11_CFG=""
PIN_VAL="${SIMPLYSIGN_PIN:-}"

if [[ "${MODE}" == "otp" ]]; then
  echo "==> Signing mode: CERTUMCLOUD (6-digit mobile SimplySign OTP -> cached 15-min access token)"
  if [[ -z "${CLOUD_EMAIL}" ]]; then
    read -r -p "Enter Certum SimplySign account email: " CLOUD_EMAIL
  fi
  CLOUD_EMAIL="$(printf '%s' "${CLOUD_EMAIL}" | tr -d '\r\n ')"
  if [[ -z "${CLOUD_EMAIL}" ]]; then
    echo "ERROR: Certum SimplySign account email is required." >&2
    exit 1
  fi

  CACHED_TTL=0
  if [[ "${FORCE_OTP}" -eq 0 && -z "${CLOUD_OTP}" ]]; then
    CACHED_TTL="$(node -e '
      const crypto = require("node:crypto");
      const fs = require("node:fs");
      const os = require("node:os");
      const path = require("node:path");
      const email = process.argv[1];
      const hash = crypto.createHash("sha1").update("https://cloudsign.webnotarius.pl|" + email, "utf8").digest("hex");
      const file = path.join(os.homedir(), "Library", "Caches", "jsign", "certumcloud", hash + ".json");
      try {
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        const rem = Math.floor(((data.expiration || 0) - Date.now()) / 1000);
        process.stdout.write(String(rem > 60 ? rem : 0));
      } catch {
        process.stdout.write("0");
      }
    ' "${CLOUD_EMAIL}")"
  fi

  if [[ "${CACHED_TTL}" -gt 0 ]]; then
    echo "  -> Reusing valid cached Certum access token (~${CACHED_TTL}s remaining; pass --force-otp to refresh)."
  else
    if [[ -z "${CLOUD_OTP}" ]]; then
      read -r -p "Enter current 6-digit code from SimplySign mobile App: " CLOUD_OTP
    fi
    CLOUD_OTP="$(printf '%s' "${CLOUD_OTP}" | tr -d '\r\n ')"
    if [[ -z "${CLOUD_OTP}" ]]; then
      echo "ERROR: 6-digit OTP code is required." >&2
      exit 1
    fi

    echo "  -> Authenticating with Certum Cloud (cloudsign.webnotarius.pl)..."
    CURL_ARGS=(-sS -m 20 -X POST "https://cloudsign.webnotarius.pl/idp/oauth2.0/accessToken"
      -H "Content-Type: application/x-www-form-urlencoded"
      --data-urlencode "grant_type=password"
      --data-urlencode "client_id=INjfTzBSJ1b18LwtIkCZ"
      --data-urlencode "username=${CLOUD_EMAIL}"
      --data-urlencode "password=${CLOUD_OTP}")
    if [[ -n "${PROXY_URL}" ]]; then
      CURL_ARGS+=(-x "${PROXY_URL}")
    fi
    TOKEN_RESP="$(curl "${CURL_ARGS[@]}")"

    # Write token to jsign's standard macOS cache file (chmod 600) so jsign reuses it for all files without needing Base32 seed!
    TOKEN_CACHE_PATH="$(node -e '
      const crypto = require("node:crypto");
      const fs = require("node:fs");
      const os = require("node:os");
      const path = require("node:path");
      const resp = JSON.parse(process.argv[1]);
      const email = process.argv[2];
      if (!resp.access_token) {
        console.error("Certum OAuth failed:", resp.error || resp.error_description || JSON.stringify(resp));
        process.exit(1);
      }
      const expiresIn = typeof resp.expires_in === "number" ? resp.expires_in : 900;
      const expiration = Date.now() + Math.max(60, expiresIn - 30) * 1000;
      const hash = crypto.createHash("sha1").update("https://cloudsign.webnotarius.pl|" + email, "utf8").digest("hex");
      const dir = path.join(os.homedir(), "Library", "Caches", "jsign", "certumcloud");
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const file = path.join(dir, hash + ".json");
      fs.writeFileSync(file, JSON.stringify({ access_token: resp.access_token, expiration }), { mode: 0o600 });
      process.stdout.write(file);
    ' "${TOKEN_RESP}" "${CLOUD_EMAIL}")"
    echo "  -> Certum access token acquired (~15 min TTL, cached securely with 0600)."
  fi
  CLOUD_CREDS="${CLOUD_EMAIL}|CACHED_TOKEN_ONLY"
elif [[ "${MODE}" == "cloud" ]]; then
  echo "==> Signing mode: CERTUMCLOUD (direct HTTPS API via Base32 seed)"
  if [[ -z "${CLOUD_CREDS}" ]]; then
    read -r -p "Enter Certum SimplySign account email: " certum_email
    read -r -s -p "Enter SimplySign TOTP secret seed (Base32): " certum_seed
    echo ""
    CLOUD_CREDS="${certum_email}|${certum_seed}"
  fi
  if [[ "${CLOUD_CREDS}" != *"|"* ]]; then
    echo "ERROR: --cloud-creds / CERTUM_CLOUD_CREDS must be formatted as '<email>|<TOTP_SEED>'." >&2
    exit 1
  fi
else
  echo "==> Signing mode: PKCS11 (SimplySign Desktop local token)"
  PKCS11_FOUND="$(find_pkcs11_lib || true)"
  if [[ -z "${PKCS11_FOUND}" ]]; then
    cat >&2 <<'EOF'
ERROR: SimplySign Desktop PKCS#11 library (.dylib) not found on this Mac!
Tip: Use 6-digit mobile App OTP directly without SimplySign Desktop:
  ./scripts/sign-windows-simplysign.sh --mode otp
EOF
    exit 1
  fi
  PKCS11_CFG="${TMP_DIR}/simplysign-pkcs11.cfg"
  cat > "${PKCS11_CFG}" <<EOF
name = CertumSimplySign
library = ${PKCS11_FOUND}
slotListIndex = 0
EOF
  if [[ -z "${PIN_VAL}" ]]; then
    read -r -s -p "Enter SimplySign PKCS#11 PIN (press Enter if SimplySign Desktop has no local PIN): " PIN_VAL || true
    echo ""
  fi
fi

sign_one() {
  local file="$1"
  local display_name="$2"
  echo "  -> Signing: ${file}"
  local cmd=(jsign)
  if [[ "${MODE}" == "otp" || "${MODE}" == "cloud" ]]; then
    cmd+=(
      --storetype CERTUMCLOUD
      --storepass "${CLOUD_CREDS}"
      --certfile "${CHAIN_PEM}"
    )
    [[ -n "${CLOUD_CARD}" ]] && cmd+=(--keystore "${CLOUD_CARD}")
    [[ -n "${CLOUD_ALIAS}" ]] && cmd+=(--alias "${CLOUD_ALIAS}")
  else
    cmd+=(
      --storetype PKCS11
      --keystore "${PKCS11_CFG}"
      --certfile "${CHAIN_PEM}"
    )
    [[ -n "${PIN_VAL}" ]] && cmd+=(--storepass "${PIN_VAL}")
  fi
  if [[ -n "${PROXY_URL}" ]]; then
    cmd+=(--proxyUrl "${PROXY_URL}")
  fi
  cmd+=(
    --alg SHA-256
    --tsaurl "${TSA_URL}"
    --tsmode RFC3161
    --name "${display_name}"
    --url "https://github.com/L245T/antigravity-plugin"
    "${file}"
  )
  "${cmd[@]}"
}

# Step 1: Sign PowerShell scripts first (so launcher payload embeds signed .ps1!)
if [[ "${RUN_PS1}" -eq 1 ]]; then
  echo "==> [1/3] Signing Windows PowerShell scripts (.ps1) ..."
  for f in "${PS1_FILES[@]}"; do
    [[ -f "${f}" ]] || continue
    sign_one "${f}" "Antigravity (Customized) Windows Script"
  done
else
  echo "==> [1/3] Skipping PowerShell scripts (.ps1)."
fi

# Step 2: Rebuild Windows GUI launcher with signed .ps1 payload, then sign launcher .exe
if [[ "${RUN_BUILD_LAUNCHER}" -eq 1 ]]; then
  echo "==> [2/3] Rebuilding Windows GUI launchers with signed PowerShell payload ..."
  bash "${REPO_ROOT}/windows/build-launcher.sh" --output "${LAUNCHER_OUT_DIR}"
else
  echo "==> [2/3] Skipping Windows GUI launcher rebuild."
fi
if [[ "${RUN_SIGN_LAUNCHER}" -eq 1 ]]; then
  echo "==> [2/3] Signing Windows GUI launchers (.exe) ..."
  for f in "${LAUNCHER_EXES[@]}"; do
    if [[ ! -f "${f}" ]]; then
      echo "ERROR: Launcher binary missing: ${f}" >&2
      exit 1
    fi
    sign_one "${f}" "Antigravity (Customized) Setup & Launcher"
  done
else
  echo "==> [2/3] Skipping Windows GUI launcher signing."
fi

# Step 3: Sign Windows native 3D/2D desktop pet binaries, then repack zips & recompute SHA256SUMS.txt
if [[ "${RUN_PET}" -eq 1 ]]; then
  echo "==> [3/3] Signing Windows native desktop pet binaries (.exe) ..."
  local_signed=0
  for f in "${PET_EXES[@]}"; do
    if [[ -f "${f}" ]]; then
      sign_one "${f}" "Antigravity Native Desktop Pet"
      local_signed=1
    else
      echo "  (skip missing: ${f} — run ./scripts/build-pet-all-local.sh --only windows first)"
    fi
  done
  if [[ "${local_signed}" -eq 1 && "${RUN_REPACK}" -eq 1 ]]; then
    echo "==> Repacking signed pet archives & refreshing SHA256SUMS.txt ..."
    bash "${REPO_ROOT}/scripts/build-pet-all-local.sh" --output "${PET_OUT_DIR}" --repack-only
  elif [[ "${local_signed}" -eq 1 ]]; then
    echo "==> [3/3] Skipping pet archive repack (--skip-repack)."
  fi
else
  echo "==> [3/3] Skipping Windows native desktop pet binaries (.exe)."
fi

echo "==> Certum SimplySign signing complete!"
