# IG queue (Oracle VM)

Unattended posting with a Telegram hold. Files live in /home/ubuntu/insta.

Flow (timer insta-queue.timer, every 15 min, Persistent):
- ~6h before a slot the bot sends a Telegram preview (link to reel.mp4 or first slide) and the caption's first line.
- Reply `hold <slug>` to stop it, `unhold <slug>` to release. Silence = it posts at the slot.
- At/after the slot (preview sent >=30 min earlier, not held, not in out/published.json) it runs run.sh <slug>. More than 3h late it still posts and says LATE.
- Rules: max 1 post per UTC day, 1 per run; a failed run.sh is NOT retried (avoids double posts).
- Fewer than 3 future posts left: one "IG queue low" Telegram warning per day.

Hold mechanism: getUpdates polling on the ops bot (evil_eye_worker_bot), only if getWebhookInfo shows no webhook (checked every run). Only the configured chat id is obeyed. If a webhook ever appears the runner stops polling and falls back to hold files: `touch /home/ubuntu/insta/holds/<slug>` (works always, either mode).

## Add a post
1. Build the folder out/<date>-<slug>/ (reel.mp4 or slide-*.png, caption.txt, alt.txt) on the VM.
2. Append to schedule.json: {"slug": "<slug>", "dir": "<date>-<slug>", "at_utc": "2026-12-16T14:30:00Z"}
   Slug matches ^[a-z0-9-]+$. Keep reels in the evening IST, 1 per day. Order does not matter.
3. Done. No per-slug timer needed.

## Operate
- Logs: `journalctl -u insta-queue.service -n 50`, publish logs in /home/ubuntu/insta/logs/.
- Run now: `sudo systemctl start insta-queue.service`. Dry run: `DRY=1 STATE=/tmp/x.json /home/ubuntu/insta/queue.sh`.
- State: state.json (previews, getUpdates offset, attempts). Allow retry after a failure: `jq 'del(.attempts."<slug>")' state.json > t && mv t state.json`.
- Hold from the VM: touch holds/<slug>; release: rm holds/<slug>.
- Weekly insights stays on insta-insights.timer. Old insta-publish@.service template is kept.
