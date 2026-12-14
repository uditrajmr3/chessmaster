#!/usr/bin/env bash
# Instagram queue runner (runs on the Oracle VM every 15 min via insta-queue.timer).
#   1. poll Telegram for "hold <slug>" / "unhold <slug>" replies
#   2. send a Telegram preview ~6h before each slot
#   3. publish due, unheld, unpublished entries via run.sh (max 1 per run, 1 per UTC day)
#   4. warn (once a day) when fewer than 3 future posts are queued
# Env overrides exist for testing: DRY=1, TG_REAL=1, NOW_EPOCH, SCHEDULE, STATE, HOLDS,
# MEDIA_ROOT, UPDATES_FILE, TG_PREFIX. See README-queue.md.
set -uo pipefail

APP=${APP:-/home/ubuntu/insta}
OUT=${OUT:-$APP/out}
SCHEDULE=${SCHEDULE:-$APP/schedule.json}
STATE=${STATE:-$APP/state.json}
HOLDS=${HOLDS:-$APP/holds}
PUBLISHED=${PUBLISHED:-$OUT/published.json}
MEDIA_ROOT=${MEDIA_ROOT:-/var/www/ig-media}
PUBLIC_BASE=${PUBLIC_BASE:-https://chessmaster.cyou/ig-media}
ENV_FILE=${ENV_FILE:-/var/www/evil-eye/.env}
LOCK_FILE=${LOCK_FILE:-/tmp/insta-queue.lock}
PREVIEW_SECS=${PREVIEW_SECS:-21600}   # preview 6h ahead
GRACE_SECS=${GRACE_SECS:-1800}        # preview must be >=30 min old before posting
LATE_SECS=${LATE_SECS:-10800}         # >3h past slot = "late"
MIN_QUEUE=${MIN_QUEUE:-3}
DRY=${DRY:-0}
TG_REAL=${TG_REAL:-0}
TG_PREFIX=${TG_PREFIX:-}
export PATH="/usr/bin:/usr/local/bin:${PATH:-}"

log() { echo "[queue] $(date -u +%H:%M:%S) $*"; }

exec 8>"$LOCK_FILE"
flock -n 8 || { log "another queue run active; exit"; exit 0; }

mkdir -p "$HOLDS"
[[ -f "$STATE" ]] || echo '{"offset":0,"previews":{},"attempts":{},"low_warned":"","mode_warned":""}' >"$STATE"
[[ -f "$SCHEDULE" ]] || { log "no schedule file"; exit 0; }

now=${NOW_EPOCH:-$(date +%s)}
today=$(date -u -d "@$now" +%F)

read_env() {
  grep -m1 "^$1=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- \
    | sed -e 's/\r$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}
TOKEN="$(read_env OPS_TELEGRAM_BOT_TOKEN)"
CHAT="$(read_env OPS_TELEGRAM_CHAT_ID)"

# Telegram API call; token goes via curl config on stdin (not visible in ps or logs).
tg_api() { # method, curl args...
  local method="$1"; shift
  printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$TOKEN" "$method" | curl -sS -m 25 -K - "$@"
}
tg_send() { # text ; returns 0 only if Telegram said ok
  local text="${TG_PREFIX}$1"
  if [[ "$DRY" == 1 && "$TG_REAL" != 1 ]]; then
    echo "[DRY telegram] ${text//$'\n'/ | }"; return 0
  fi
  [[ -n "$TOKEN" && -n "$CHAT" ]] || { log "telegram creds missing"; return 1; }
  local r
  r=$(tg_api sendMessage --data-urlencode "chat_id=$CHAT" --data-urlencode "text=$text" \
        --data-urlencode "disable_web_page_preview=false" 2>/dev/null) || { log "telegram curl failed"; return 1; }
  [[ "$(jq -r '.ok' <<<"$r" 2>/dev/null)" == "true" ]] || { log "telegram send not ok"; return 1; }
}

st_set() { jq "$@" "$STATE" >"$STATE.tmp" && mv "$STATE.tmp" "$STATE"; }
st_get() { jq -r "$@" "$STATE"; }
is_published() { jq -e --arg s "$1" 'any(.[]; .slug==$s)' "$PUBLISHED" >/dev/null 2>&1; }
is_held() { [[ -e "$HOLDS/$1" ]]; }
ist() { TZ=Asia/Kolkata date -d "@$1" '+%a %d %b %H:%M IST'; }
at_epoch() { date -u -d "$1" +%s 2>/dev/null; }
in_schedule() { jq -e --arg s "$1" 'any(.[]; .slug==$s)' "$SCHEDULE" >/dev/null 2>&1; }

[[ -f "$PUBLISHED" ]] || { log "published.json missing at $PUBLISHED; refusing to run"; exit 1; }
jq -e 'type=="array"' "$SCHEDULE" >/dev/null || { log "schedule.json invalid"; exit 1; }

safe_rm_preview() { # dir
  local d="$1"
  [[ "$d" == "$MEDIA_ROOT"/preview-* && -d "$d" ]] && rm -rf -- "$d"
}

# --- 0. sweep previews of already-published slugs -----------------------------------------
for s in $(st_get '.previews | keys[]'); do
  if is_published "$s"; then
    safe_rm_preview "$(st_get --arg s "$s" '.previews[$s].dir')"
    st_set --arg s "$s" 'del(.previews[$s])'
    log "swept preview for published $s"
  fi
done

# --- 1. hold check ---------------------------------------------------------------------------
POLL_OK=0
pending_slugs() { jq -r '[.[].slug]|join(", ")' "$SCHEDULE"; }
poll_holds() {
  local resp wh url offset
  if [[ -n "${UPDATES_FILE:-}" ]]; then
    resp=$(cat "$UPDATES_FILE")
  elif [[ "$DRY" == 1 && "$TG_REAL" != 1 ]]; then
    log "DRY: skipping telegram poll"; POLL_OK=1; return
  else
    [[ -n "$TOKEN" && -n "$CHAT" ]] || { log "no telegram creds; hold poll impossible"; return; }
    wh=$(tg_api getWebhookInfo 2>/dev/null) || { log "getWebhookInfo failed"; return; }
    [[ "$(jq -r '.ok' <<<"$wh")" == "true" ]] || { log "getWebhookInfo not ok"; return; }
    url=$(jq -r '.result.url // ""' <<<"$wh")
    if [[ -n "$url" ]]; then
      log "webhook set for bot: NOT calling getUpdates; hold files only ($HOLDS/<slug>)"
      if [[ "$(st_get '.mode_warned')" != "$today" ]]; then
        tg_send "IG queue: this bot has a webhook, so hold-by-reply is OFF. To hold a post, create the file $HOLDS/<slug> on the VM." && st_set --arg d "$today" '.mode_warned=$d'
      fi
      POLL_OK=1; return
    fi
    offset=$(st_get '.offset')
    resp=$(tg_api getUpdates --data-urlencode "offset=$offset" -d timeout=0 \
             --data-urlencode 'allowed_updates=["message"]' 2>/dev/null) || { log "getUpdates failed"; return; }
  fi
  [[ "$(jq -r '.ok' <<<"$resp" 2>/dev/null)" == "true" ]] || { log "getUpdates not ok"; return; }

  local maxid=-1 uid cid text cmd slug
  while IFS=$'\t' read -r uid cid text; do
    [[ -n "$uid" ]] || continue
    (( uid > maxid )) && maxid=$uid
    [[ "$cid" == "$CHAT" ]] || continue
    shopt -s nocasematch
    if [[ "$text" =~ ^[[:space:]]*(hold|unhold)[[:space:]]+([a-z0-9-]+)[[:space:]]*$ ]]; then
      cmd="${BASH_REMATCH[1],,}"; slug="${BASH_REMATCH[2],,}"
      if ! in_schedule "$slug"; then
        tg_send "IG queue: unknown slug '$slug'. In queue: $(pending_slugs)"
      elif [[ "$cmd" == hold ]]; then
        : >"$HOLDS/$slug"
        tg_send "IG queue: HELD $slug. It will not post. Reply 'unhold $slug' to release (if its slot has passed it then posts within ~15 min, marked late)."
        log "hold $slug"
      else
        rm -f "$HOLDS/$slug"
        tg_send "IG queue: released $slug."
        log "unhold $slug"
      fi
    fi
    shopt -u nocasematch
  done < <(jq -r '.result[] | [.update_id, ((.message.chat.id // "")|tostring), ((.message.text // "")|gsub("[\\t\\r\\n]";" "))] | @tsv' <<<"$resp")
  (( maxid >= 0 )) && st_set --argjson o "$((maxid+1))" '.offset=$o'
  POLL_OK=1
}
poll_holds

# --- 2. previews -----------------------------------------------------------------------------
pick_media() { # entry dir -> file path
  local d="$1" f
  if [[ -f "$d/reel.mp4" ]]; then echo "$d/reel.mp4"; return; fi
  [[ -f "$d/slide-1.png" ]] && { echo "$d/slide-1.png"; return; }
  f=$(ls "$d"/*.png 2>/dev/null | grep -v -E '/(contact|cover)\.png$' | sort | head -1)
  [[ -n "$f" ]] && echo "$f"
}

while IFS=$'\t' read -r slug dir at_utc; do
  at=$(at_epoch "$at_utc"); [[ -n "$at" ]] || { log "bad at_utc for $slug"; continue; }
  is_published "$slug" && continue
  is_held "$slug" && continue
  [[ "$(st_get --arg s "$slug" '.previews[$s].dir // ""')" == "" ]] || continue
  (( at - now <= PREVIEW_SECS )) || continue
  src=$(pick_media "$OUT/$dir")
  [[ -n "$src" ]] || { log "no media found for $slug in $OUT/$dir"; continue; }
  pdir="$MEDIA_ROOT/preview-$(openssl rand -hex 8)"
  mkdir -m 755 "$pdir" && cp "$src" "$pdir/" && chmod 644 "$pdir/$(basename "$src")" || { log "preview copy failed $slug"; safe_rm_preview "$pdir"; continue; }
  purl="$PUBLIC_BASE/$(basename "$pdir")/$(basename "$src")"
  code=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -I "$purl" 2>/dev/null || true)
  if [[ "$code" != "200" ]]; then log "preview url not reachable ($code) for $slug"; safe_rm_preview "$pdir"; continue; fi
  line1=$(head -n1 "$OUT/$dir/caption.txt" 2>/dev/null | cut -c1-200)
  if tg_send "IG preview: $slug
Posts $(ist "$at") ($at_utc)
Caption: $line1
$purl

Reply: hold $slug   (silence = it posts)"; then
    st_set --arg s "$slug" --arg d "$pdir" --argjson t "$now" '.previews[$s]={dir:$d,sent_at:$t}'
    log "preview sent for $slug"
  else
    safe_rm_preview "$pdir"
  fi
done < <(jq -r 'sort_by(.at_utc)[] | [.slug,.dir,.at_utc] | @tsv' "$SCHEDULE")

# --- 3. publish ------------------------------------------------------------------------------
posted_today=$(jq -r --arg t "$today" '[.[] | select((.published_at|.[0:10])==$t)] | length' "$PUBLISHED")
did_publish=0
while IFS=$'\t' read -r slug dir at_utc; do
  (( did_publish == 0 )) || break
  at=$(at_epoch "$at_utc"); [[ -n "$at" ]] || continue
  (( at <= now )) || continue
  is_published "$slug" && continue
  is_held "$slug" && { log "$slug held"; continue; }
  if [[ "$(st_get --arg s "$slug" '.attempts[$s] // ""')" != "" ]]; then log "$slug already attempted; needs manual look"; continue; fi
  (( POLL_OK == 1 )) || { log "hold poll failed this run; not publishing $slug"; continue; }
  psent=$(st_get --arg s "$slug" '.previews[$s].sent_at // ""')
  [[ -n "$psent" ]] || { log "$slug due but no preview sent yet; waiting"; continue; }
  (( now - psent >= GRACE_SECS )) || { log "$slug preview too fresh; waiting"; continue; }
  (( posted_today == 0 )) || { log "already posted today (UTC); deferring $slug"; continue; }

  late=""
  (( now - at > LATE_SECS )) && late=" (LATE: slot was $(ist "$at"), $(( (now-at)/3600 ))h ago)"
  if [[ "$DRY" == 1 ]]; then
    log "DRY: would run run.sh $slug$late"; did_publish=1; continue
  fi
  st_set --arg s "$slug" --argjson t "$now" '.attempts[$s]=$t'
  [[ -n "$late" ]] && tg_send "IG queue: posting $slug now$late"
  did_publish=1
  if "$APP/run.sh" "$slug" </dev/null; then
    log "published $slug"
    safe_rm_preview "$(st_get --arg s "$slug" '.previews[$s].dir // ""')"
    st_set --arg s "$slug" 'del(.previews[$s]) | del(.attempts[$s])'
  else
    log "run.sh failed for $slug"
    tg_send "IG queue: $slug failed; NOT retrying automatically (could double-post). Check $APP/logs, then: jq 'del(.attempts.\"$slug\")' state.json to allow a retry."
  fi
done < <(jq -r 'sort_by(.at_utc)[] | [.slug,.dir,.at_utc] | @tsv' "$SCHEDULE")

# --- 4. low queue ----------------------------------------------------------------------------
left=0
while IFS=$'\t' read -r slug at_utc; do
  at=$(at_epoch "$at_utc"); [[ -n "$at" ]] || continue
  (( at > now )) || continue
  is_published "$slug" && continue
  is_held "$slug" && continue
  left=$((left+1))
done < <(jq -r '.[] | [.slug,.at_utc] | @tsv' "$SCHEDULE")
if (( left < MIN_QUEUE )) && [[ "$(st_get '.low_warned')" != "$today" ]]; then
  tg_send "IG queue low: $left posts left, open a Claude session to build more" && st_set --arg d "$today" '.low_warned=$d'
fi
log "done (poll_ok=$POLL_OK, future=$left)"
