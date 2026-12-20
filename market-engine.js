/**
 * VANTIQ Market Engine 5.7
 * Single source of truth for prices, candles, bid/ask, order book,
 * sessions, regimes, events, execution, positions, and accounts.
 * Educational paper trading only — not a broker, not advice.
 */
(function (global) {
  "use strict";

  // ---------- Utilities ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
  const gaussian = () => {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const usd = (n) =>
    (n < 0 ? "-" : "") +
    "$" +
    Math.abs(n).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const id = () =>
    "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  const dayMs = 86400000;
  const CLOCK_FORMATTERS = new Map();

  // ---------- Symbol Catalog ----------
  const CATALOG = {
    stocks: [
      ["AAPL", "Apple Inc.", 185, 0.018, "NYSE"],
      ["MSFT", "Microsoft", 420, 0.016, "NYSE"],
      ["GOOGL", "Alphabet", 175, 0.02, "NYSE"],
      ["AMZN", "Amazon", 185, 0.022, "NYSE"],
      ["NVDA", "NVIDIA", 900, 0.035, "NYSE"],
      ["META", "Meta Platforms", 520, 0.025, "NYSE"],
      ["TSLA", "Tesla", 250, 0.04, "NYSE"],
      ["JPM", "JPMorgan Chase", 195, 0.015, "NYSE"],
      ["V", "Visa", 280, 0.012, "NYSE"],
      ["JNJ", "Johnson & Johnson", 155, 0.01, "NYSE"],
    ],
    etfs: [
      ["SPY", "S&P 500 ETF", 520, 0.01, "NYSE"],
      ["QQQ", "Nasdaq 100 ETF", 450, 0.014, "NYSE"],
      ["IWM", "Russell 2000 ETF", 200, 0.016, "NYSE"],
      ["DIA", "Dow Jones ETF", 390, 0.009, "NYSE"],
      ["GLD", "Gold ETF", 220, 0.008, "NYSE"],
      ["TLT", "20+ Year Treasury", 95, 0.01, "NYSE"],
      ["XLE", "Energy Select", 90, 0.018, "NYSE"],
      ["ARKK", "ARK Innovation", 50, 0.03, "NYSE"],
    ],
    crypto: [
      ["BTC-USD", "Bitcoin", 95000, 0.035, "CRYPTO"],
      ["ETH-USD", "Ethereum", 3500, 0.04, "CRYPTO"],
      ["SOL-USD", "Solana", 180, 0.055, "CRYPTO"],
      ["XRP-USD", "XRP", 2.2, 0.05, "CRYPTO"],
      ["ADA-USD", "Cardano", 0.9, 0.045, "CRYPTO"],
      ["DOGE-USD", "Dogecoin", 0.35, 0.06, "CRYPTO"],
      ["AVAX-USD", "Avalanche", 40, 0.05, "CRYPTO"],
      ["LINK-USD", "Chainlink", 18, 0.045, "CRYPTO"],
    ],
    forex: [
      ["EURUSD", "Euro / US Dollar", 1.08, 0.005, "FOREX"],
      ["GBPUSD", "Pound / US Dollar", 1.27, 0.006, "FOREX"],
      ["USDJPY", "US Dollar / Yen", 155, 0.005, "FOREX"],
      ["AUDUSD", "Aussie / US Dollar", 0.66, 0.007, "FOREX"],
      ["USDCAD", "US Dollar / Canadian", 1.36, 0.005, "FOREX"],
      ["USDCHF", "US Dollar / Swiss", 0.88, 0.005, "FOREX"],
    ],
    commodities: [
      ["GC", "Gold Futures", 2650, 0.012, "COMEX"],
      ["SI", "Silver Futures", 31, 0.018, "COMEX"],
      ["CL", "Crude Oil WTI", 75, 0.025, "NYMEX"],
      ["NG", "Natural Gas", 3.2, 0.04, "NYMEX"],
      ["HG", "Copper", 4.2, 0.02, "COMEX"],
      ["ZC", "Corn", 450, 0.015, "CBOT"],
    ],
    bonds: [
      ["US10Y", "US 10-Year Yield", 4.2, 0.008, "OTC"],
      ["US2Y", "US 2-Year Yield", 4.5, 0.006, "OTC"],
      ["BND", "Total Bond Market ETF", 72, 0.005, "NYSE"],
      ["AGG", "iShares Core US Aggregate", 98, 0.005, "NYSE"],
    ],
    futures: [
      ["ES", "E-mini S&P 500", 5200, 0.012, "CME"],
      ["NQ", "E-mini Nasdaq", 18500, 0.015, "CME"],
      ["YM", "E-mini Dow", 39000, 0.01, "CBOT"],
      ["RTY", "E-mini Russell", 2100, 0.016, "CME"],
    ],
  };

  const SESSION_PROFILES = {
    NYSE: {
      timezone: "America/New_York",
      preOpen: { h: 4, m: 0 },
      open: { h: 9, m: 30 },
      close: { h: 16, m: 0 },
      postClose: { h: 20, m: 0 },
      weekend: true,
    },
    CRYPTO: { alwaysOpen: true },
    FOREX: {
      alwaysOpen: false,
      // Simplified: closed Sat 17:00 ET – Sun 17:00 ET
      weekendClose: true,
    },
    COMEX: {
      timezone: "America/New_York",
      open: { h: 8, m: 0 },
      close: { h: 17, m: 0 },
      weekend: true,
    },
    NYMEX: {
      timezone: "America/New_York",
      open: { h: 9, m: 0 },
      close: { h: 14, m: 30 },
      weekend: true,
    },
    CBOT: {
      timezone: "America/Chicago",
      open: { h: 9, m: 30 },
      close: { h: 14, m: 20 },
      weekend: true,
    },
    CME: {
      timezone: "America/Chicago",
      open: { h: 8, m: 30 },
      close: { h: 15, m: 15 },
      weekend: true,
    },
    OTC: { alwaysOpen: true },
  };

  const TICK_SIZES = {
    "BTC-USD": 0.1, "ETH-USD": 0.01, "SOL-USD": 0.01, "XRP-USD": 0.0001,
    "ADA-USD": 0.0001, "DOGE-USD": 0.0001, "AVAX-USD": 0.01, "LINK-USD": 0.01,
    EURUSD: 0.0001, GBPUSD: 0.0001, USDJPY: 0.01, AUDUSD: 0.0001, USDCAD: 0.0001, USDCHF: 0.0001,
    US10Y: 0.001, US2Y: 0.001,
    GC: 0.1, SI: 0.005, CL: 0.01, NG: 0.001, HG: 0.0005, ZC: 0.25,
    ES: 0.25, NQ: 0.25, YM: 1, RTY: 0.1,
  };

  const REGIMES = {
    bull: { drift: 0.00035, volMult: 0.85, name: "Bull market" },
    bear: { drift: -0.0004, volMult: 1.25, name: "Bear market" },
    sideways: { drift: 0.00002, volMult: 0.7, name: "Consolidation" },
    highvol: { drift: 0.00005, volMult: 2.1, name: "High volatility" },
    recovery: { drift: 0.00025, volMult: 1.4, name: "Recovery" },
  };

  const SPREAD_MODELS = {
    tight: { pct: 0.00015, ticks: 1 },
    normal: { pct: 0.0004, ticks: 2 },
    wide: { pct: 0.001, ticks: 4 },
    stressed: { pct: 0.0025, ticks: 8 },
  };

  function nthWeekday(year, month, weekday, nth) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7;
  }
  function lastWeekday(year, month, weekday) {
    const last = new Date(Date.UTC(year, month, 0));
    return last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7);
  }
  function easterSunday(year) {
    const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=((h+l-7*m+114)%31)+1;
    return new Date(Date.UTC(year, month-1, day));
  }
  function observedDate(year, month, day) {
    const d = new Date(Date.UTC(year, month-1, day));
    const wd=d.getUTCDay(); if(wd===6)d.setUTCDate(d.getUTCDate()-1); else if(wd===0)d.setUTCDate(d.getUTCDate()+1);
    return d.toISOString().slice(0,10);
  }
  function nyseHolidaySet(year) {
    const dates = new Set();
    const add=(d)=>dates.add(d.toISOString().slice(0,10));
    dates.add(observedDate(year,1,1));
    dates.add(observedDate(year+1,1,1)); // New Year's Day may be observed on Dec 31 this year
    dates.add(`${year}-01-${String(nthWeekday(year,1,1,3)).padStart(2,"0")}`); // MLK
    dates.add(`${year}-02-${String(nthWeekday(year,2,1,3)).padStart(2,"0")}`); // Presidents
    const goodFriday=easterSunday(year); goodFriday.setUTCDate(goodFriday.getUTCDate()-2); add(goodFriday);
    dates.add(`${year}-05-${String(lastWeekday(year,5,1)).padStart(2,"0")}`); // Memorial
    if(year>=2022) dates.add(observedDate(year,6,19));
    dates.add(observedDate(year,7,4));
    dates.add(`${year}-09-${String(nthWeekday(year,9,1,1)).padStart(2,"0")}`); // Labor
    dates.add(`${year}-11-${String(nthWeekday(year,11,4,4)).padStart(2,"0")}`); // Thanksgiving
    dates.add(observedDate(year,12,25));
    return dates;
  }
  function isNYSEHoliday(dateString) {
    const year=Number(dateString.slice(0,4));
    return nyseHolidaySet(year).has(dateString);
  }

  // ---------- Market Engine ----------
  class MarketEngine {
    constructor(opts = {}) {
      this.version = "7.0"; // persistence schema version; app release is VANTIQ 5.7
      this.regime = opts.regime || "sideways";
      this.spreadModel = opts.spreadModel || "normal";
      this.commissionPerShare = opts.commissionPerShare ?? 0.005; // $0.005/share educational
      this.commissionMin = opts.commissionMin ?? 1.0;
      this.commissionPct = opts.commissionPct ?? 0.0005; // 5 bps for forex/crypto style
      this.slippageBps = opts.slippageBps ?? 2;
      this.marketImpactCoeff = opts.marketImpactCoeff ?? 0.00002;

      // State
      this.now = Date.now();
      this.prices = {}; // symbol -> { mid, bid, ask, last, ts, session }
      this.candles = {}; // symbol|rangeKey -> array
      this.orderBooks = {}; // symbol -> { bids, asks }
      this.events = []; // simulated news / earnings / halts
      this.halted = {}; // symbol -> until timestamp
      this.accounts = {};
      this.activeAccountId = null;
      this.listeners = new Set();
      this._tickTimer = null;
      this._simLive = true;
      this._cryptoLive = false;
      this._cryptoSocket = null;
      this._cryptoReconnectTimer = null;
      this._cryptoReconnectAttempts = 0;
      this._cryptoManualDisconnect = false;
      this._lastCryptoMessage = 0;
      this._lastTickAt = this.now;
      this._seed = opts.seed || 42;

      this._initDefaultAccount();
      this._seedPrices();
      this._generateInitialEvents();
    }

    // ----- Accounts -----
    _initDefaultAccount() {
      const aid = "acct_default";
      this.accounts[aid] = this._newAccount(aid, "Primary Paper", 2500);
      this.activeAccountId = aid;
    }

    _newAccount(id, name, cash) {
      return {
        id,
        name,
        cash,
        startingCash: cash,
        positions: {}, // symbol -> { qty, avg, side, sl, tp, trail, openedAt }
        pendingOrders: [],
        history: [],
        equityCurve: [{ t: Date.now(), equity: cash }],
        dailyPnL: {},
        feesPaid: 0,
        createdAt: Date.now(),
      };
    }

    createAccount(name, cash = 2500) {
      cash = Number(cash);
      if (!Number.isFinite(cash) || cash <= 0 || cash > 1e9 || Object.keys(this.accounts).length >= 50) return null;
      const aid = id();
      const cleanName = String(name || "Paper " + (Object.keys(this.accounts).length + 1)).trim().slice(0, 40) || "Paper Account";
      this.accounts[aid] = this._newAccount(aid, cleanName, cash);
      this._emit("account");
      return aid;
    }

    setActiveAccount(aid) {
      if (this.accounts[aid]) {
        this.activeAccountId = aid;
        this._emit("account");
      }
    }

    getAccount(aid) {
      const key = aid || this.activeAccountId;
      return key ? this.accounts[key] || null : null;
    }

    // ----- Catalog helpers -----
    listMarkets() {
      return Object.keys(CATALOG);
    }

    listSymbols(market) {
      return (CATALOG[market] || []).map(([sym, name, base, vol, venue]) => ({
        symbol: sym,
        name,
        base,
        vol,
        venue,
        market,
      }));
    }

    findSymbol(symbol) {
      for (const [market, list] of Object.entries(CATALOG)) {
        const row = list.find((r) => r[0] === symbol);
        if (row) {
          return {
            symbol: row[0],
            name: row[1],
            base: row[2],
            vol: row[3],
            venue: row[4],
            market,
          };
        }
      }
      return null;
    }

    // ----- Pricing seed & memory -----
    _seedPrices() {
      for (const list of Object.values(CATALOG)) {
        for (const [sym, , base] of list) {
          if (!this.prices[sym]) {
            const mid = base * (1 + (Math.random() - 0.5) * 0.04);
            this._setQuote(sym, mid);
          }
        }
      }
    }

    _tickSize(symbol) {
      if (TICK_SIZES[symbol]) return TICK_SIZES[symbol];
      return 0.01;
    }

    _spreadFor(symbol) {
      const model = SPREAD_MODELS[this.spreadModel] || SPREAD_MODELS.normal;
      const info = this.findSymbol(symbol);
      const mid = this.prices[symbol]?.mid || info?.base || 100;
      let pct = model.pct;
      if (info?.market === "forex" || ["CME", "CBOT", "COMEX", "NYMEX"].includes(info?.venue)) pct *= 0.05;
      // Widen in high vol / after hours / stressed regime
      if (this.regime === "highvol") pct *= 1.8;
      if (this.regime === "bear") pct *= 1.3;
      const session = this.getSessionState(symbol);
      if (session === "pre" || session === "post") pct *= 1.6;
      if (session === "closed") pct *= 2.5;
      const half = Math.max(this._tickSize(symbol) * model.ticks, mid * pct) / 2;
      return half;
    }

    _setQuote(symbol, mid, opts = {}) {
      const tick = this._tickSize(symbol);
      mid = Math.max(tick, Number((Math.round(Number(mid) / tick) * tick).toFixed(8)));
      const half = this._spreadFor(symbol);
      const bid = mid - half;
      const ask = mid + half;
      const last = opts.last ?? mid;
      this.prices[symbol] = {
        mid,
        bid,
        ask,
        last,
        ts: this.now,
        session: this.getSessionState(symbol),
      };
      this._buildOrderBook(symbol);
    }

    getQuote(symbol) {
      return this.prices[symbol] || null;
    }

    // ----- Sessions -----
    _venueClock(timestamp, timezone) {
      const zone = timezone || "America/New_York";
      let formatter = CLOCK_FORMATTERS.get(zone);
      if (!formatter) {
        formatter = new Intl.DateTimeFormat("en-US", {
          timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
          year: "numeric", month: "2-digit", day: "2-digit",
        });
        CLOCK_FORMATTERS.set(zone, formatter);
      }
      const parts = formatter.formatToParts(new Date(timestamp));
      const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      return {
        day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(v.weekday),
        minute: (+v.hour * 60) + +v.minute,
        date: `${v.year}-${v.month}-${v.day}`,
      };
    }

    _venueSessionDate(symbol, timestamp = this.now) {
      const info = this.findSymbol(symbol);
      const profile = info ? (SESSION_PROFILES[info.venue] || SESSION_PROFILES.NYSE) : SESSION_PROFILES.NYSE;
      const timezone = profile.timezone || "America/New_York";
      const clock = this._venueClock(timestamp, timezone);
      if (info && ["CME", "CBOT", "COMEX", "NYMEX"].includes(info.venue)) {
        const chicago = info.venue === "CME" || info.venue === "CBOT";
        const reopen = chicago ? 17 * 60 : 18 * 60;
        if (clock.minute >= reopen) {
          const next = new Date(`${clock.date}T12:00:00Z`);
          next.setUTCDate(next.getUTCDate() + 1);
          return next.toISOString().slice(0, 10);
        }
      }
      return clock.date;
    }

    _datePlus(dateString, days) {
      const d = new Date(`${dateString}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    }

    _nextOrderSessionDate(symbol, timestamp = this.now) {
      const info = this.findSymbol(symbol);
      if (!info) return this._venueClock(timestamp, "America/New_York").date;
      const profile = SESSION_PROFILES[info.venue] || SESSION_PROFILES.NYSE;
      const clock = this._venueClock(timestamp, profile.timezone || "America/New_York");
      const { day, minute, date } = clock;
      const futures = ["CME", "CBOT", "COMEX", "NYMEX"].includes(info.venue);
      if (futures) {
        const chicago = info.venue === "CME" || info.venue === "CBOT";
        const maintenanceStart = chicago ? 16 * 60 : 17 * 60;
        const reopen = chicago ? 17 * 60 : 18 * 60;
        if (day === 6) return this._datePlus(date, 2);
        if (day === 5 && minute >= maintenanceStart) return this._datePlus(date, 3);
        if (day === 0 && minute < reopen) return this._datePlus(date, 1);
        if (minute >= maintenanceStart && minute < reopen) return this._datePlus(date, 1);
        return this._venueSessionDate(symbol, timestamp);
      }
      if (info.market === "forex") {
        if (day === 5 && minute >= 17 * 60) return this._datePlus(date, 2);
        if (day === 6) return this._datePlus(date, 1);
        return date;
      }
      if (profile.alwaysOpen) return date;
      const preM = profile.preOpen ? profile.preOpen.h * 60 + profile.preOpen.m : 0;
      const postM = profile.postClose ? profile.postClose.h * 60 + profile.postClose.m : 24 * 60;
      if (day === 6) return this._datePlus(date, 2);
      if (day === 0) return this._datePlus(date, 1);
      if (minute >= postM) return this._datePlus(date, day === 5 ? 3 : 1);
      if (minute < preM) return date;
      return date;
    }

    _venueSessionEnded(info, clock) {
      if (!info) return false;
      if (["CME", "CBOT", "COMEX", "NYMEX"].includes(info.venue)) {
        const chicago = info.venue === "CME" || info.venue === "CBOT";
        const maintenanceStart = chicago ? 16 * 60 : 17 * 60;
        const reopen = chicago ? 17 * 60 : 18 * 60;
        return clock.day === 6 || (clock.day === 0 && clock.minute < reopen) ||
          (clock.day === 5 && clock.minute >= maintenanceStart) ||
          (clock.minute >= maintenanceStart && clock.minute < reopen);
      }
      if (info.market === "forex") return clock.day === 6 || (clock.day === 5 && clock.minute >= 17 * 60);
      const profile = SESSION_PROFILES[info.venue] || SESSION_PROFILES.NYSE;
      if (profile.alwaysOpen) return false;
      if (profile.weekend && (clock.day === 0 || clock.day === 6)) return true;
      const postM = profile.postClose ? profile.postClose.h * 60 + profile.postClose.m : (profile.close?.h ?? 16) * 60 + (profile.close?.m ?? 0);
      return clock.minute >= postM;
    }

    getSessionState(symbol) {
      const info = this.findSymbol(symbol);
      if (!info) return "closed";
      const profile = SESSION_PROFILES[info.venue] || SESSION_PROFILES.NYSE;
      if (profile.alwaysOpen) return "regular";
      const clock = this._venueClock(this.now, profile.timezone || "America/New_York");
      const { day, minute } = clock;

      if (info.market === "forex") {
        // Retail FX convention: closed Friday 17:00 ET through Sunday 17:00 ET.
        const et = this._venueClock(this.now, "America/New_York");
        if (et.day === 6 || (et.day === 0 && et.minute < 17 * 60) ||
            (et.day === 5 && et.minute >= 17 * 60)) return "closed";
        return "regular";
      }

      if (["CME", "CBOT", "COMEX", "NYMEX"].includes(info.venue)) {
        const isChicago = info.venue === "CME" || info.venue === "CBOT";
        const maintenanceStart = isChicago ? 16 * 60 : 17 * 60;
        const reopen = isChicago ? 17 * 60 : 18 * 60;
        if (day === 6 || (day === 0 && minute < reopen) || (day === 5 && minute >= maintenanceStart)) return "closed";
        if (minute >= maintenanceStart && minute < reopen) return "closed";
        return "regular";
      }
      if (profile.weekend && (day === 0 || day === 6)) return "closed";
      if (info.venue === "NYSE" && isNYSEHoliday(this._venueClock(this.now, "America/New_York").date)) return "closed";
      const openM = (profile.open?.h ?? 9) * 60 + (profile.open?.m ?? 30);
      const closeM = (profile.close?.h ?? 16) * 60 + (profile.close?.m ?? 0);
      const preM = profile.preOpen ? profile.preOpen.h * 60 + profile.preOpen.m : openM;
      const postM = profile.postClose ? profile.postClose.h * 60 + profile.postClose.m : closeM;
      if (minute >= openM && minute < closeM) return "regular";
      if (minute >= preM && minute < openM) return "pre";
      if (minute >= closeM && minute < postM) return "post";
      return "closed";
    }

    isTradable(symbol) {
      if (this.halted[symbol] && this.halted[symbol] > this.now) return false;
      const s = this.getSessionState(symbol);
      // Allow pre/post with wider spreads for educational practice
      return s === "regular" || s === "pre" || s === "post";
    }

    // ----- Order book (simulated depth) -----
    _buildOrderBook(symbol) {
      const q = this.prices[symbol];
      if (!q) return;
      const tick = this._tickSize(symbol);
      const levels = 8;
      const bids = [];
      const asks = [];
      let sizeBase = 50 + Math.floor(Math.random() * 200);
      if (this.findSymbol(symbol)?.market === "crypto") sizeBase *= 5;
      for (let i = 0; i < levels; i++) {
        const bPx = q.bid - i * tick * (1 + (i > 3 ? 2 : 0));
        const aPx = q.ask + i * tick * (1 + (i > 3 ? 2 : 0));
        const bSz = Math.round(sizeBase * (1 + rnd(0, 2)) * Math.pow(0.85, i));
        const aSz = Math.round(sizeBase * (1 + rnd(0, 2)) * Math.pow(0.85, i));
        bids.push({ price: +bPx.toFixed(6), size: bSz });
        asks.push({ price: +aPx.toFixed(6), size: aSz });
      }
      this.orderBooks[symbol] = { bids, asks, ts: this.now };
    }

    getOrderBook(symbol) {
      return this.orderBooks[symbol] || { bids: [], asks: [], ts: this.now };
    }

    // ----- Candles / history -----
    _regimeParams() {
      return REGIMES[this.regime] || REGIMES.sideways;
    }

    _bucketStart(timestamp, rangeKey) {
      const d = new Date(timestamp);
      if (rangeKey === "1W") {
        d.setUTCHours(0, 0, 0, 0);
        d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
        return d.getTime();
      }
      if (rangeKey === "1M") {
        d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0); return d.getTime();
      }
      if (rangeKey === "3M") {
        d.setUTCMonth(Math.floor(d.getUTCMonth() / 3) * 3, 1);
        d.setUTCHours(0, 0, 0, 0); return d.getTime();
      }
      if (rangeKey === "1Y") {
        d.setUTCMonth(0, 1); d.setUTCHours(0, 0, 0, 0); return d.getTime();
      }
      const step = ({ "1m": 60e3, "5m": 300e3, "15m": 900e3, "1h": 3600e3, "4h": 14400e3, "1D": dayMs })[rangeKey] || dayMs;
      return Math.floor(timestamp / step) * step;
    }

    _previousBucket(timestamp, rangeKey) {
      const d = new Date(timestamp);
      if (rangeKey === "1W") d.setUTCDate(d.getUTCDate() - 7);
      else if (rangeKey === "1M") d.setUTCMonth(d.getUTCMonth() - 1);
      else if (rangeKey === "3M") d.setUTCMonth(d.getUTCMonth() - 3);
      else if (rangeKey === "1Y") d.setUTCFullYear(d.getUTCFullYear() - 1);
      else {
        const step = ({ "1m": 60e3, "5m": 300e3, "15m": 900e3, "1h": 3600e3, "4h": 14400e3, "1D": dayMs })[rangeKey] || dayMs;
        return timestamp - step;
      }
      return d.getTime();
    }

    generateCandles(symbol, rangeKey, count) {
      const info = this.findSymbol(symbol);
      if (!info) return [];
      const key = symbol + "|" + rangeKey;
      const n = Math.max(2, Math.floor(Number(count) || this._defaultCount(rangeKey)));
      if (this.candles[key] && this.candles[key].length >= n) return this.candles[key].slice(-n);

      const reg = this._regimeParams();
      const baseVol = info.vol * reg.volMult;
      const price = this.prices[symbol]?.mid || info.base;
      const starts = new Array(n);
      let cursor = this._bucketStart(this.now, rangeKey);
      for (let i = n - 1; i >= 0; i--) {
        starts[i] = cursor;
        cursor = this._previousBucket(cursor, rangeKey);
      }
      const bars = [];
      let p = price;
      const path = [p];
      for (let i = 0; i < n; i++) {
        const next = this._previousBucket(starts[n - 1 - i], rangeKey);
        const durationDays = Math.max(1 / 1440, (starts[n - 1 - i] - next) / dayMs);
        const ret = reg.drift * durationDays + baseVol * Math.sqrt(durationDays) * gaussian() * 0.4;
        p = p / Math.max(0.1, 1 + ret);
        path.push(p);
      }
      path.reverse();
      p = path[0];
      for (let i = 0; i < n; i++) {
        const target = path[i + 1] || p;
        const open = p, close = target;
        const nextStart = i + 1 < n ? starts[i + 1] : this.now;
        const durationDays = Math.max(1 / 1440, (nextStart - starts[i]) / dayMs);
        const wiggle = Math.abs(close - open) * 0.6 + p * baseVol * 0.15 * Math.sqrt(durationDays);
        const high = Math.max(open, close) + Math.abs(gaussian()) * wiggle;
        const low = Math.max(this._tickSize(symbol), Math.min(open, close) - Math.abs(gaussian()) * wiggle);
        const vol = (info.market === "crypto" ? 1e6 : 1e5) * (0.5 + Math.random()) * (this.regime === "highvol" ? 2.5 : 1);
        bars.push({ t: starts[i], o: +open.toFixed(6), h: +high.toFixed(6), l: +low.toFixed(6), c: +close.toFixed(6), v: Math.round(vol) });
        p = close;
      }
      if (bars.length) {
        const last = bars[bars.length - 1];
        const mid = this.prices[symbol]?.mid || last.c;
        const scale = mid / last.c;
        last.c = mid;
        last.h = Math.max(last.h * scale, mid);
        last.l = Math.max(this._tickSize(symbol), Math.min(last.l * scale, mid));
        last.o = last.o * scale;
      }
      this.candles[key] = bars;
      return bars.slice(-n);
    }

    _defaultCount(rangeKey) {
      const map = {
        "1m": 240,
        "5m": 200,
        "15m": 180,
        "1h": 160,
        "4h": 120,
        "1D": 180,
        "1W": 104,
        "1M": 60,
        "3M": 40,
        "1Y": 30,
      };
      return map[rangeKey] || 120;
    }

    getCandles(symbol, rangeKey, count) {
      return this.generateCandles(symbol, rangeKey, count);
    }

    // ----- Live simulation -----
    startSimLive(intervalMs = 1200) {
      this.stopSimLive();
      this._simLive = true;
      this._tickTimer = setInterval(() => this._tickAll(), intervalMs);
    }

    stopSimLive() {
      this._simLive = false;
      if (this._tickTimer) {
        clearInterval(this._tickTimer);
        this._tickTimer = null;
      }
    }

    _tickAll() {
      const wallNow = Date.now();
      const elapsed = clamp((wallNow - (this._lastTickAt || wallNow)) / 1000, 0.1, 10);
      this.now = wallNow;
      this._lastTickAt = wallNow;
      if (Math.random() < 0.0015) {
        const keys = Object.keys(REGIMES);
        this.regime = keys[Math.floor(Math.random() * keys.length)];
        this._emit("regime");
      }
      if (Math.random() < 0.003) this._spawnMicroEvent();
      const cryptoFeedFresh = this._cryptoLive && Date.now() - this._lastCryptoMessage < 30000;
      for (const list of Object.values(CATALOG)) {
        for (const [sym] of list) {
          if (cryptoFeedFresh && this.findSymbol(sym)?.market === "crypto") continue;
          this._tickSymbol(sym, elapsed);
        }
      }
      this._processPendingOrders();
      this._checkStopsAndTargets();
      for (const acct of Object.values(this.accounts)) this._recordEquityPoint(acct);
      this._emit("tick");
    }

    _tickSymbol(symbol, elapsedSeconds = 1.2) {
      const q = this.prices[symbol];
      if (!q) return;
      const info = this.findSymbol(symbol);
      const session = this.getSessionState(symbol);
      if (session === "closed") return; // Closed venues do not print synthetic trades.
      const reg = this._regimeParams();
      const isCrypto = info.market === "crypto";
      const isForex = info.market === "forex";
      const isFutures = ["CME", "CBOT", "COMEX", "NYMEX"].includes(info.venue);
      const isIndicativeOTC = info.venue === "OTC";
      const tradingSeconds = isCrypto || isForex || isIndicativeOTC ? 86400 : isFutures ? 23 * 3600 : 23400;
      const dt = elapsedSeconds / tradingSeconds;
      let volScale = session === "pre" || session === "post" ? 0.55 : 1;
      const dailyVol = info.vol * reg.volMult * volScale;
      const ret = reg.drift * dt + dailyVol * Math.sqrt(dt) * gaussian();
      let mid = q.mid * Math.exp(ret);
      // A very small pull toward reference value prevents an unbounded random walk.
      mid = mid * 0.999995 + info.base * 0.000005;
      mid = Math.max(this._tickSize(symbol), mid);
      this._setQuote(symbol, mid, { last: mid });
      this._updateLiveCandle(symbol, mid, Math.max(1, Math.round(elapsedSeconds * (isCrypto ? 2 : 0.25))));
    }

    _updateLiveCandle(symbol, price, volume = 1) {
      const ranges = ["1m", "5m", "15m", "1h", "4h", "1D", "1W", "1M", "3M", "1Y"];
      for (const rangeKey of ranges) {
        const key = symbol + "|" + rangeKey;
        let bars = this.candles[key];
        if (!bars || !bars.length) continue;
        const bucket = this._bucketStart(this.now, rangeKey);
        let last = bars[bars.length - 1];
        if (last.t < bucket) {
          last = { t: bucket, o: price, h: price, l: price, c: price, v: 0 };
          bars.push(last);
          if (bars.length > 1000) bars.shift();
        } else if (last.t > bucket) {
          // A stale/future candle set is repaired rather than mutated out of order.
          const idx = bars.findIndex((b) => b.t === bucket);
          if (idx >= 0) last = bars[idx];
          else continue;
        }
        last.c = price;
        last.h = Math.max(last.h, price);
        last.l = Math.min(last.l, price);
        last.v += volume;
      }
    }

    // ----- Events -----
    _generateInitialEvents() {
      const types = ["earnings", "economic", "news", "fed"];
      const now = this.now;
      for (let i = 0; i < 12; i++) {
        const t = now + (i - 2) * dayMs * (0.5 + Math.random());
        this.events.push({
          id: id(),
          t,
          type: types[i % types.length],
          title: this._eventTitle(types[i % types.length]),
          impact: ["low", "medium", "high"][Math.floor(Math.random() * 3)],
          symbols: this._randomSymbols(2),
        });
      }
      this.events.sort((a, b) => a.t - b.t);
    }

    _eventTitle(type) {
      const map = {
        earnings: ["Quarterly results", "EPS guidance update", "Revenue beat/miss scenario"],
        economic: ["CPI release", "Jobs report", "GDP print", "Retail sales"],
        news: ["Sector rotation headline", "Geopolitical note", "M&A rumor (sim)"],
        fed: ["FOMC decision window", "Rate path commentary", "Balance sheet note"],
      };
      const arr = map[type] || ["Market note"];
      return arr[Math.floor(Math.random() * arr.length)];
    }

    _randomSymbols(n) {
      const all = [];
      for (const list of Object.values(CATALOG)) for (const r of list) all.push(r[0]);
      const out = [];
      for (let i = 0; i < n; i++) out.push(all[Math.floor(Math.random() * all.length)]);
      return out;
    }

    _spawnMicroEvent() {
      const tradable = [];
      for (const list of Object.values(CATALOG)) for (const [sym] of list) if (this.isTradable(sym)) tradable.push(sym);
      if (!tradable.length) return;
      const sym = tradable[Math.floor(Math.random() * tradable.length)];
      const shock = (Math.random() - 0.5) * 0.008;
      const q = this.prices[sym];
      if (q) {
        const next = q.mid * (1 + shock);
        this._setQuote(sym, next);
        this._updateLiveCandle(sym, next, 100);
      }
      if (Math.random() < 0.15) {
        // brief halt
        this.halted[sym] = this.now + 8000 + Math.random() * 12000;
        this.events.push({
          id: id(),
          t: this.now,
          type: "halt",
          title: "Trading pause (simulated) — " + sym,
          impact: "medium",
          symbols: [sym],
        });
        this._emit("event");
      }
    }

    getUpcomingEvents(limit = 10) {
      return this.events.filter((e) => e.t >= this.now - dayMs).slice(0, limit);
    }

    setRegime(name) {
      if (REGIMES[name]) {
        this.regime = name;
        this._emit("regime");
      }
    }

    setSpreadModel(name) {
      if (SPREAD_MODELS[name]) {
        this.spreadModel = name;
        this._emit("spread");
      }
    }

    // ----- Execution -----
    _commission(symbol, qty, notional) {
      const info = this.findSymbol(symbol);
      if (!info) return this.commissionMin;
      if (info.market === "forex" || info.market === "crypto") {
        return Math.max(this.commissionMin * 0.5, Math.abs(notional) * this.commissionPct);
      }
      return Math.max(this.commissionMin, Math.abs(qty) * this.commissionPerShare);
    }

    _slippage(symbol, side, qty, px) {
      const impact = this.marketImpactCoeff * Math.sqrt(Math.abs(qty)) * px;
      const bps = this.slippageBps / 10000;
      const dir = side === "BUY" ? 1 : -1;
      return dir * (px * bps + impact);
    }

    /**
     * Place order
     * @param {object} o
     * side: BUY|SELL
     * type: MARKET|LIMIT|STOP|STOP_LIMIT
     * tif: DAY|GTC|IOC|FOK
     * qty, limitPrice, stopPrice, sl, tp, trailPct, accountId
     */
    placeOrder(o = {}) {
      const acct = this.getAccount(o.accountId);
      if (!acct) return { ok: false, error: "No account" };
      const symbol = String(o.symbol || "").toUpperCase();
      const info = this.findSymbol(symbol);
      if (!info) return { ok: false, error: "Unknown symbol" };
      const side = String(o.side || "").toUpperCase();
      const type = String(o.type || "MARKET").toUpperCase();
      const tif = String(o.tif || (type === "MARKET" ? "IOC" : "DAY")).toUpperCase();
      if (!["BUY", "SELL"].includes(side)) return { ok: false, error: "Side must be BUY or SELL" };
      if (!["MARKET", "LIMIT", "STOP", "STOP_LIMIT"].includes(type)) return { ok: false, error: "Unsupported order type" };
      if (!["DAY", "GTC", "IOC", "FOK"].includes(tif)) return { ok: false, error: "Unsupported time in force" };
      if (type === "MARKET" && !this.isTradable(symbol)) return { ok: false, error: "Market closed or halted for " + symbol };
      const qty = Number(o.qty);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1e9) return { ok: false, error: "Invalid quantity" };
      const limitPrice = o.limitPrice == null || o.limitPrice === "" ? null : Number(o.limitPrice);
      const stopPrice = o.stopPrice == null || o.stopPrice === "" ? null : Number(o.stopPrice);
      if ((type === "LIMIT" || type === "STOP_LIMIT") && !(Number.isFinite(limitPrice) && limitPrice > 0)) return { ok: false, error: "A valid limit price is required" };
      if ((type === "STOP" || type === "STOP_LIMIT") && !(Number.isFinite(stopPrice) && stopPrice > 0)) return { ok: false, error: "A valid stop price is required" };
      const tick = this._tickSize(symbol);
      const offTick = (value) => value != null && Math.abs(value / tick - Math.round(value / tick)) > 1e-6;
      if (offTick(limitPrice) || offTick(stopPrice)) return { ok: false, error: `Order prices must use ${tick} increments for ${symbol}` };
      if ([o.sl, o.tp].some((v) => v != null && v !== "" && offTick(Number(v)))) return { ok: false, error: `Protective prices must use ${tick} increments for ${symbol}` };
      const tradableAtSubmit = this.isTradable(symbol);
      const order = {
        id: id(), symbol, side, type, tif, qty, filled: 0,
        limitPrice, stopPrice,
        sl: o.sl == null || o.sl === "" ? null : Number(o.sl),
        tp: o.tp == null || o.tp === "" ? null : Number(o.tp),
        trailPct: o.trailPct == null || o.trailPct === "" ? null : Number(o.trailPct),
        status: "PENDING", createdAt: this.now,
        sessionDate: tradableAtSubmit ? this._venueSessionDate(symbol, this.now) : this._nextOrderSessionDate(symbol, this.now),
        createdWhileClosed: !tradableAtSubmit, activated: tradableAtSubmit,
        accountId: acct.id, note: String(o.note || ""),
      };
      if ([order.sl, order.tp].some((v) => v != null && (!Number.isFinite(v) || v <= 0)) ||
          (order.trailPct != null && (!Number.isFinite(order.trailPct) || order.trailPct <= 0 || order.trailPct > 99))) {
        return { ok: false, error: "Invalid protective order value" };
      }
      if (type !== "MARKET" && !this.isTradable(symbol) && (tif === "IOC" || tif === "FOK")) {
        order.status = "CANCELLED";
        return { ok: false, error: `${tif} order cancelled: market is not currently tradable`, order };
      }
      if (type === "MARKET") {
        const result = this._executeMarket(acct, order);
        if (order.filled < order.qty && order.status !== "REJECTED") order.status = order.filled ? "PARTIAL_CANCELLED" : "CANCELLED";
        this._emit("orders");
        return result.ok ? { ...result, order, qty: order.filled, fillPrice: order.avgFillPrice || result.fillPrice, fee: order.feesPaid || result.fee } : result;
      }
      acct.pendingOrders.push(order);
      this._processPendingOrders();
      this._emit("orders");
      if (order.status === "CANCELLED" || order.status === "REJECTED") {
        return { ok: false, error: order.error || `${tif} order was not immediately executable`, order };
      }
      return { ok: true, order, qty: order.filled, fillPrice: order.avgFillPrice || null, fee: order.feesPaid || 0 };
    }

    _executeMarket(acct, order, pxOverride) {
      const q = this.getQuote(order.symbol);
      if (!q) return { ok: false, error: "No quote" };
      const book = this.getOrderBook(order.symbol);
      const levels = order.side === "BUY" ? book.asks : book.bids;
      const remaining = Math.max(0, order.qty - order.filled);
      if (!remaining) return { ok: true, order, qty: 0, fillPrice: null, fee: 0 };
      const limit = order.type === "LIMIT" || order.type === "STOP_LIMIT" ? order.limitPrice : null;
      const eligible = levels.filter((l) => limit == null || (order.side === "BUY" ? l.price <= limit : l.price >= limit));
      const available = eligible.reduce((sum, l) => sum + Math.max(0, l.size), 0);
      if (order.tif === "FOK" && available + 1e-9 < remaining) {
        order.status = "CANCELLED";
        return { ok: false, error: "FOK cancelled: insufficient displayed liquidity", order };
      }
      const targetQty = Math.min(remaining, available);
      if (targetQty <= 1e-9) return { ok: false, error: "No executable liquidity", order };
      let left = targetQty, notional = 0, filled = 0;
      const allocations = [];
      for (const level of eligible) {
        if (left <= 1e-9) break;
        const take = Math.min(left, level.size);
        if (take <= 0) continue;
        let px = pxOverride != null ? pxOverride : level.price;
        px += this._slippage(order.symbol, order.side, take, px);
        const tick = this._tickSize(order.symbol);
        px = order.side === "BUY" ? Math.ceil((px - 1e-10) / tick) * tick : Math.floor((px + 1e-10) / tick) * tick;
        if (limit != null) px = order.side === "BUY" ? Math.min(px, limit) : Math.max(px, limit);
        if (!(px > 0) || !Number.isFinite(px)) continue;
        allocations.push({ level, qty: take });
        notional += take * px;
        filled += take;
        left -= take;
      }
      if (filled <= 1e-9) return { ok: false, error: "No executable liquidity", order };
      let fee = this._commission(order.symbol, filled, notional);
      if (order.side === "BUY" && notional + fee > acct.cash) {
        // Find the largest partial quantity whose notional plus the actual fee schedule fits cash.
        let low = 0, high = 1;
        for (let i = 0; i < 36; i++) {
          const ratio = (low + high) / 2;
          const scaledNotional = notional * ratio;
          const scaledFee = this._commission(order.symbol, filled * ratio, scaledNotional);
          if (scaledNotional + scaledFee <= acct.cash) low = ratio;
          else high = ratio;
        }
        if (order.tif === "FOK" || low <= 1e-9) {
          order.status = "CANCELLED";
          return { ok: false, error: "FOK cancelled: insufficient buying power", order };
        }
        filled *= low;
        notional *= low;
        for (const allocation of allocations) allocation.qty *= low;
        fee = this._commission(order.symbol, filled, notional);
        if (notional + fee > acct.cash + 1e-6) {
          order.status = "CANCELLED";
          return { ok: false, error: "Insufficient buying power after fees", order };
        }
      }
      const avgPx = notional / filled;
      // Consume displayed liquidity so later orders cannot reuse the same book depth.
      for (const allocation of allocations) allocation.level.size = Math.max(0, allocation.level.size - allocation.qty);
      return this._applyFill(acct, order, filled, avgPx, fee);
    }

    _applyFill(acct, order, qty, px, fee) {
      const signed = order.side === "BUY" ? qty : -qty;
      const sym = order.symbol;
      const old = acct.positions[sym] || null;
      const oldQty = old ? Number(old.qty) || 0 : 0;
      const cashDelta = order.side === "BUY" ? -(qty * px + fee) : (qty * px - fee);
      if (acct.cash + cashDelta < -1e-6) return { ok: false, error: "Insufficient cash for this fill" };
      acct.cash += cashDelta;
      acct.feesPaid = (Number(acct.feesPaid) || 0) + fee;
      const newQty = oldQty + signed;
      let realized = 0;
      let closedQty = 0;
      if (!old || Math.abs(oldQty) < 1e-10 || Math.sign(oldQty) === Math.sign(signed)) {
        const oldAbs = Math.abs(oldQty);
        const avg = oldAbs ? ((old.avg * oldAbs) + (px * qty)) / (oldAbs + qty) : px;
        acct.positions[sym] = old || {
          symbol: sym, qty: 0, avg: px, side: order.side === "BUY" ? "LONG" : "SHORT",
          sl: order.sl, tp: order.tp, trailPct: order.trailPct, trailPeak: px, openedAt: this.now,
          entryFees: 0,
        };
        const pos = acct.positions[sym];
        pos.qty = newQty; pos.avg = avg; pos.side = newQty >= 0 ? "LONG" : "SHORT";
        pos.entryFees = (Number(pos.entryFees) || 0) + fee;
        if (order.sl != null) pos.sl = order.sl;
        if (order.tp != null) pos.tp = order.tp;
        if (order.trailPct != null) { pos.trailPct = order.trailPct; pos.trailPeak = px; }
      } else {
        closedQty = Math.min(Math.abs(oldQty), qty);
        const closeRatio = closedQty / qty;
        const closingFee = fee * closeRatio;
        const openingFee = fee - closingFee;
        const entryFeeAllocated = (Number(old.entryFees) || 0) * (closedQty / Math.abs(oldQty));
        realized = (px - old.avg) * closedQty * Math.sign(oldQty) - entryFeeAllocated - closingFee;
        const day = new Date(this.now).toISOString().slice(0, 10);
        acct.dailyPnL[day] = (acct.dailyPnL[day] || 0) + realized;
        if (Math.abs(newQty) < 1e-10) {
          delete acct.positions[sym];
        } else if (Math.sign(newQty) !== Math.sign(oldQty)) {
          acct.positions[sym] = {
            symbol: sym, qty: newQty, avg: px, side: newQty > 0 ? "LONG" : "SHORT",
            sl: order.sl, tp: order.tp, trailPct: order.trailPct, trailPeak: px,
            openedAt: this.now, entryFees: openingFee,
          };
        } else {
          old.qty = newQty;
          old.entryFees = Math.max(0, (Number(old.entryFees) || 0) - entryFeeAllocated);
        }
      }
      const priorFilled = order.filled;
      order.filled += qty;
      order.avgFillPrice = ((order.avgFillPrice || 0) * priorFilled + px * qty) / order.filled;
      order.feesPaid = (order.feesPaid || 0) + fee;
      order.lastFillQty = qty;
      order.status = order.filled >= order.qty - 1e-9 ? "FILLED" : "PARTIAL";
      if (order.status === "FILLED") acct.pendingOrders = acct.pendingOrders.filter((x) => x.id !== order.id);
      acct.history.push({
        id: id(), date: new Date(this.now).toLocaleString(), ts: this.now,
        symbol: sym, side: order.side, qty, closedQty, price: px,
        pnl: closedQty > 0 ? realized : null, isClose: closedQty > 0, fee, note: order.note,
      });
      if (acct.history.length > 5000) acct.history.splice(0, acct.history.length - 5000);
      this._recordEquityPoint(acct);
      this._emit("fill"); this._emit("account");
      return { ok: true, order, fillPrice: px, fee, qty, realizedPnL: realized };
    }

    _processPendingOrders() {
      for (const acct of Object.values(this.accounts)) {
        const still = [];
        for (const order of acct.pendingOrders) {
          const info = this.findSymbol(order.symbol);
          if (!info) { order.status = "REJECTED"; continue; }
          const tradableNow = this.isTradable(order.symbol);
          if (order.tif === "DAY") {
            const today = this._venueSessionDate(order.symbol, this.now);
            const clock = this._venueClock(this.now, SESSION_PROFILES[info.venue]?.timezone);
            if (order.createdWhileClosed && !order.activated) {
              if (today > order.sessionDate || (today === order.sessionDate && this._venueSessionEnded(info, clock))) {
                order.status = "EXPIRED"; continue;
              }
              if (today < order.sessionDate || !tradableNow) { still.push(order); continue; }
              order.activated = true;
              order.sessionDate = today;
            } else if (today !== order.sessionDate || this._venueSessionEnded(info, clock)) {
              order.status = "EXPIRED"; continue;
            }
          }
          if (!tradableNow) { still.push(order); continue; }
          const q = this.getQuote(order.symbol);
          if (!q) { still.push(order); continue; }
          let triggered = order.type === "LIMIT";
          if (order.type === "STOP" || order.type === "STOP_LIMIT") {
            triggered = order.side === "BUY" ? q.ask >= order.stopPrice : q.bid <= order.stopPrice;
          }
          if (order.type === "LIMIT") {
            triggered = order.side === "BUY" ? q.ask <= order.limitPrice : q.bid >= order.limitPrice;
          }
          if (!triggered) {
            if (order.tif === "IOC" || order.tif === "FOK") { order.status = "CANCELLED"; order.error = `${order.tif} order was not immediately marketable`; }
            else still.push(order);
            continue;
          }
          const result = this._executeMarket(acct, order);
          if (!result.ok) order.error = result.error;
          if (order.tif === "IOC" || order.tif === "FOK") {
            if (order.filled < order.qty) order.status = order.filled ? "PARTIAL_CANCELLED" : "CANCELLED";
          } else if (order.filled < order.qty && result.ok) {
            still.push(order);
          } else if (order.filled < order.qty && !result.ok && order.status === "PENDING") {
            still.push(order);
          }
        }
        acct.pendingOrders = still.filter((o) => ["PENDING", "PARTIAL"].includes(o.status));
      }
    }

    _checkStopsAndTargets() {
      for (const acct of Object.values(this.accounts)) {
        for (const pos of Object.values(acct.positions)) {
          const q = this.getQuote(pos.symbol);
          if (!q || !this.isTradable(pos.symbol) || pos.exitPending) continue;
          if (pos.qty > 0 && pos.trailPct) {
            pos.trailPeak = Math.max(pos.trailPeak || q.last, q.last);
            const trailing = pos.trailPeak * (1 - pos.trailPct / 100);
            if (pos.sl == null || trailing > pos.sl) pos.sl = trailing;
          } else if (pos.qty < 0 && pos.trailPct) {
            pos.trailPeak = Math.min(pos.trailPeak || q.last, q.last);
            const trailing = pos.trailPeak * (1 + pos.trailPct / 100);
            if (pos.sl == null || trailing < pos.sl) pos.sl = trailing;
          }
          let reason = "";
          if (pos.qty > 0 && pos.sl != null && q.bid <= pos.sl) reason = "Stop loss triggered";
          else if (pos.qty > 0 && pos.tp != null && q.bid >= pos.tp) reason = "Take profit triggered";
          else if (pos.qty < 0 && pos.sl != null && q.ask >= pos.sl) reason = "Stop loss (short) triggered";
          else if (pos.qty < 0 && pos.tp != null && q.ask <= pos.tp) reason = "Take profit (short) triggered";
          if (!reason) continue;
          pos.exitPending = true;
          const result = this.placeOrder({ accountId: acct.id, symbol: pos.symbol,
            side: pos.qty > 0 ? "SELL" : "BUY", type: "MARKET", qty: Math.abs(pos.qty), note: reason });
          const current = acct.positions[pos.symbol];
          if (current) current.exitPending = false;
        }
      }
    }

    cancelOrder(orderId, accountId) {
      const acct = this.getAccount(accountId);
      if (!acct) return false;
      const before = acct.pendingOrders.length;
      acct.pendingOrders = acct.pendingOrders.filter((o) => o.id !== orderId);
      this._emit("orders");
      return acct.pendingOrders.length < before;
    }

    closePosition(symbol, fraction = 1, accountId) {
      const acct = this.getAccount(accountId);
      const pos = acct?.positions[symbol];
      if (!pos) return { ok: false, error: "No position" };
      const qty = Math.abs(pos.qty) * clamp(fraction, 0.01, 1);
      const side = pos.qty > 0 ? "SELL" : "BUY";
      return this.placeOrder({
        accountId: acct.id,
        symbol,
        side,
        type: "MARKET",
        qty,
        note: fraction < 1 ? "Partial close" : "Close position",
      });
    }

    updatePositionProtective(symbol, { sl, tp, trailPct }, accountId) {
      const acct = this.getAccount(accountId);
      const pos = acct?.positions[symbol];
      if (!pos) return false;
      const nextSL = sl === undefined ? pos.sl : (sl === "" || sl == null ? null : Number(sl));
      const nextTP = tp === undefined ? pos.tp : (tp === "" || tp == null ? null : Number(tp));
      const nextTrail = trailPct === undefined ? pos.trailPct : (trailPct === "" || trailPct == null ? null : Number(trailPct));
      const tick = this._tickSize(symbol);
      const offTick = (v) => v != null && Math.abs(v / tick - Math.round(v / tick)) > 1e-6;
      if ([nextSL, nextTP].some((v) => v != null && (!Number.isFinite(v) || v <= 0 || offTick(v))) ||
          (nextTrail != null && (!Number.isFinite(nextTrail) || nextTrail <= 0 || nextTrail > 99))) return false;
      pos.sl = nextSL; pos.tp = nextTP; pos.trailPct = nextTrail;
      if (trailPct !== undefined && pos.trailPct) pos.trailPeak = this.getQuote(symbol)?.last || pos.avg;
      this._emit("account");
      return true;
    }

    // ----- Portfolio analytics -----
    equity(accountId) {
      const acct = this.getAccount(accountId);
      if (!acct) return 0;
      let mv = 0;
      for (const pos of Object.values(acct.positions)) {
        const q = this.getQuote(pos.symbol);
        const px = q ? q.last : pos.avg;
        mv += pos.qty * px;
      }
      return acct.cash + mv;
    }

    _recordEquityPoint(acct) {
      acct = acct || this.getAccount();
      if (!acct) return;
      const eq = this.equity(acct.id);
      const curve = acct.equityCurve;
      const last = curve[curve.length - 1];
      if (!last || this.now - last.t > 5000) {
        curve.push({ t: this.now, equity: eq });
        if (curve.length > 2000) curve.splice(0, curve.length - 1500);
      } else {
        last.equity = eq;
        last.t = this.now;
      }
    }

    analytics(accountId) {
      const acct = this.getAccount(accountId);
      if (!acct) return null;
      const closed = acct.history.filter((h) => h.isClose === true || (h.isClose == null && h.pnl != null && h.pnl !== 0));
      const wins = closed.filter((h) => (h.pnl || 0) > 0);
      const losses = closed.filter((h) => (h.pnl || 0) < 0);
      const gp = wins.reduce((s, h) => s + h.pnl, 0);
      const gl = losses.reduce((s, h) => s + Math.abs(h.pnl), 0);
      const eq = this.equity(acct.id);
      let grossExposure = 0, netExposure = 0;
      for (const pos of Object.values(acct.positions)) {
        const px = this.getQuote(pos.symbol)?.last || pos.avg;
        grossExposure += Math.abs(pos.qty) * px;
        netExposure += pos.qty * px;
      }
      const ret = (eq / acct.startingCash - 1) * 100;
      // Max drawdown from equity curve
      let peak = acct.startingCash;
      let maxDD = 0;
      for (const pt of acct.equityCurve) {
        peak = Math.max(peak, pt.equity);
        maxDD = Math.max(maxDD, (peak - pt.equity) / peak);
      }
      // Simple Sharpe proxy from daily PnL
      const days = Object.values(acct.dailyPnL);
      let sharpe = null;
      if (days.length >= 5) {
        const mean = days.reduce((a, b) => a + b, 0) / days.length;
        const varr =
          days.reduce((s, x) => s + (x - mean) * (x - mean), 0) / Math.max(1, days.length - 1);
        const std = Math.sqrt(varr) || 1e-9;
        sharpe = (mean / std) * Math.sqrt(252);
      }
      const holdTimes = closed
        .map((h) => {
          // approximate from history — limited
          return null;
        })
        .filter(Boolean);

      return {
        equity: eq,
        cash: acct.cash,
        returnPct: ret,
        realizedPnL: closed.reduce((s, h) => s + (h.pnl || 0), 0),
        feesPaid: acct.feesPaid,
        closedTrades: closed.length,
        winRate: closed.length ? wins.length / closed.length : null,
        profitFactor: gl > 0 ? gp / gl : gp > 0 ? Infinity : null,
        avgWin: wins.length ? gp / wins.length : null,
        avgLoss: losses.length ? gl / losses.length : null,
        maxDrawdown: maxDD,
        sharpe,
        bestTrade: wins.length ? Math.max(...wins.map((h) => h.pnl)) : null,
        worstTrade: losses.length ? Math.min(...losses.map((h) => h.pnl)) : null,
        equityCurve: acct.equityCurve.slice(),
        dailyPnL: { ...acct.dailyPnL },
        openPositions: Object.keys(acct.positions).length,
        exposure: grossExposure,
        netExposure,
      };
    }

    // ----- Replay helpers (no lookahead) -----
    createReplayCursor(symbol, rangeKey) {
      // Replay owns a point-in-time copy; live ticks cannot mutate bars mid-session.
      const bars = this.getCandles(symbol, rangeKey).map((bar) => ({ ...bar }));
      return {
        symbol,
        rangeKey,
        bars,
        index: Math.min(20, bars.length - 1),
        get visible() {
          return this.bars.slice(0, this.index + 1);
        },
        get canAdvance() {
          return this.index < this.bars.length - 1;
        },
        advance(n = 1) {
          this.index = Math.min(this.bars.length - 1, this.index + n);
          return this.visible;
        },
        reset(i = 20) {
          this.index = Math.min(i, this.bars.length - 1);
        },
      };
    }

    // ----- Simple backtest (engine-aware costs) -----
    runBacktest({ symbol, rangeKey, fast = 9, slow = 20, capital = 2500 }) {
      fast = Math.max(2, Math.floor(+fast || 9));
      slow = Math.max(fast + 1, Math.floor(+slow || 20));
      capital = Number(capital);
      if (!Number.isFinite(capital) || capital <= 0) return { ok: false, error: "Starting capital must be positive" };
      const bars = this.getCandles(symbol, rangeKey);
      if (bars.length < slow + 5) return { ok: false, error: "Not enough bars" };
      const closes = bars.map((b) => b.c);
      const ema = (arr, n) => {
        const k = 2 / (n + 1), out = [];
        let e = arr[0];
        for (let i = 0; i < arr.length; i++) { e = i === 0 ? arr[0] : arr[i] * k + e * (1 - k); out.push(e); }
        return out;
      };
      const sma = (arr, n) => arr.map((_, i) => i < n - 1 ? null : arr.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n);
      const f = ema(closes, fast), slowMA = sma(closes, slow);
      let cash = capital, units = 0, entry = 0, entryFee = 0;
      const trades = [], equity = [];
      const halfSpread = (px) => {
        const model = SPREAD_MODELS[this.spreadModel] || SPREAD_MODELS.normal;
        const info = this.findSymbol(symbol);
        const pct = (info?.market === "forex" || ["CME", "CBOT", "COMEX", "NYMEX"].includes(info?.venue)) ? model.pct * 0.05 : model.pct;
        return Math.max(this._tickSize(symbol) * model.ticks, px * pct) / 2;
      };
      const fee = (notional, qty) => this._commission(symbol, qty, notional);
      for (let i = slow; i < bars.length; i++) {
        // Signal is known only after bar i-1 closes; execute at bar i open.
        const signalUp = f[i - 1] > slowMA[i - 1] && f[i - 2] <= slowMA[i - 2];
        const signalDown = f[i - 1] < slowMA[i - 1] && f[i - 2] >= slowMA[i - 2];
        const mid = bars[i].o;
        if (!units && signalUp) {
          const estimatedQty = cash / mid;
          const fill = mid + halfSpread(mid) + mid * this.slippageBps / 10000 + this.marketImpactCoeff * Math.sqrt(estimatedQty) * mid;
          units = Math.max(0, cash / fill);
          entryFee = fee(units * fill, units);
          units = Math.max(0, (cash - entryFee) / fill);
          if (units <= 0) continue;
          entry = fill; entryFee = fee(units * fill, units);
          cash -= units * fill + entryFee;
          trades.push({ i, side: "BUY", px: fill, qty: units, fee: entryFee, t: bars[i].t });
        } else if (units && signalDown) {
          const fill = mid - halfSpread(mid) - mid * this.slippageBps / 10000 - this.marketImpactCoeff * Math.sqrt(units) * mid;
          const proceeds = units * fill, feeOut = fee(proceeds, units);
          const pnl = proceeds - feeOut - units * entry - entryFee;
          cash += proceeds - feeOut;
          trades.push({ i, side: "SELL", px: fill, qty: units, pnl, fee: feeOut, t: bars[i].t });
          units = 0; entry = 0; entryFee = 0;
        }
        equity.push({ t: bars[i].t, equity: cash + units * bars[i].c });
      }
      if (units > 0) {
        const midClose = bars[bars.length - 1].c;
        const fill = midClose - halfSpread(midClose) - midClose * this.slippageBps / 10000;
        const proceeds = units * fill, feeOut = fee(proceeds, units);
        const pnl = proceeds - feeOut - units * entry - entryFee;
        cash += proceeds - feeOut;
        trades.push({ i: bars.length - 1, side: "SELL", px: fill, qty: units, pnl, fee: feeOut, t: bars[bars.length - 1].t, reason: "end_of_test" });
        units = 0;
        if (equity.length) equity[equity.length - 1].equity = cash;
      }
      const end = cash;
      return {
        ok: true, start: capital, end, returnPct: (end / capital - 1) * 100,
        trades, closedTrades: trades.filter((t) => t.pnl != null).length,
        equity, bars: bars.length,
        note: "Signals use completed bars and execute on the next bar open. Includes simulated spread, slippage and commissions. Synthetic data; not evidence of future performance.",
      };
    }

    // ----- Indicator helpers (for strategy builder) -----
    static indicators = {
      sma(arr, n) {
        const out = new Array(arr.length).fill(null);
        let s = 0;
        for (let i = 0; i < arr.length; i++) {
          s += arr[i];
          if (i >= n) s -= arr[i - n];
          if (i >= n - 1) out[i] = s / n;
        }
        return out;
      },
      ema(arr, n) {
        const k = 2 / (n + 1);
        const out = [];
        let e = arr[0];
        for (let i = 0; i < arr.length; i++) {
          e = i === 0 ? arr[0] : arr[i] * k + e * (1 - k);
          out.push(e);
        }
        return out;
      },
      rsi(arr, n = 14) {
        const out = new Array(arr.length).fill(null);
        if (arr.length < n + 1) return out;
        let gains = 0, losses = 0;
        for (let i = 1; i <= n; i++) {
          const d = arr[i] - arr[i - 1];
          if (d >= 0) gains += d;
          else losses -= d;
        }
        let ag = gains / n, al = losses / n;
        out[n] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
        for (let i = n + 1; i < arr.length; i++) {
          const d = arr[i] - arr[i - 1];
          const g = d > 0 ? d : 0;
          const l = d < 0 ? -d : 0;
          ag = (ag * (n - 1) + g) / n;
          al = (al * (n - 1) + l) / n;
          out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
        }
        return out;
      },
      atr(bars, n = 14) {
        const out = new Array(bars.length).fill(null);
        const trs = bars.map((b, i) => {
          if (i === 0) return b.h - b.l;
          const prev = bars[i - 1].c;
          return Math.max(b.h - b.l, Math.abs(b.h - prev), Math.abs(b.l - prev));
        });
        let s = 0;
        for (let i = 0; i < bars.length; i++) {
          s += trs[i];
          if (i >= n) s -= trs[i - n];
          if (i >= n - 1) out[i] = s / n;
        }
        return out;
      },
    };

    /**
     * Visual strategy definition:
     * {
     *   name, side: "long"|"short"|"both",
     *   entryLogic: "all"|"any",  // AND / OR across entry rules
     *   exitLogic: "all"|"any",
     *   entries: [{ type, ...params }],
     *   exits: [{ type, ...params }],
     *   risk: { sizeMode: "fixed"|"pct"|"riskpct", size, riskPct, stopAtrMult, stopPct, takePct, trailPct }
     * }
     */
    runStrategy({ symbol, rangeKey, strategy, capital = 2500 }) {
      const bars = this.getCandles(symbol, rangeKey);
      capital = Number(capital);
      if (!Number.isFinite(capital) || capital <= 0) return { ok: false, error: "Starting capital must be positive" };
      if (!bars || bars.length < 60) return { ok: false, error: "Not enough bars for indicator warmup" };
      const st = strategy || {};
      if (!Array.isArray(st.entries) || !st.entries.length || st.entries.length > 20 || !Array.isArray(st.exits || []) || (st.exits || []).length > 20) return { ok: false, error: "Strategy needs 1–20 entry rules and no more than 20 exit rules" };
      if (!["long", "short", "both"].includes(st.side || "long") || !["all", "any"].includes(st.entryLogic || "all") || !["all", "any"].includes(st.exitLogic || "any")) return { ok: false, error: "Invalid strategy direction or rule logic" };
      const entryTypes = new Set(["ema_cross_up", "ema_cross_down", "sma_cross_up", "sma_cross_down", "price_above_sma", "price_below_sma", "rsi_below", "rsi_above", "rsi_cross_up", "rsi_cross_down", "breakout_high", "breakdown_low"]);
      const exitTypes = new Set(["opposite_ema_cross", "pct_stop", "pct_target", "trail_pct", "atr_stop", "rsi_above", "rsi_below", "max_bars"]);
      if (st.entries.some((r) => !r || !entryTypes.has(r.type)) || (st.exits || []).some((r) => !r || !exitTypes.has(r.type))) return { ok: false, error: "Strategy contains an unsupported rule" };
      for (const rule of [...st.entries, ...(st.exits || [])]) {
        for (const [key, value] of Object.entries(rule)) {
          if (key === "type" || key === "id") continue;
          if (!Number.isFinite(+value)) return { ok: false, error: `Invalid rule parameter: ${key}` };
          if (key === "level" && (+value < 0 || +value > 100)) return { ok: false, error: "RSI levels must be between 0 and 100" };
          if (key === "period" && (+value < 2 || +value > 200)) return { ok: false, error: "Moving-average period must be between 2 and 200" };
          if (key === "lookback" && (+value < 2 || +value > 500)) return { ok: false, error: "Breakout lookback must be between 2 and 500 bars" };
          if (key === "pct" && (+value <= 0 || +value > 99)) return { ok: false, error: "Stop/target percentages must be above 0 and at most 99" };
          if (key === "mult" && (+value <= 0 || +value > 50)) return { ok: false, error: "ATR multiple must be above 0 and at most 50" };
          if (key === "bars" && (+value < 1 || +value > 5000)) return { ok: false, error: "Holding bars must be between 1 and 5000" };
        }
      }
      const riskInput = st.risk || {};
      if (riskInput.sizeMode && !["fixed", "pct", "riskpct"].includes(riskInput.sizeMode)) return { ok: false, error: "Invalid position sizing mode" };
      for (const k of ["size", "riskPct", "stopPct", "stopAtrMult", "takePct", "trailPct"]) {
        if (riskInput[k] != null && riskInput[k] !== "" && (!Number.isFinite(+riskInput[k]) || +riskInput[k] < 0)) return { ok: false, error: `Invalid risk setting: ${k}` };
      }
      if (+riskInput.size > 1e7 || +riskInput.riskPct > 100 || +riskInput.stopPct > 99 || +riskInput.takePct > 1000 || +riskInput.trailPct > 99 || +riskInput.stopAtrMult > 50) return { ok: false, error: "Risk setting is outside the supported range" };
      const closes = bars.map((b) => b.c);
      const highs = bars.map((b) => b.h);
      const lows = bars.map((b) => b.l);

      // Precompute series used by rules
      const series = {
        close: closes,
        high: highs,
        low: lows,
        open: bars.map((b) => b.o),
        sma9: MarketEngine.indicators.sma(closes, 9),
        sma20: MarketEngine.indicators.sma(closes, 20),
        sma50: MarketEngine.indicators.sma(closes, 50),
        ema9: MarketEngine.indicators.ema(closes, 9),
        ema21: MarketEngine.indicators.ema(closes, 21),
        rsi14: MarketEngine.indicators.rsi(closes, 14),
        atr14: MarketEngine.indicators.atr(bars, 14),
      };

      const halfSpread = (px) => {
        const model = SPREAD_MODELS[this.spreadModel] || SPREAD_MODELS.normal;
        const info = this.findSymbol(symbol);
        const pct = (info?.market === "forex" || ["CME", "CBOT", "COMEX", "NYMEX"].includes(info?.venue)) ? model.pct * 0.05 : model.pct;
        return Math.max(this._tickSize(symbol) * model.ticks, px * pct) / 2;
      };
      const feeOf = (notional, qty) => this._commission(symbol, qty, notional);

      const evalRule = (rule, i, pos) => {
        if (!rule || i < 1) return false;
        const t = rule.type;
        const p = (k, d) => (rule[k] != null && rule[k] !== "" ? +rule[k] : d);
        if (t === "ema_cross_up") {
          const f = series.ema9, s = series.ema21;
          return f[i] != null && s[i] != null && f[i] > s[i] && f[i - 1] <= s[i - 1];
        }
        if (t === "ema_cross_down") {
          const f = series.ema9, s = series.ema21;
          return f[i] != null && s[i] != null && f[i] < s[i] && f[i - 1] >= s[i - 1];
        }
        if (t === "sma_cross_up") {
          const f = series.sma9, s = series.sma20;
          return f[i] != null && s[i] != null && f[i] > s[i] && f[i - 1] <= s[i - 1];
        }
        if (t === "sma_cross_down") {
          const f = series.sma9, s = series.sma20;
          return f[i] != null && s[i] != null && f[i] < s[i] && f[i - 1] >= s[i - 1];
        }
        if (t === "price_above_sma") {
          const n = p("period", 20);
          const s = n === 50 ? series.sma50 : n === 9 ? series.sma9 : series.sma20;
          return s[i] != null && closes[i] > s[i];
        }
        if (t === "price_below_sma") {
          const n = p("period", 20);
          const s = n === 50 ? series.sma50 : n === 9 ? series.sma9 : series.sma20;
          return s[i] != null && closes[i] < s[i];
        }
        if (t === "rsi_below") return series.rsi14[i] != null && series.rsi14[i] < p("level", 30);
        if (t === "rsi_above") return series.rsi14[i] != null && series.rsi14[i] > p("level", 70);
        if (t === "rsi_cross_up") {
          const lvl = p("level", 30);
          return series.rsi14[i] != null && series.rsi14[i - 1] != null &&
            series.rsi14[i] > lvl && series.rsi14[i - 1] <= lvl;
        }
        if (t === "rsi_cross_down") {
          const lvl = p("level", 70);
          return series.rsi14[i] != null && series.rsi14[i - 1] != null &&
            series.rsi14[i] < lvl && series.rsi14[i - 1] >= lvl;
        }
        if (t === "breakout_high") {
          const look = Math.max(2, p("lookback", 20));
          if (i < look) return false;
          let mx = -Infinity;
          for (let j = i - look; j < i; j++) mx = Math.max(mx, highs[j]);
          return closes[i] > mx;
        }
        if (t === "breakdown_low") {
          const look = Math.max(2, p("lookback", 20));
          if (i < look) return false;
          let mn = Infinity;
          for (let j = i - look; j < i; j++) mn = Math.min(mn, lows[j]);
          return closes[i] < mn;
        }
        if (t === "atr_stop" && pos) {
          const atr = pos.entryAtr;
          if (atr == null) return false;
          const mult = p("mult", 2);
          if (pos.side === "long") return lows[i] <= pos.entry - atr * mult;
          return highs[i] >= pos.entry + atr * mult;
        }
        if (t === "pct_stop" && pos) {
          const pct = p("pct", 2) / 100;
          if (pos.side === "long") return closes[i] <= pos.entry * (1 - pct);
          return closes[i] >= pos.entry * (1 + pct);
        }
        if (t === "pct_target" && pos) {
          const pct = p("pct", 4) / 100;
          if (pos.side === "long") return closes[i] >= pos.entry * (1 + pct);
          return closes[i] <= pos.entry * (1 - pct);
        }
        if (t === "trail_pct" && pos) {
          const pct = p("pct", 2.5) / 100;
          if (pos.side === "long") {
            pos.peak = Math.max(pos.peak ?? pos.entry, highs[i]);
            return closes[i] <= pos.peak * (1 - pct);
          }
          pos.peak = Math.min(pos.peak ?? pos.entry, lows[i]);
          return closes[i] >= pos.peak * (1 + pct);
        }
        if (t === "opposite_ema_cross" && pos) {
          if (pos.side === "long") {
            const f = series.ema9, s = series.ema21;
            return f[i] < s[i] && f[i - 1] >= s[i - 1];
          }
          const f = series.ema9, s = series.ema21;
          return f[i] > s[i] && f[i - 1] <= s[i - 1];
        }
        if (t === "max_bars" && pos) {
          return i - pos.entryIndex >= Math.max(1, p("bars", 20));
        }
        return false;
      };

      const matchRules = (rules, logic, i, pos) => {
        if (!rules || !rules.length) return false;
        if (logic === "any") return rules.some((r) => evalRule(r, i, pos));
        return rules.every((r) => evalRule(r, i, pos));
      };

      const risk = st.risk || {};
      const sideMode = st.side || "long";
      let cash = capital;
      let pos = null;
      const trades = [];
      const equity = [];
      let peakEq = capital;
      let maxDD = 0;

      const openPos = (side, i) => {
        const px = bars[i].o;
        const ask = px + halfSpread(px);
        const bid = px - halfSpread(px);
        const fill = side === "long" ? ask : bid;
        let qty = 0;
        if (risk.sizeMode === "pct") {
          const use = cash * ((+risk.size || 10) / 100);
          qty = use / fill;
        } else if (risk.sizeMode === "riskpct") {
          const riskAmt = cash * ((+risk.riskPct || 1) / 100);
          let stopDist = fill * ((+risk.stopPct || 2) / 100);
          if (risk.stopAtrMult && series.atr14[i - 1]) {
            stopDist = series.atr14[i - 1] * (+risk.stopAtrMult || 2);
          }
          qty = stopDist > 0 ? riskAmt / stopDist : 0;
        } else {
          qty = +risk.size || 1;
        }
        if (qty <= 0 || !isFinite(qty)) return;
        if (side === "long") {
          let entryFee = feeOf(qty * fill, qty);
          if (qty * fill + entryFee > cash) qty = Math.max(0, (cash - this.commissionMin) / fill);
          if (qty <= 0) return;
          entryFee = feeOf(qty * fill, qty);
          if (qty * fill + entryFee > cash + 1e-8) return;
          cash -= qty * fill + entryFee;
          pos = { side, qty, entry: fill, entryIndex: i, entryAtr: series.atr14[i - 1], entryT: bars[i].t, fee: entryFee, peak: fill };
        } else {
          const entryFee = feeOf(qty * fill, qty);
          cash += qty * fill - entryFee;
          pos = { side, qty, entry: fill, entryIndex: i, entryAtr: series.atr14[i - 1], entryT: bars[i].t, fee: entryFee, peak: fill };
        }
        trades.push({
          i,
          t: bars[i].t,
          side: side === "long" ? "BUY" : "SELL_SHORT",
          px: fill,
          qty,
          fee: pos.fee,
        });
      };

      const closePos = (i, reason, exitMid = bars[i].o) => {
        if (!pos) return;
        const px = exitMid;
        const ask = px + halfSpread(px);
        const bid = px - halfSpread(px);
        const fill = pos.side === "long" ? bid : ask;
        const fee = feeOf(pos.qty * fill, pos.qty);
        let pnl;
        if (pos.side === "long") {
          pnl = (fill - pos.entry) * pos.qty - pos.fee - fee;
          cash += pos.qty * fill - fee;
        } else {
          pnl = (pos.entry - fill) * pos.qty - pos.fee - fee;
          cash -= pos.qty * fill + fee; // buy to cover
        }
        trades.push({
          i,
          t: bars[i].t,
          side: pos.side === "long" ? "SELL" : "COVER",
          px: fill,
          qty: pos.qty,
          pnl,
          fee,
          reason,
          holdBars: i - pos.entryIndex,
        });
        pos = null;
      };

      // Warmup. Signals from a completed candle execute no earlier than the next candle open.
      const startI = 55;
      for (let i = startI; i < bars.length; i++) {
        if (pos) {
          const prev = i - 1;
          const entryAtr = pos.entryAtr;
          let stopHit = false, stopFill = bars[i].o, stopReason = "risk_stop";
          const stopPct = +risk.stopPct > 0 ? +risk.stopPct / 100 : null;
          const takePct = +risk.takePct > 0 ? +risk.takePct / 100 : null;
          const trailPct = +risk.trailPct > 0 ? +risk.trailPct / 100 : null;
          let stopLevel = null, targetLevel = null;
          if (pos.side === "long") {
            if (stopPct) stopLevel = pos.entry * (1 - stopPct);
            if (risk.stopAtrMult && entryAtr) { const atrStop = pos.entry - entryAtr * (+risk.stopAtrMult || 2); stopLevel = stopLevel == null ? atrStop : Math.max(stopLevel, atrStop); }
            if (trailPct) { const tr = (pos.peak || pos.entry) * (1 - trailPct); stopLevel = stopLevel == null ? tr : Math.max(stopLevel, tr); }
            if (takePct) targetLevel = pos.entry * (1 + takePct);
            if (stopLevel != null && lows[i] <= stopLevel) {
              stopHit = true; stopFill = Math.min(bars[i].o, stopLevel); stopReason = "protective_stop";
            } else if (targetLevel != null && highs[i] >= targetLevel) {
              stopHit = true; stopFill = Math.max(bars[i].o, targetLevel); stopReason = "take_profit";
            }
          } else {
            if (stopPct) stopLevel = pos.entry * (1 + stopPct);
            if (risk.stopAtrMult && entryAtr) { const atrStop = pos.entry + entryAtr * (+risk.stopAtrMult || 2); stopLevel = stopLevel == null ? atrStop : Math.min(stopLevel, atrStop); }
            if (trailPct) { const tr = (pos.peak || pos.entry) * (1 + trailPct); stopLevel = stopLevel == null ? tr : Math.min(stopLevel, tr); }
            if (takePct) targetLevel = pos.entry * (1 - takePct);
            if (stopLevel != null && highs[i] >= stopLevel) {
              stopHit = true; stopFill = Math.max(bars[i].o, stopLevel); stopReason = "protective_stop";
            } else if (targetLevel != null && lows[i] <= targetLevel) {
              stopHit = true; stopFill = Math.min(bars[i].o, targetLevel); stopReason = "take_profit";
            }
          }
          if (stopHit) closePos(i, stopReason, stopFill);
          else {
            const userExits = st.exits || [];
            if (userExits.length && matchRules(userExits, st.exitLogic || "any", prev, pos)) closePos(i, "exit_rule", bars[i].o);
            else if (pos && trailPct) pos.peak = pos.side === "long" ? Math.max(pos.peak || pos.entry, highs[i]) : Math.min(pos.peak || pos.entry, lows[i]);
          }
        }

        if (!pos) {
          const entries = st.entries || [];
          if (entries.length && matchRules(entries, st.entryLogic || "all", i - 1, null)) {
            let dir = sideMode === "short" ? "short" : "long";
            if (sideMode === "both") {
              const shortBias = entries.some((r) => /down|below|breakdown|rsi_above|rsi_cross_down/.test(r.type));
              const longBias = entries.some((r) => /up|above|breakout|rsi_below|rsi_cross_up/.test(r.type));
              if (shortBias && !longBias) dir = "short";
            }
            openPos(dir, i);
          }
        }
        let eq = cash;
        if (pos) eq = pos.side === "long" ? cash + pos.qty * closes[i] : cash - pos.qty * closes[i];
        peakEq = Math.max(peakEq, eq);
        maxDD = Math.max(maxDD, peakEq > 0 ? (peakEq - eq) / peakEq : 0);
        equity.push({ t: bars[i].t, equity: eq });
      }
      if (pos) {
        closePos(bars.length - 1, "end_of_test", bars[bars.length - 1].c);
        if (equity.length) equity[equity.length - 1].equity = cash;
      }
      const endEq = cash;

      const closed = trades.filter((t) => t.pnl != null);
      const wins = closed.filter((t) => t.pnl > 0);
      const losses = closed.filter((t) => t.pnl <= 0);
      const gp = wins.reduce((s, t) => s + t.pnl, 0);
      const gl = losses.reduce((s, t) => s + Math.abs(t.pnl), 0);
      const avgHold =
        closed.length && closed.some((t) => t.holdBars != null)
          ? closed.reduce((s, t) => s + (t.holdBars || 0), 0) / closed.length
          : null;

      return {
        ok: true,
        start: capital,
        end: endEq,
        returnPct: (endEq / capital - 1) * 100,
        trades,
        closedTrades: closed.length,
        winRate: closed.length ? wins.length / closed.length : null,
        profitFactor: gl > 0 ? gp / gl : gp > 0 ? Infinity : null,
        maxDrawdown: maxDD,
        avgHoldBars: avgHold,
        equity,
        bars: bars.length,
        strategyName: st.name || "Untitled",
        note:
          "Visual strategy backtest on engine series with spread + fees. Synthetic path — not proof of edge. No lookahead: rules only use bars ≤ i.",
      };
    }

    // ----- Persistence -----
    exportState() {
      return {
        version: this.version,
        regime: this.regime,
        spreadModel: this.spreadModel,
        accounts: this.accounts,
        activeAccountId: this.activeAccountId,
        prices: this.prices,
        events: this.events.slice(-50),
        strategies: this.strategies || [],
      };
    }

    importState(data) {
      if (!data || typeof data !== "object") return false;
      const schemaVersion = Number.parseFloat(data.version);
      if (!Number.isFinite(schemaVersion) || Math.floor(schemaVersion) !== 7) return false;
      if (REGIMES[data.regime]) this.regime = data.regime;
      if (SPREAD_MODELS[data.spreadModel]) this.spreadModel = data.spreadModel;
      const validAccounts = Object.create(null);
      if (data.accounts && typeof data.accounts === "object" && !Array.isArray(data.accounts)) {
        for (const [key, raw] of Object.entries(data.accounts)) {
          if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) continue;
          if (!raw || typeof raw !== "object" || !raw.positions || typeof raw.positions !== "object") continue;
          const cash = Number(raw.cash);
          if (!Number.isFinite(cash) || cash < 0 || !Array.isArray(raw.pendingOrders) || !Array.isArray(raw.history)) continue;
          const positions = {};
          for (const [sym, p] of Object.entries(raw.positions)) {
            if (!this.findSymbol(sym) || !p || !Number.isFinite(+p.qty) || !Number.isFinite(+p.avg) || +p.avg <= 0) continue;
            if (Math.abs(+p.qty) < 1e-10) continue;
            positions[sym] = { ...p, symbol: sym, qty: +p.qty, avg: +p.avg,
              side: +p.qty > 0 ? "LONG" : "SHORT",
              trailPeak: Number.isFinite(+p.trailPeak) && +p.trailPeak > 0 ? +p.trailPeak : +p.avg,
              exitPending: false,
              openedAt: Number.isFinite(+p.openedAt) ? +p.openedAt : this.now,
              sl: p.sl == null ? null : (Number.isFinite(+p.sl) && +p.sl > 0 ? +p.sl : null),
              tp: p.tp == null ? null : (Number.isFinite(+p.tp) && +p.tp > 0 ? +p.tp : null),
              trailPct: p.trailPct == null ? null : (Number.isFinite(+p.trailPct) && +p.trailPct > 0 && +p.trailPct <= 99 ? +p.trailPct : null),
              entryFees: Number.isFinite(+p.entryFees) && +p.entryFees >= 0 ? +p.entryFees : 0,
            };
          }
          const clean = this._newAccount(key, String(raw.name || "Paper Account"), Number.isFinite(+raw.startingCash) && +raw.startingCash > 0 ? +raw.startingCash : cash);
          validAccounts[key] = { ...clean, ...raw, cash, positions,
            startingCash: clean.startingCash,
            equityCurve: Array.isArray(raw.equityCurve) ? raw.equityCurve.filter((p) => p && Number.isFinite(+p.t) && Number.isFinite(+p.equity)).slice(-2000) : clean.equityCurve,
            pendingOrders: raw.pendingOrders.filter((o) => o && this.findSymbol(o.symbol) && ["BUY", "SELL"].includes(o.side) && ["MARKET", "LIMIT", "STOP", "STOP_LIMIT"].includes(o.type) && ["DAY", "GTC", "IOC", "FOK"].includes(o.tif) && ["PENDING", "PARTIAL"].includes(o.status) && Number.isFinite(+o.qty) && +o.qty > 0 && Number.isFinite(Number(o.filled || 0)) && Number(o.filled || 0) >= 0 && Number(o.filled || 0) < +o.qty && (o.type !== "LIMIT" && o.type !== "STOP_LIMIT" || Number.isFinite(+o.limitPrice) && +o.limitPrice > 0) && (o.type !== "STOP" && o.type !== "STOP_LIMIT" || Number.isFinite(+o.stopPrice) && +o.stopPrice > 0)).slice(0, 1000),
            history: raw.history.filter((h) => h && this.findSymbol(h.symbol) && Number.isFinite(+h.ts)).slice(-5000).map((h) => ({ ...h, qty: Number(h.qty) || 0, price: Number(h.price) || 0, fee: Number(h.fee) || 0, pnl: h.pnl == null ? null : (Number(h.pnl) || 0) })),
            dailyPnL: raw.dailyPnL && typeof raw.dailyPnL === "object" && !Array.isArray(raw.dailyPnL) ? Object.fromEntries(Object.entries(raw.dailyPnL).filter(([, v]) => Number.isFinite(+v)).map(([k, v]) => [k, +v])) : {},
            feesPaid: Number.isFinite(+raw.feesPaid) && +raw.feesPaid >= 0 ? +raw.feesPaid : 0,
          };
        }
      }
      const hasAccountPayload = data.accounts && typeof data.accounts === "object" && !Array.isArray(data.accounts) && Object.keys(data.accounts).length > 0;
      if (hasAccountPayload && !Object.keys(validAccounts).length) return false;
      if (Object.keys(validAccounts).length) {
        this.accounts = validAccounts;
        this.activeAccountId = Object.prototype.hasOwnProperty.call(validAccounts, data.activeAccountId) ? data.activeAccountId : Object.keys(validAccounts)[0];
      }
      if (Array.isArray(data.strategies)) this.strategies = data.strategies.filter((x) => x && typeof x === "object").slice(0, 200);
      if (data.prices && typeof data.prices === "object") {
        for (const [sym, q] of Object.entries(data.prices)) {
          if (!this.findSymbol(sym) || !q || !Number.isFinite(+q.mid) || +q.mid <= 0) continue;
          this._setQuote(sym, +q.mid, { last: Number.isFinite(+q.last) ? +q.last : +q.mid });
        }
      }
      if (Array.isArray(data.events)) this.events = data.events.filter((e) => e && Number.isFinite(+e.t)).slice(-100);
      this._emit("account");
      return true;
    }

    // ----- Pub/sub -----
    on(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    _emit(type) {
      for (const fn of this.listeners) {
        try {
          fn(type, this);
        } catch (e) {
          console.error(e);
        }
      }
    }

    // Coinbase public Advanced Trade ticker. Simulation remains active as a fallback.
    connectCrypto() {
      if (this._cryptoSocket || typeof WebSocket === "undefined") return;
      this._cryptoManualDisconnect = false;
      clearTimeout(this._cryptoReconnectTimer);
      this._cryptoReconnectTimer = null;
      try {
        const ws = new WebSocket("wss://advanced-trade-ws.coinbase.com");
        this._cryptoSocket = ws;
        ws.onopen = () => {
          this._cryptoReconnectAttempts = 0;
          ws.send(JSON.stringify({
            type: "subscribe",
            channel: "ticker",
            product_ids: CATALOG.crypto.map((c) => c[0])
          }));
          this._cryptoLive = true;
          this._emit("feed");
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            // Advanced Trade ticker events contain an array of ticker updates.
            const tickers = (msg.events || []).flatMap((event) => event.tickers || []);
            // Accept the legacy ticker shape too, should Coinbase send it.
            if (msg.type === "ticker" && msg.product_id) tickers.push({
              product_id: msg.product_id, price: msg.price, last_size: msg.last_size
            });
            let updated = false;
            for (const ticker of tickers) {
              const symbol = ticker.product_id;
              const price = Number(ticker.price);
              if (!symbol || !this.findSymbol(symbol) ||
                  this.findSymbol(symbol).market !== "crypto" ||
                  !Number.isFinite(price) || price <= 0) continue;
              this.now = Date.now();
              this._lastCryptoMessage = this.now;
              this._setQuote(symbol, price, { last: price });
              this._updateLiveCandle(symbol, price, Math.max(0.000001, Number(ticker.last_size) || 0.000001));
              updated = true;
            }
            if (updated) {
              this._processPendingOrders();
              this._checkStopsAndTargets();
              for (const acct of Object.values(this.accounts)) this._recordEquityPoint(acct);
              this._emit("cryptoTick");
            }
          } catch (_) { /* Ignore malformed or non-price feed messages. */ }
        };
        ws.onclose = () => {
          if (this._cryptoSocket === ws) this._cryptoSocket = null;
          this._cryptoLive = false;
          this._emit("feed");
          if (!this._cryptoManualDisconnect) {
            const delay = Math.min(30000, 1500 * Math.pow(2, this._cryptoReconnectAttempts++));
            clearTimeout(this._cryptoReconnectTimer);
            this._cryptoReconnectTimer = setTimeout(() => this.connectCrypto(), delay);
          }
        };
        ws.onerror = () => { try { ws.close(); } catch (_) {} };
      } catch (_) {
        this._cryptoLive = false;
        if (!this._cryptoManualDisconnect) {
          const delay = Math.min(30000, 1500 * Math.pow(2, this._cryptoReconnectAttempts++));
          this._cryptoReconnectTimer = setTimeout(() => this.connectCrypto(), delay);
        }
      }
    }

    disconnectCrypto() {
      this._cryptoManualDisconnect = true;
      clearTimeout(this._cryptoReconnectTimer); this._cryptoReconnectTimer = null;
      if (this._cryptoSocket) {
        const ws = this._cryptoSocket; this._cryptoSocket = null;
        try { ws.close(); } catch (_) {}
      }
      this._cryptoLive = false; this._emit("feed");
    }

    get feedStatus() {
      if (this._cryptoLive && Date.now() - this._lastCryptoMessage < 30000) return "CRYPTO LIVE + SIM";
      if (this._simLive) return "SIMULATED LIVE";
      return "PAUSED";
    }
  }

  // Exports
  global.VantiqMarketEngine = MarketEngine;
  global.VANTIQ_CATALOG = CATALOG;
  global.VANTIQ_REGIMES = REGIMES;
  global.VANTIQ_isNYSEHoliday = isNYSEHoliday;
  global.VANTIQ_usd = usd;
})(typeof window !== "undefined" ? window : globalThis);
