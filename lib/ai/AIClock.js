




import cfg from "../config/config.js"

const SYNC_INTERVAL_MS = 30 * 60 * 1000
const SYNC_TIMEOUT_MS = 5000
const DRIFT_LIMIT_MS = 60 * 1000
const SOURCES = [
  "https://www.baidu.com",
  "https://www.qq.com",
  "https://www.cloudflare.com",
]

function parseDateHeader(value) {
  const epoch = Date.parse(String(value || ""))
  return Number.isFinite(epoch) ? epoch : 0
}

class AIClock {
  constructor() {

    this.offset = 0
    this.syncedAt = 0
    this.synced = false
    this.source = ""
    this.timer = null
    this.syncing = null
  }

  now() {
    return Date.now() + this.offset
  }


  sync() {
    if (this.syncing) return this.syncing
    this.syncing = this._syncOnce()
      .catch(() => false)
      .finally(() => {
        this.syncing = null
      })
    return this.syncing
  }

  async _syncOnce() {
    if (cfg.ai?.networkClock === false) return false
    const startedAt = Date.now()
    for (const url of SOURCES) {
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS)
        const response = await fetch(url, {
          method: "HEAD",
          signal: controller.signal,
          headers: { "cache-control": "no-cache" },
        }).finally(() => clearTimeout(timer))
        const serverEpoch = parseDateHeader(response.headers.get("date"))
        if (!serverEpoch) continue

        const localMid = (startedAt + Date.now()) / 2
        const drift = serverEpoch - localMid
        this.offset = Math.abs(drift) > DRIFT_LIMIT_MS ? drift : 0
        this.syncedAt = Date.now()
        this.synced = true
        this.source = new URL(url).hostname
        if (globalThis.Bot?.makeLog && Math.abs(drift) > DRIFT_LIMIT_MS)
          globalThis.Bot.makeLog("info", `AI 时钟已按 ${this.source} 校准，偏差 ${Math.round(drift / 1000)} 秒`, "WEBUIAI")
        return true
      } catch {}
    }
    return false
  }


  start() {
    if (cfg.ai?.networkClock === false) return this
    this.sync().catch(() => {})
    if (this.timer) return this
    this.timer = setInterval(() => this.sync().catch(() => {}), SYNC_INTERVAL_MS)
    this.timer.unref?.()
    return this
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    return this
  }

  get stats() {
    return {
      synced: this.synced,
      source: this.source,
      syncedAt: this.syncedAt,
      offsetSeconds: Math.round(this.offset / 1000),
      running: !!this.timer,
    }
  }
}

export const aiClock = new AIClock()
export default aiClock
