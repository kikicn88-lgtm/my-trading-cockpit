/* ==========================================================================
   波段作戰室 — 美股・港股 Swing Trading Cockpit
   Dual-market (US / HK) FX-aware risk management, HK board-lot sizing & offline PWA
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'swing_trading_cockpit_ushk_v2';

  const REGIMES = {
    bull: {
      label: '多頭進攻',
      capPct: 80,
      note: 'SPY/QQQ 與恒指/科指站穩 20EMA 多頭排列：可積極佈局強勢突破與 VCP 型態，總持股水位上限 80%，單筆風險 1%～1.5%。'
    },
    range: {
      label: '區間震盪',
      capPct: 50,
      note: '指數高檔箱型整理、板塊輪動快：不追高、逢支撐回測佈局，總持股控制在 50% 以內，達 +1.5R～+2R 適度減碼鎖利。'
    },
    bear: {
      label: '空頭防守',
      capPct: 20,
      note: '指數跌破 50MA 或波動率（VIX）飆升：現金為王，總持股不超過 20%，僅做極高盈虧比反彈並嚴守 0.5% 停損紀律。'
    }
  };

  const DISCIPLINE_ITEMS = [
    '美股大盤 (SPY/QQQ) 或港股恒指/科指趨勢配合，未逆勢接刀',
    'K 線型態明確（VCP / 箱型突破 / 回測 20EMA）且成交量配合',
    '停損位設在結構支撐下方，單筆風險嚴控在 1R 預算內',
    '股價未過度乖離均線，進場點具備至少 1:2 風險報酬比',
    '已確認財報（Earnings）、FOMC/CPI 或重大業績公佈跳空風險'
  ];

  const STRATEGY_TAGS = ['VCP突破', '箱型突破', '回測20EMA', '財報後缺口', '強勢股拉回', '紀律停損'];

  function createDemoState() {
    const today = new Date().toISOString().slice(0, 10);
    return {
      settings: {
        capital: 100000,
        currency: 'USD', // Primary account display currency: 'USD' | 'HKD'
        colorMode: 'us', // 'us' (綠漲紅跌) | 'tw' (紅漲綠跌)
        regime: 'bull',
        fxRate: 7.78, // 1 USD = 7.78 HKD
        includeHkCosts: true,
        bannerDismissed: false
      },
      positions: [
        {
          id: 'pos-demo-us1',
          market: 'US',
          symbol: 'NVDA',
          name: '輝達',
          shares: 150,
          lotSize: 1,
          entry: 132.5,
          current: 143.2,
          initialStop: 124.5,
          stop: 133.5,
          target: 156.0,
          entryDate: '2026-11-22',
          strategy: 'VCP突破',
          note: '帶量突破整理平台，已將停損上移至成本上方鎖利'
        },
        {
          id: 'pos-demo-hk1',
          market: 'HK',
          symbol: '0700.HK',
          name: '騰訊控股',
          shares: 300,
          lotSize: 100,
          entry: 408.0,
          current: 426.4,
          initialStop: 390.0,
          stop: 390.0,
          target: 462.0,
          entryDate: '2026-12-01',
          strategy: '回測20EMA',
          note: '3 手（每手 100 股），回測 20EMA 縮量止跌轉強，跌破 390 嚴格停損'
        }
      ],
      watchlist: [
        {
          id: 'watch-demo-us1',
          market: 'US',
          symbol: 'PLTR',
          name: 'Palantir',
          lotSize: 1,
          trigger: 68.5,
          stop: 63.0,
          target: 82.0,
          note: '觀察是否帶量突破 68.5 樞紐點，站上才出手'
        },
        {
          id: 'watch-demo-hk1',
          market: 'HK',
          symbol: '1810.HK',
          name: '小米集團',
          lotSize: 200,
          trigger: 29.8,
          stop: 27.8,
          target: 34.8,
          note: '每手 200 股，等縮量整理末端帶量突破箱頂介入'
        }
      ],
      journal: [
        {
          id: 'j-demo-1',
          market: 'US',
          symbol: 'META',
          name: 'Meta Platforms',
          shares: 30,
          lotSize: 1,
          entry: 562.0,
          exit: 618.5,
          initialStop: 538.0,
          pnl: 1695,
          rMultiple: 2.35,
          strategy: '箱型突破',
          entryDate: '2026-10-16',
          exitDate: '2026-11-04',
          note: '突破後沿 10EMA 推進，跌破短期趨勢線獲利了結'
        },
        {
          id: 'j-demo-2',
          market: 'HK',
          symbol: '9988.HK',
          name: '阿里巴巴',
          shares: 500,
          lotSize: 100,
          entry: 96.5,
          exit: 91.8,
          initialStop: 91.5,
          pnl: -2590,
          rMultiple: -0.94,
          strategy: '紀律停損',
          entryDate: '2026-11-07',
          exitDate: '2026-11-14',
          note: '5 手進場後恒科指轉弱，觸及停損果斷出場未凹單'
        },
        {
          id: 'j-demo-3',
          market: 'US',
          symbol: 'MSFT',
          name: '微軟',
          shares: 40,
          lotSize: 1,
          entry: 418.0,
          exit: 451.6,
          initialStop: 402.0,
          pnl: 1344,
          rMultiple: 2.1,
          strategy: '強勢股拉回',
          entryDate: '2026-11-18',
          exitDate: today,
          note: '財報後回測缺口支撐有效，順勢吃到波段主升'
        }
      ]
    };
  }

  function createEmptyState() {
    return {
      settings: {
        capital: 100000,
        currency: 'USD',
        colorMode: 'us',
        regime: 'bull',
        fxRate: 7.78,
        includeHkCosts: true,
        bannerDismissed: false
      },
      positions: [],
      watchlist: [],
      journal: []
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDemoState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.settings) {
        return createDemoState();
      }
      return {
        settings: Object.assign(createEmptyState().settings, parsed.settings),
        positions: Array.isArray(parsed.positions) ? parsed.positions : [],
        watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
        journal: Array.isArray(parsed.journal) ? parsed.journal : []
      };
    } catch {
      return createDemoState();
    }
  }

  let state = loadState();
  let activeTab = 'overview';
  let activeSubTab = 'positions';
  let marketFilter = 'ALL'; // 'ALL' | 'US' | 'HK'
  let calcRiskPct = 1;
  let checklistState = DISCIPLINE_ITEMS.map(() => false);
  let lastCalcResult = null;
  let toastTimer = null;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast('無法寫入本機儲存空間，請檢查 Safari 隱私設定');
    }
  }

  /* ========================================================================
     Currency, FX Conversion & Financial Calculations
     ======================================================================== */

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function marketCurrency(market) {
    return market === 'HK' ? 'HKD' : 'USD';
  }

  function currencyPrefix(curr) {
    const c = curr || state.settings.currency;
    return c === 'HKD' ? 'HK$\u00A0' : 'US$\u00A0';
  }

  function convertCurrency(amount, fromCurr, toCurr) {
    const val = Number(amount) || 0;
    if (fromCurr === toCurr) return val;
    const fx = Number(state.settings.fxRate) || 7.78;
    if (fromCurr === 'USD' && toCurr === 'HKD') return val * fx;
    if (fromCurr === 'HKD' && toCurr === 'USD') return val / fx;
    return val;
  }

  function formatMoney(val, showSign = false, curr = null) {
    const num = Number(val) || 0;
    const abs = Math.abs(num);
    const targetCurr = curr || state.settings.currency;
    const decimals = abs >= 10000 ? 0 : 2;
    const formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    const sign = num > 0 ? (showSign ? '+' : '') : num < 0 ? '-' : '';
    return `${sign}${currencyPrefix(targetCurr)}${formatted}`;
  }

  function formatPrice(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return '--';
    return Number(num.toFixed(2)).toLocaleString('en-US', {
      minimumFractionDigits: num < 100 ? 2 : 1,
      maximumFractionDigits: 2
    });
  }

  function formatPct(val, showSign = false) {
    const num = Number(val) || 0;
    const sign = num > 0 && showSign ? '+' : '';
    return `${sign}${num.toFixed(2)}%`;
  }

  function formatR(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return '--';
    const sign = num > 0 ? '+' : '';
    return `${sign}${num.toFixed(2)}R`;
  }

  function formatSharesLabel(shares, market, lotSize = 100) {
    const qty = Math.round(Number(shares) || 0);
    if (market === 'HK') {
      const ls = Math.max(1, Number(lotSize) || 100);
      if (qty >= ls && qty % ls === 0) {
        const hands = qty / ls;
        return `${hands} 手 (${qty.toLocaleString('en-US')} 股)`;
      }
      return `${qty.toLocaleString('en-US')} 股`;
    }
    return `${qty.toLocaleString('en-US')} 股`;
  }

  function marketBadgeHtml(market) {
    const m = market === 'HK' ? 'HK' : 'US';
    return `<span class="market-pill ${m.toLowerCase()} mono">${m}</span>`;
  }

  // HKEX round-trip estimated cost: 0.1% stamp duty each side + ~0.0085% levies + 0.03% brokerage (~0.1385% per side)
  function estimateRoundTripCost(entryVal, exitVal, market) {
    if (market === 'HK' && state.settings.includeHkCosts) {
      const ratePerSide = 0.001 + 0.000085 + 0.0003;
      return (entryVal + exitVal) * ratePerSide;
    }
    return 0;
  }

  function calcPositionMetrics(pos) {
    const mkt = pos.market === 'HK' ? 'HK' : 'US';
    const curr = marketCurrency(mkt);
    const cost = pos.entry * pos.shares;
    const marketValue = pos.current * pos.shares;
    const fees = estimateRoundTripCost(cost, marketValue, mkt);
    const pnl = marketValue - cost - fees;
    const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
    const initialUnitRisk = Math.max(0.0001, pos.entry - (pos.initialStop ?? pos.stop));
    const currentR = (pos.current - pos.entry) / initialUnitRisk;
    const openRisk = Math.max(0, (pos.entry - pos.stop) * pos.shares);
    const lockedProfit = pos.stop >= pos.entry;
    const distToStopPct = pos.current > 0 ? ((pos.current - pos.stop) / pos.current) * 100 : 0;
    return {
      market: mkt,
      curr,
      cost,
      marketValue,
      pnl,
      pnlPct,
      currentR,
      openRisk,
      lockedProfit,
      distToStopPct
    };
  }

  function calcJournalStats() {
    const trades = state.journal;
    const acctCurr = state.settings.currency;
    if (!trades.length) {
      return {
        count: 0,
        winRate: null,
        totalPnlBase: 0,
        totalR: 0,
        avgRR: null,
        expectancy: null
      };
    }
    let wins = 0;
    let winRSum = 0;
    let lossCount = 0;
    let lossRSum = 0;
    let totalPnlBase = 0;
    let totalR = 0;

    trades.forEach((t) => {
      const tCurr = marketCurrency(t.market);
      const nativePnl = Number(t.pnl) || 0;
      totalPnlBase += convertCurrency(nativePnl, tCurr, acctCurr);
      const r = Number(t.rMultiple) || 0;
      totalR += r;
      if (nativePnl > 0) {
        wins += 1;
        winRSum += r;
      } else {
        lossCount += 1;
        lossRSum += Math.abs(r);
      }
    });

    const winRate = (wins / trades.length) * 100;
    const avgWinR = wins > 0 ? winRSum / wins : 0;
    const avgLossR = lossCount > 0 ? lossRSum / lossCount : 0;
    const avgRR = avgLossR > 0 ? avgWinR / avgLossR : avgWinR > 0 ? avgWinR : 0;
    const expectancy = totalR / trades.length;

    return {
      count: trades.length,
      winRate,
      totalPnlBase,
      totalR,
      avgRR,
      expectancy
    };
  }

  /* ========================================================================
     UI Helpers: Toast & Bottom Sheet
     ======================================================================== */

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2400);
  }

  const sheetBackdrop = document.getElementById('sheet-backdrop');
  const sheetTitleEl = document.getElementById('sheet-title');
  const sheetBodyEl = document.getElementById('sheet-body');

  function openSheet(title, htmlContent) {
    sheetTitleEl.textContent = title;
    sheetBodyEl.innerHTML = htmlContent;
    sheetBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    sheetBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  document.getElementById('sheet-close').addEventListener('click', closeSheet);
  sheetBackdrop.addEventListener('click', (e) => {
    if (e.target === sheetBackdrop) closeSheet();
  });

  /* ========================================================================
     Tab, Sub-tab & Market Filter Navigation
     ======================================================================== */

  function switchTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabName}`);
    });
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (tabName === 'calculator') {
      syncCalculatorMarketUI();
      updateCalculator();
    }
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  function switchSubTab(sub) {
    activeSubTab = sub;
    const isPos = sub === 'positions';
    document.getElementById('seg-positions').classList.toggle('active', isPos);
    document.getElementById('seg-positions').setAttribute('aria-selected', String(isPos));
    document.getElementById('seg-watchlist').classList.toggle('active', !isPos);
    document.getElementById('seg-watchlist').setAttribute('aria-selected', String(!isPos));
    document.getElementById('subpanel-positions').style.display = isPos ? 'block' : 'none';
    document.getElementById('subpanel-watchlist').style.display = isPos ? 'none' : 'block';
  }

  document.getElementById('seg-positions').addEventListener('click', () => switchSubTab('positions'));
  document.getElementById('seg-watchlist').addEventListener('click', () => switchSubTab('watchlist'));
  document.getElementById('btn-goto-positions').addEventListener('click', () => {
    switchSubTab('positions');
    switchTab('positions');
  });

  document.querySelectorAll('#market-filter-row .filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      marketFilter = chip.dataset.filter;
      document.querySelectorAll('#market-filter-row .filter-chip').forEach((c) =>
        c.classList.toggle('active', c === chip)
      );
      renderPositions();
      renderWatchlist();
    });
  });

  /* ========================================================================
     Render All Views
     ======================================================================== */

  function applySettingsToDom() {
    document.documentElement.setAttribute('data-color-mode', state.settings.colorMode);
    const regimeObj = REGIMES[state.settings.regime] || REGIMES.bull;
    document.getElementById('header-market-tag').textContent = `美股 · 港股 (${state.settings.currency})`;
    document.getElementById('header-regime-tag').textContent = regimeObj.label;

    document.getElementById('btn-toggle-color').textContent =
      state.settings.colorMode === 'us' ? '綠漲紅跌' : '紅漲綠跌';
    document.getElementById('btn-toggle-currency').textContent =
      state.settings.currency === 'HKD' ? '港幣 HK$' : '美元 US$';

    const fxStr = (Number(state.settings.fxRate) || 7.78).toFixed(2);
    const feeText = state.settings.includeHkCosts
      ? `USD/HKD ${fxStr} · 港股印花稅 0.1% 雙邊估算`
      : `USD/HKD ${fxStr} · 已關閉港股稅費估算`;
    document.getElementById('fee-desc-text').textContent = feeText;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    const banner = document.getElementById('install-banner');
    banner.classList.toggle('hidden', isStandalone || state.settings.bannerDismissed);
  }

  function renderOverview() {
    const acctCurr = state.settings.currency;
    const capital = Number(state.settings.capital) || 0;
    const regime = REGIMES[state.settings.regime] || REGIMES.bull;
    const jStats = calcJournalStats();

    let totalMarketValBase = 0;
    let totalUnrealizedBase = 0;
    let totalOpenRiskBase = 0;

    state.positions.forEach((pos) => {
      const m = calcPositionMetrics(pos);
      totalMarketValBase += convertCurrency(m.marketValue, m.curr, acctCurr);
      totalUnrealizedBase += convertCurrency(m.pnl, m.curr, acctCurr);
      totalOpenRiskBase += convertCurrency(m.openRisk, m.curr, acctCurr);
    });

    const totalEquity = capital + totalUnrealizedBase;
    const unrealizedPct = capital > 0 ? (totalUnrealizedBase / capital) * 100 : 0;
    const exposurePct = totalEquity > 0 ? (totalMarketValBase / totalEquity) * 100 : 0;
    const openRiskPct = totalEquity > 0 ? (totalOpenRiskBase / totalEquity) * 100 : 0;

    document.getElementById('hero-total-equity').textContent = formatMoney(totalEquity, false, acctCurr);

    const badge = document.getElementById('hero-unrealized-badge');
    badge.textContent = formatPct(unrealizedPct, true);
    badge.className = `badge mono ${totalUnrealizedBase > 0 ? 'badge-up' : totalUnrealizedBase < 0 ? 'badge-down' : 'badge-neutral'}`;

    const uEl = document.getElementById('hero-unrealized-amt');
    uEl.textContent = formatMoney(totalUnrealizedBase, true, acctCurr);
    uEl.className = `mono ${totalUnrealizedBase > 0 ? 'up' : totalUnrealizedBase < 0 ? 'down' : ''}`;

    const rEl = document.getElementById('hero-realized-amt');
    rEl.textContent = formatMoney(jStats.totalPnlBase, true, acctCurr);
    rEl.className = `mono ${jStats.totalPnlBase > 0 ? 'up' : jStats.totalPnlBase < 0 ? 'down' : ''}`;

    // Meters
    document.getElementById('meter-exposure-pct').textContent = `${exposurePct.toFixed(1)}%`;
    const expFill = document.getElementById('meter-exposure-fill');
    expFill.style.width = `${Math.min(100, exposurePct)}%`;
    expFill.classList.toggle('danger', exposurePct > regime.capPct);
    document.getElementById('meter-exposure-sub').textContent =
      exposurePct > regime.capPct
        ? `超出建議上限 ${regime.capPct}%`
        : `${formatMoney(totalMarketValBase, false, acctCurr)} / 上限 ${regime.capPct}%`;

    document.getElementById('meter-risk-pct').textContent = `${openRiskPct.toFixed(2)}%`;
    const riskFill = document.getElementById('meter-risk-fill');
    riskFill.style.width = `${Math.min(100, (openRiskPct / 6) * 100)}%`;
    riskFill.classList.toggle('danger', openRiskPct > 4);
    document.getElementById('meter-risk-sub').textContent = `最大虧損 ${formatMoney(totalOpenRiskBase, false, acctCurr)}`;

    // KPI Strip
    const usCount = state.positions.filter((p) => p.market !== 'HK').length;
    const hkCount = state.positions.filter((p) => p.market === 'HK').length;
    document.getElementById('kpi-pos-count').textContent =
      state.positions.length > 0 ? `${usCount}美 ${hkCount}港` : '0 檔';
    document.getElementById('kpi-win-rate').textContent =
      jStats.winRate !== null ? `${jStats.winRate.toFixed(0)}%` : '--';
    const kpiR = document.getElementById('kpi-total-r');
    kpiR.textContent = formatR(jStats.totalR);
    kpiR.className = `kpi-value mono ${jStats.totalR > 0 ? 'up' : jStats.totalR < 0 ? 'down' : ''}`;

    // Regime Buttons
    document.querySelectorAll('.regime-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.regime === state.settings.regime);
    });
    document.getElementById('regime-note').textContent = regime.note;

    // Priority Action Alerts
    const alerts = [];
    if (exposurePct > regime.capPct) {
      alerts.push({
        badge: '倉位超標',
        badgeClass: 'badge-warn',
        title: `目前持股水位 ${exposurePct.toFixed(1)}% 高於「${regime.label}」上限 ${regime.capPct}%`,
        desc: '建議檢視弱勢部位，逢彈減碼或收緊移動停利。',
        action: () => switchTab('positions')
      });
    }
    if (openRiskPct > 4) {
      alerts.push({
        badge: '風險過高',
        badgeClass: 'badge-warn',
        title: `總停損風險達 ${openRiskPct.toFixed(1)}%（建議低於 4%）`,
        desc: '暫停開新倉，先等待現有部位拉開獲利並上移停損至成本。',
        action: () => switchTab('positions')
      });
    }
    state.positions.forEach((pos) => {
      const m = calcPositionMetrics(pos);
      if (pos.current <= pos.stop) {
        alerts.push({
          badge: '觸及停損',
          badgeClass: 'badge-warn',
          title: `${pos.symbol} ${pos.name} 現價 ${formatPrice(pos.current)} 已低於停損 ${formatPrice(pos.stop)}`,
          desc: '請依紀律執行停損出場，避免波段套牢。',
          action: () => openClosePositionSheet(pos.id)
        });
      } else if (m.currentR >= 1 && !m.lockedProfit) {
        alerts.push({
          badge: '可移保本',
          badgeClass: 'badge-accent',
          title: `${pos.symbol} ${pos.name} 已達 ${formatR(m.currentR)}，可上移停損至成本`,
          desc: `進場價 ${formatPrice(pos.entry)}，移動停利後此筆交易將轉為零風險。`,
          action: () => openTrailingStopSheet(pos.id)
        });
      } else if (pos.target && pos.current >= pos.target) {
        alerts.push({
          badge: '抵達目標',
          badgeClass: 'badge-up',
          title: `${pos.symbol} ${pos.name} 已突破目標價 ${formatPrice(pos.target)}`,
          desc: '建議分批獲利了結，剩餘部位改沿均線追蹤。',
          action: () => openClosePositionSheet(pos.id)
        });
      }
    });

    if (state.watchlist.length > 0 && alerts.length < 3) {
      const w = state.watchlist[0];
      const rr = w.trigger > w.stop && w.target > w.trigger
        ? ((w.target - w.trigger) / (w.trigger - w.stop)).toFixed(1)
        : '--';
      alerts.push({
        badge: '觀察雷達',
        badgeClass: 'badge-neutral',
        title: `${w.symbol} ${w.name} 觸發價 ${formatPrice(w.trigger)}（預估 1:${rr}）`,
        desc: w.note || '點擊前往觀察雷達或帶入風控試算。',
        action: () => {
          switchSubTab('watchlist');
          switchTab('positions');
        }
      });
    }

    const alertsEl = document.getElementById('overview-alerts');
    if (!alerts.length) {
      alertsEl.innerHTML = `
        <div class="alert-row">
          <div>
            <div class="alert-title">美股與港股倉位皆在紀律範圍內</div>
            <div class="alert-desc">保持耐心等待高賺賠比波段訊號，切勿因無聊而交易。</div>
          </div>
          <span class="badge badge-accent">正常</span>
        </div>
      `;
    } else {
      alertsEl.innerHTML = alerts
        .map(
          (a, idx) => `
          <button class="alert-row" data-alert-idx="${idx}" type="button" style="text-align: left; width: 100%;">
            <div>
              <div class="alert-title">${escapeHtml(a.title)}</div>
              <div class="alert-desc">${escapeHtml(a.desc)}</div>
            </div>
            <span class="badge ${a.badgeClass}">${escapeHtml(a.badge)}</span>
          </button>
        `
        )
        .join('');
      alertsEl.querySelectorAll('[data-alert-idx]').forEach((el) => {
        el.addEventListener('click', () => {
          const idx = Number(el.dataset.alertIdx);
          if (alerts[idx] && alerts[idx].action) alerts[idx].action();
        });
      });
    }
  }

  function renderPositions() {
    document.getElementById('seg-positions-count').textContent = String(state.positions.length);
    const listEl = document.getElementById('positions-list');
    const filtered = state.positions.filter((p) => {
      if (marketFilter === 'ALL') return true;
      return (p.market || 'US') === marketFilter;
    });

    if (!filtered.length) {
      const scopeLabel = marketFilter === 'US' ? '美股' : marketFilter === 'HK' ? '港股' : '';
      listEl.innerHTML = `
        <div class="empty-state">
          <strong>目前無${scopeLabel}現役持倉</strong>
          <p>空手也是一種部位。可先到「風控」計算部位，或點下方直接建立美股／港股波段持倉。</p>
          <button id="btn-empty-add-pos" class="pill-btn" type="button">＋ 建立新持倉</button>
        </div>
      `;
      document.getElementById('btn-empty-add-pos').addEventListener('click', () =>
        openPositionSheet({ market: marketFilter === 'HK' ? 'HK' : 'US' })
      );
      return;
    }

    listEl.innerHTML = filtered
      .map((pos) => {
        const m = calcPositionMetrics(pos);
        const dirClass = m.pnl > 0 ? 'up' : m.pnl < 0 ? 'down' : '';
        const badgeClass = m.pnl > 0 ? 'badge-up' : m.pnl < 0 ? 'badge-down' : 'badge-neutral';

        const lowBound = Math.min(pos.stop, pos.entry, pos.current);
        const highBound = Math.max(pos.target || pos.entry * 1.15, pos.entry, pos.current);
        const span = Math.max(0.01, highBound - lowBound);
        const entryPct = ((pos.entry - lowBound) / span) * 100;
        const currPct = Math.max(2, Math.min(98, ((pos.current - lowBound) / span) * 100));
        const fillLeft = Math.min(entryPct, currPct);
        const fillWidth = Math.abs(currPct - entryPct);
        const fillColor = m.pnl >= 0 ? 'var(--color-up)' : 'var(--color-down)';

        return `
          <article class="pos-card">
            <div class="pos-top">
              <div class="pos-identity">
                <div class="pos-symbol-row">
                  ${marketBadgeHtml(m.market)}
                  <span class="pos-symbol mono">${escapeHtml(pos.symbol)}</span>
                  <span class="pos-name">${escapeHtml(pos.name)}</span>
                  ${m.lockedProfit ? '<span class="badge badge-accent">已鎖利</span>' : ''}
                </div>
                <div class="pos-meta mono">${escapeHtml(formatSharesLabel(pos.shares, m.market, pos.lotSize))} · 均價 ${formatPrice(pos.entry)}</div>
              </div>
              <div class="pos-pnl-block">
                <div class="pos-pnl-amt mono ${dirClass}">${formatMoney(m.pnl, true, m.curr)}</div>
                <div class="pos-pnl-sub">
                  <span class="badge ${badgeClass} mono">${formatPct(m.pnlPct, true)}</span>
                  <span class="mono ${dirClass}" style="font-weight: 700;">${formatR(m.currentR)}</span>
                </div>
              </div>
            </div>

            <div class="price-track-wrap">
              <div class="price-track-labels mono">
                <span>停損 ${formatPrice(pos.stop)}</span>
                <span style="color: var(--text-primary); font-weight: 600;">現價 ${formatPrice(pos.current)}</span>
                <span>目標 ${pos.target ? formatPrice(pos.target) : '--'}</span>
              </div>
              <div class="price-track-bar">
                <div class="price-track-fill" style="left: ${fillLeft}%; width: ${fillWidth}%; background: ${fillColor};"></div>
                <div class="price-track-entry" style="left: ${entryPct}%;" title="成本價"></div>
                <div class="price-track-dot" style="left: ${currPct}%;" title="目前現價"></div>
              </div>
            </div>

            <div class="pos-stats-row">
              <div>
                <div class="pos-stat-label">目前市值</div>
                <div class="pos-stat-val mono">${formatMoney(m.marketValue, false, m.curr)}</div>
              </div>
              <div>
                <div class="pos-stat-label">剩餘風險</div>
                <div class="pos-stat-val mono">${m.openRisk > 0 ? formatMoney(m.openRisk, false, m.curr) : '無風險'}</div>
              </div>
              <div>
                <div class="pos-stat-label">距離停損</div>
                <div class="pos-stat-val mono">${m.distToStopPct.toFixed(1)}%</div>
              </div>
            </div>

            ${pos.note ? `<div class="pos-note">${escapeHtml(pos.note)}</div>` : ''}

            <div class="pos-actions">
              <button class="btn-card" data-act="price" data-id="${escapeHtml(pos.id)}" type="button">更新現價</button>
              <button class="btn-card accent" data-act="stop" data-id="${escapeHtml(pos.id)}" type="button">移動停利</button>
              <button class="btn-card" data-act="close" data-id="${escapeHtml(pos.id)}" type="button">平倉覆盤</button>
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const act = btn.dataset.act;
        if (act === 'price') openUpdatePriceSheet(id);
        if (act === 'stop') openTrailingStopSheet(id);
        if (act === 'close') openClosePositionSheet(id);
      });
    });
  }

  function renderWatchlist() {
    document.getElementById('seg-watchlist-count').textContent = String(state.watchlist.length);
    const listEl = document.getElementById('watchlist-list');
    const filtered = state.watchlist.filter((w) => {
      if (marketFilter === 'ALL') return true;
      return (w.market || 'US') === marketFilter;
    });

    if (!filtered.length) {
      const scopeLabel = marketFilter === 'US' ? '美股' : marketFilter === 'HK' ? '港股' : '';
      listEl.innerHTML = `
        <div class="empty-state">
          <strong>${scopeLabel}觀察雷達目前是空的</strong>
          <p>把盤後選出的美股／港股口袋名單記在這裡，設好觸發價與停損價，開盤直接執行。</p>
          <button id="btn-empty-add-watch" class="pill-btn" type="button">＋ 新增觀察股</button>
        </div>
      `;
      document.getElementById('btn-empty-add-watch').addEventListener('click', () =>
        openWatchSheet({ market: marketFilter === 'HK' ? 'HK' : 'US' })
      );
      return;
    }

    listEl.innerHTML = filtered
      .map((w) => {
        const mkt = w.market === 'HK' ? 'HK' : 'US';
        const risk = w.trigger - w.stop;
        const reward = w.target ? w.target - w.trigger : 0;
        const rr = risk > 0 && reward > 0 ? (reward / risk).toFixed(2) : '--';
        const stopPct = w.trigger > 0 ? ((w.trigger - w.stop) / w.trigger) * 100 : 0;
        const lotMeta = mkt === 'HK' ? ` · 每手 ${w.lotSize || 100} 股` : '';

        return `
          <article class="pos-card">
            <div class="pos-top">
              <div class="pos-identity">
                <div class="pos-symbol-row">
                  ${marketBadgeHtml(mkt)}
                  <span class="pos-symbol mono">${escapeHtml(w.symbol)}</span>
                  <span class="pos-name">${escapeHtml(w.name)}</span>
                </div>
                <div class="pos-meta mono">停損幅 -${stopPct.toFixed(1)}%${lotMeta}</div>
              </div>
              <span class="badge badge-accent mono">R:R 1 : ${rr}</span>
            </div>

            <div class="pos-stats-row">
              <div>
                <div class="pos-stat-label">突破觸發價</div>
                <div class="pos-stat-val mono" style="color: var(--accent-strong);">${formatPrice(w.trigger)}</div>
              </div>
              <div>
                <div class="pos-stat-label">預計停損</div>
                <div class="pos-stat-val mono">${formatPrice(w.stop)}</div>
              </div>
              <div>
                <div class="pos-stat-label">波段目標</div>
                <div class="pos-stat-val mono">${w.target ? formatPrice(w.target) : '--'}</div>
              </div>
            </div>

            ${w.note ? `<div class="pos-note">${escapeHtml(w.note)}</div>` : ''}

            <div class="pos-actions">
              <button class="btn-card accent" data-wact="calc" data-id="${escapeHtml(w.id)}" type="button">帶入風控</button>
              <button class="btn-card" data-wact="enter" data-id="${escapeHtml(w.id)}" type="button">觸發建倉</button>
              <button class="btn-card danger" data-wact="del" data-id="${escapeHtml(w.id)}" type="button">移除</button>
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-wact]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = state.watchlist.find((item) => item.id === btn.dataset.id);
        if (!w) return;
        const mkt = w.market === 'HK' ? 'HK' : 'US';
        const act = btn.dataset.wact;
        if (act === 'calc') {
          document.getElementById('calc-market').value = mkt;
          syncCalculatorMarketUI();
          if (mkt === 'HK') {
            document.getElementById('calc-lot-size').value = String(w.lotSize || 100);
          }
          document.getElementById('calc-symbol').value = w.symbol;
          document.getElementById('calc-name').value = w.name;
          document.getElementById('calc-entry').value = w.trigger;
          document.getElementById('calc-stop').value = w.stop;
          document.getElementById('calc-target').value = w.target || '';
          switchTab('calculator');
          showToast(`已帶入 ${w.symbol} ${w.name} 至風控計算機`);
        } else if (act === 'enter') {
          openPositionSheet({
            market: mkt,
            symbol: w.symbol,
            name: w.name,
            lotSize: w.lotSize || (mkt === 'HK' ? 100 : 1),
            entry: w.trigger,
            current: w.trigger,
            stop: w.stop,
            target: w.target,
            note: w.note,
            fromWatchId: w.id
          });
        } else if (act === 'del') {
          state.watchlist = state.watchlist.filter((item) => item.id !== w.id);
          saveState();
          renderAll();
          showToast(`已移除觀察股 ${w.symbol}`);
        }
      });
    });
  }

  function renderChecklist() {
    const el = document.getElementById('discipline-checklist');
    const done = checklistState.filter(Boolean).length;
    document.getElementById('checklist-progress').textContent = `${done} / ${DISCIPLINE_ITEMS.length}`;

    el.innerHTML = DISCIPLINE_ITEMS.map(
      (text, i) => `
      <button class="check-item ${checklistState[i] ? 'checked' : ''}" data-chk="${i}" type="button">
        <span class="check-box">
          ${
            checklistState[i]
              ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
              : ''
          }
        </span>
        <span class="check-text">${escapeHtml(text)}</span>
      </button>
    `
    ).join('');

    el.querySelectorAll('[data-chk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.chk);
        checklistState[idx] = !checklistState[idx];
        renderChecklist();
        updateCalcCommitButton();
      });
    });
  }

  function syncCalculatorMarketUI() {
    const mkt = document.getElementById('calc-market').value;
    const isHk = mkt === 'HK';
    document.getElementById('calc-market-row').style.gridTemplateColumns = isHk ? '1fr 1fr' : '1fr';
    document.getElementById('calc-lot-wrap').style.display = isHk ? 'flex' : 'none';
  }

  function getCalcSymbol() {
    return document.getElementById('calc-symbol').value.trim().toUpperCase();
  }

  function updateCalcCommitButton() {
    const allChecked = checklistState.every(Boolean);
    const btn = document.getElementById('btn-calc-to-pos');
    btn.disabled = !(allChecked && lastCalcResult && lastCalcResult.shares > 0);
  }

  function updateCalculator() {
    const mkt = document.getElementById('calc-market').value === 'HK' ? 'HK' : 'US';
    const tradeCurr = marketCurrency(mkt);
    const acctCurr = state.settings.currency;
    const capitalBase = Number(state.settings.capital) || 0;
    const capitalInTradeCurr = convertCurrency(capitalBase, acctCurr, tradeCurr);
    const riskBudgetTrade = capitalInTradeCurr * (calcRiskPct / 100);

    document.getElementById('calc-risk-amt-label').textContent = formatMoney(riskBudgetTrade, false, tradeCurr);

    const entry = parseFloat(document.getElementById('calc-entry').value);
    const stop = parseFloat(document.getElementById('calc-stop').value);
    const rawTarget = parseFloat(document.getElementById('calc-target').value);
    const lotSize = mkt === 'HK' ? Math.max(1, parseInt(document.getElementById('calc-lot-size').value, 10) || 100) : 1;

    const mainEl = document.getElementById('res-shares-main');
    const subEl = document.getElementById('res-shares-sub');
    const rrBadge = document.getElementById('res-rr-badge');

    if (!Number.isFinite(entry) || !Number.isFinite(stop) || entry <= 0 || stop <= 0 || entry <= stop) {
      lastCalcResult = null;
      mainEl.textContent = '--';
      subEl.textContent = entry > 0 && stop >= entry ? '停損價必須低於進場價' : '輸入進場價與停損價自動試算';
      rrBadge.textContent = 'R:R --';
      rrBadge.className = 'badge badge-neutral mono';
      document.getElementById('res-cost').textContent = '--';
      document.getElementById('res-stop-pct').textContent = '--';
      document.getElementById('res-reward').textContent = '--';
      document.getElementById('res-cap-check').textContent = '--';
      document.getElementById('res-r1').textContent = '--';
      document.getElementById('res-r2').textContent = '--';
      document.getElementById('res-r3').textContent = '--';
      updateCalcCommitButton();
      return;
    }

    const riskPerShare = entry - stop;
    const target = Number.isFinite(rawTarget) && rawTarget > entry ? rawTarget : entry + riskPerShare * 2;
    const rawShares = Math.floor(riskBudgetTrade / riskPerShare);

    let shares = rawShares;
    let mainText = '';
    let subText = '';

    if (mkt === 'HK') {
      const hands = Math.floor(rawShares / lotSize);
      if (hands >= 1) {
        shares = hands * lotSize;
        mainText = `${hands} 手`;
        subText = `共 ${shares.toLocaleString('en-US')} 股（每手 ${lotSize} 股）`;
      } else {
        shares = 0;
        const oneLotRisk = lotSize * riskPerShare;
        mainText = '不足 1 手';
        subText = `1 手停損需 ${formatMoney(oneLotRisk, false, 'HKD')}，超過預算`;
      }
    } else {
      shares = Math.max(0, rawShares);
      mainText = `${shares.toLocaleString('en-US')} 股`;
      subText = '美股單股精算 (USD)';
    }

    const totalCost = shares * entry;
    const costPct = capitalInTradeCurr > 0 ? (totalCost / capitalInTradeCurr) * 100 : 0;
    const stopPct = (riskPerShare / entry) * 100;
    const actualRisk = shares * riskPerShare;
    const rr = (target - entry) / riskPerShare;
    const grossReward = shares * (target - entry);
    const estFees = estimateRoundTripCost(totalCost, shares * target, mkt);
    const netReward = shares > 0 ? grossReward - estFees : 0;

    mainEl.textContent = mainText;
    subEl.textContent = subText;

    rrBadge.textContent = `R:R 1 : ${rr.toFixed(2)}`;
    rrBadge.className = `badge mono ${rr >= 2 ? 'badge-up' : rr >= 1.5 ? 'badge-accent' : 'badge-warn'}`;

    document.getElementById('res-cost').textContent =
      shares > 0 ? `${formatMoney(totalCost, false, tradeCurr)} (${costPct.toFixed(1)}%)` : '--';
    document.getElementById('res-stop-pct').textContent =
      `-${stopPct.toFixed(1)}% / ${formatMoney(actualRisk, false, tradeCurr)}`;

    const rewardEl = document.getElementById('res-reward');
    rewardEl.textContent = shares > 0 ? formatMoney(netReward, true, tradeCurr) : '--';
    rewardEl.className = `calc-metric-val mono ${netReward > 0 ? 'up' : ''}`;

    const capEl = document.getElementById('res-cap-check');
    if (shares <= 0) {
      capEl.textContent = '需收窄停損或加預算';
      capEl.className = 'calc-metric-val mono';
      capEl.style.color = '#FBBF24';
    } else if (costPct > 30) {
      capEl.textContent = '單檔過重 (>30%)';
      capEl.className = 'calc-metric-val mono';
      capEl.style.color = '#FBBF24';
    } else if (costPct > 20) {
      capEl.textContent = '略高 (20~30%)';
      capEl.className = 'calc-metric-val mono';
      capEl.style.color = 'var(--accent-strong)';
    } else {
      capEl.textContent = '分散健康';
      capEl.className = 'calc-metric-val mono up';
      capEl.style.color = '';
    }

    document.getElementById('res-r1').textContent = formatPrice(entry + riskPerShare);
    document.getElementById('res-r2').textContent = formatPrice(entry + riskPerShare * 2);
    document.getElementById('res-r3').textContent = formatPrice(entry + riskPerShare * 3);

    lastCalcResult = { market: mkt, lotSize, entry, stop, target, shares };
    updateCalcCommitButton();
  }

  function renderEquityCurve() {
    const wrap = document.getElementById('equity-curve-wrap');
    const trades = [...state.journal].reverse();

    if (!trades.length) {
      wrap.innerHTML = `<div style="height: 100%; display: grid; place-items: center; color: var(--text-muted); font-size: 0.8rem;">尚無已平倉紀錄，完成第一筆波段交易後自動繪製</div>`;
      return;
    }

    const points = [0];
    let acc = 0;
    trades.forEach((t) => {
      acc += Number(t.rMultiple) || 0;
      points.push(acc);
    });

    const w = 360;
    const h = 112;
    const padX = 16;
    const padY = 16;
    const minV = Math.min(0, ...points);
    const maxV = Math.max(1, ...points);
    const range = Math.max(0.5, maxV - minV);

    const coords = points.map((v, i) => {
      const x = padX + (i / Math.max(1, points.length - 1)) * (w - padX * 2);
      const y = h - padY - ((v - minV) / range) * (h - padY * 2);
      return { x, y, v };
    });

    const zeroY = h - padY - ((0 - minV) / range) * (h - padY * 2);
    const linePts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPts = `${coords[0].x.toFixed(1)},${zeroY.toFixed(1)} ${linePts} ${coords[coords.length - 1].x.toFixed(1)},${zeroY.toFixed(1)}`;
    const strokeCol = acc >= 0 ? 'var(--color-up)' : 'var(--color-down)';

    wrap.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="累計 R 倍數淨值曲線">
        <defs>
          <linearGradient id="curveGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${strokeCol}" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="${strokeCol}" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${zeroY.toFixed(1)}" x2="${w - padX}" y2="${zeroY.toFixed(1)}" stroke="rgba(255,255,255,0.14)" stroke-dasharray="4 4" stroke-width="1"/>
        <polygon points="${areaPts}" fill="url(#curveGrad)"/>
        <polyline points="${linePts}" fill="none" stroke="${strokeCol}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        ${coords
          .slice(1)
          .map(
            (c) =>
              `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.4" fill="${strokeCol}" stroke="#1A212C" stroke-width="1.5"/>`
          )
          .join('')}
        <text x="${w - padX}" y="${Math.max(12, coords[coords.length - 1].y - 7).toFixed(1)}" text-anchor="end" fill="#F2F5F9" font-size="10.5" font-family="JetBrains Mono, monospace" font-weight="700">${formatR(acc)}</text>
      </svg>
    `;
  }

  function renderJournal() {
    const stats = calcJournalStats();
    document.getElementById('stat-trade-count').textContent = `${stats.count} 筆`;
    document.getElementById('stat-win-rate').textContent =
      stats.winRate !== null ? `${stats.winRate.toFixed(1)}%` : '--';
    document.getElementById('stat-avg-rr').textContent =
      stats.avgRR !== null ? `${stats.avgRR.toFixed(2)}` : '--';

    const expEl = document.getElementById('journal-expectancy');
    expEl.textContent = stats.expectancy !== null ? `期望值 ${formatR(stats.expectancy)}` : '期望值 --';

    renderEquityCurve();

    const listEl = document.getElementById('journal-list');
    if (!state.journal.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <strong>尚無已平倉紀錄</strong>
          <p>持倉按下「平倉覆盤」後會自動歸檔到這裡，幫你持續優化美股／港股波段期望值。</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = state.journal
      .map((t) => {
        const mkt = t.market === 'HK' ? 'HK' : 'US';
        const curr = marketCurrency(mkt);
        const pnl = Number(t.pnl) || 0;
        const dirClass = pnl > 0 ? 'up' : pnl < 0 ? 'down' : '';
        const badgeClass = pnl > 0 ? 'badge-up' : pnl < 0 ? 'badge-down' : 'badge-neutral';
        return `
          <article class="journal-row">
            <div class="journal-head">
              <div>
                <div class="pos-symbol-row">
                  ${marketBadgeHtml(mkt)}
                  <span class="pos-symbol mono">${escapeHtml(t.symbol)}</span>
                  <span class="pos-name">${escapeHtml(t.name)}</span>
                </div>
                <div class="pos-meta mono">${escapeHtml(t.entryDate || '')} → ${escapeHtml(t.exitDate || '')}</div>
                <div class="pos-meta mono">進 ${formatPrice(t.entry)} → 出 ${formatPrice(t.exit)}</div>
              </div>
              <div style="text-align: right;">
                <div class="pos-pnl-amt mono ${dirClass}">${formatMoney(pnl, true, curr)}</div>
                <span class="badge ${badgeClass} mono" style="margin-top: 3px;">${formatR(t.rMultiple)}</span>
              </div>
            </div>
            <div class="journal-tags">
              ${t.strategy ? `<span class="badge badge-neutral">${escapeHtml(t.strategy)}</span>` : ''}
              <span class="badge badge-neutral mono">${escapeHtml(formatSharesLabel(t.shares, mkt, t.lotSize))}</span>
              <button class="badge badge-neutral" data-jdel="${escapeHtml(t.id)}" type="button" style="margin-left: auto; color: var(--text-muted);">刪除</button>
            </div>
            ${t.note ? `<p class="journal-note">${escapeHtml(t.note)}</p>` : ''}
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-jdel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.journal = state.journal.filter((t) => t.id !== btn.dataset.jdel);
        saveState();
        renderAll();
        showToast('已刪除該筆覆盤紀錄');
      });
    });
  }

  function renderAll() {
    applySettingsToDom();
    renderOverview();
    renderPositions();
    renderWatchlist();
    renderChecklist();
    renderJournal();
    syncCalculatorMarketUI();
    updateCalculator();
  }

  /* ========================================================================
     Bottom Sheets: Create / Edit / Update / Close / Guide
     ======================================================================== */

  function openCapitalSheet() {
    const isHkd = state.settings.currency === 'HKD';
    const presets = isHkd
      ? [
          { val: 200000, label: '20 萬' },
          { val: 500000, label: '50 萬' },
          { val: 1000000, label: '100 萬' },
          { val: 2000000, label: '200 萬' }
        ]
      : [
          { val: 30000, label: '$30k' },
          { val: 50000, label: '$50k' },
          { val: 100000, label: '$100k' },
          { val: 250000, label: '$250k' }
        ];

    openSheet(
      '調整波段總資金',
      `
      <form id="form-capital">
        <div class="field">
          <label for="inp-capital">帳戶本金 (${currencyPrefix().trim()})</label>
          <input id="inp-capital" class="input mono" type="number" inputmode="decimal" step="any" value="${state.settings.capital}" required />
        </div>
        <div class="chip-row" style="margin-top: 8px;">
          ${presets.map((p) => `<button class="chip-btn mono" data-cap="${p.val}" type="button">${p.label}</button>`).join('')}
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 8px;">儲存總資金</button>
      </form>
      `
    );

    sheetBodyEl.querySelectorAll('[data-cap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('inp-capital').value = btn.dataset.cap;
      });
    });

    document.getElementById('form-capital').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = parseFloat(document.getElementById('inp-capital').value);
      if (!Number.isFinite(val) || val <= 0) return showToast('請輸入大於 0 的資金');
      state.settings.capital = val;
      saveState();
      closeSheet();
      renderAll();
      showToast('已更新波段總資金');
    });
  }

  function openPositionSheet(prefill = {}) {
    const today = new Date().toISOString().slice(0, 10);
    const mkt = prefill.market === 'HK' ? 'HK' : 'US';
    openSheet(
      '新增美股 / 港股持倉',
      `
      <form id="form-pos">
        <div class="form-grid">
          <div class="field">
            <label for="pos-mkt">市場</label>
            <select id="pos-mkt" class="input">
              <option value="US" ${mkt === 'US' ? 'selected' : ''}>美股 US (USD)</option>
              <option value="HK" ${mkt === 'HK' ? 'selected' : ''}>港股 HK (HKD)</option>
            </select>
          </div>
          <div class="field" id="pos-lot-field" style="display: ${mkt === 'HK' ? 'flex' : 'none'};">
            <label for="pos-lot">港股每手股數</label>
            <input id="pos-lot" class="input mono" type="number" inputmode="numeric" value="${prefill.lotSize || 100}" />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pos-sym">股票代號</label>
            <input id="pos-sym" class="input mono" type="text" placeholder="NVDA / 0700.HK" value="${escapeHtml(prefill.symbol || '')}" required />
          </div>
          <div class="field">
            <label for="pos-name">名稱</label>
            <input id="pos-name" class="input" type="text" placeholder="輝達 / 騰訊" value="${escapeHtml(prefill.name || '')}" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pos-shares">總持股股數</label>
            <input id="pos-shares" class="input mono" type="number" inputmode="numeric" value="${prefill.shares || (mkt === 'HK' ? 200 : 100)}" required />
          </div>
          <div class="field">
            <label for="pos-entry">進場均價</label>
            <input id="pos-entry" class="input mono" type="number" inputmode="decimal" step="any" value="${prefill.entry || ''}" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pos-stop">防守停損價</label>
            <input id="pos-stop" class="input mono" type="number" inputmode="decimal" step="any" value="${prefill.stop || ''}" required />
          </div>
          <div class="field">
            <label for="pos-target">波段目標價（選填）</label>
            <input id="pos-target" class="input mono" type="number" inputmode="decimal" step="any" value="${prefill.target || ''}" />
          </div>
        </div>
        <div class="field">
          <label for="pos-strategy">進場策略</label>
          <select id="pos-strategy" class="input">
            ${STRATEGY_TAGS.map((t) => `<option value="${t}">${t}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="pos-note">作戰劇本備註</label>
          <textarea id="pos-note" class="input" placeholder="進場理由、加減碼條件...">${escapeHtml(prefill.note || '')}</textarea>
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">確認建倉</button>
      </form>
      `
    );

    const mktEl = document.getElementById('pos-mkt');
    mktEl.addEventListener('change', () => {
      document.getElementById('pos-lot-field').style.display = mktEl.value === 'HK' ? 'flex' : 'none';
    });

    document.getElementById('form-pos').addEventListener('submit', (e) => {
      e.preventDefault();
      const market = document.getElementById('pos-mkt').value === 'HK' ? 'HK' : 'US';
      const lotSize = market === 'HK' ? Math.max(1, parseInt(document.getElementById('pos-lot').value, 10) || 100) : 1;
      const symbol = document.getElementById('pos-sym').value.trim().toUpperCase();
      const name = document.getElementById('pos-name').value.trim();
      const shares = parseInt(document.getElementById('pos-shares').value, 10);
      const entry = parseFloat(document.getElementById('pos-entry').value);
      const stop = parseFloat(document.getElementById('pos-stop').value);
      const rawTarget = parseFloat(document.getElementById('pos-target').value);
      const strategy = document.getElementById('pos-strategy').value;
      const note = document.getElementById('pos-note').value.trim();

      if (!symbol || !name || !shares || shares <= 0 || !entry || !stop) {
        return showToast('請完整填寫代號、股數、進場價與停損價');
      }
      if (stop >= entry) {
        return showToast('初始停損價必須低於進場價');
      }

      const target = Number.isFinite(rawTarget) && rawTarget > entry ? rawTarget : Number((entry + (entry - stop) * 2).toFixed(2));

      state.positions.unshift({
        id: `pos-${Date.now()}`,
        market,
        symbol,
        name,
        shares,
        lotSize,
        entry,
        current: prefill.current || entry,
        initialStop: stop,
        stop,
        target,
        entryDate: today,
        strategy,
        note
      });

      if (prefill.fromWatchId) {
        state.watchlist = state.watchlist.filter((w) => w.id !== prefill.fromWatchId);
      }

      saveState();
      closeSheet();
      switchSubTab('positions');
      switchTab('positions');
      renderAll();
      showToast(`已建立 ${symbol} ${name} 波段持倉`);
    });
  }

  function openWatchSheet(prefill = {}) {
    const mkt = prefill.market === 'HK' ? 'HK' : 'US';
    openSheet(
      '新增美股 / 港股觀察雷達',
      `
      <form id="form-watch">
        <div class="form-grid">
          <div class="field">
            <label for="w-mkt">市場</label>
            <select id="w-mkt" class="input">
              <option value="US" ${mkt === 'US' ? 'selected' : ''}>美股 US (USD)</option>
              <option value="HK" ${mkt === 'HK' ? 'selected' : ''}>港股 HK (HKD)</option>
            </select>
          </div>
          <div class="field" id="w-lot-field" style="display: ${mkt === 'HK' ? 'flex' : 'none'};">
            <label for="w-lot">港股每手股數</label>
            <input id="w-lot" class="input mono" type="number" inputmode="numeric" value="${prefill.lotSize || 100}" />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="w-sym">股票代號</label>
            <input id="w-sym" class="input mono" type="text" placeholder="PLTR / 1810.HK" value="${escapeHtml(prefill.symbol || '')}" required />
          </div>
          <div class="field">
            <label for="w-name">名稱</label>
            <input id="w-name" class="input" type="text" placeholder="Palantir / 小米" value="${escapeHtml(prefill.name || '')}" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="w-trigger">突破觸發價</label>
            <input id="w-trigger" class="input mono" type="number" inputmode="decimal" step="any" value="${prefill.trigger || ''}" required />
          </div>
          <div class="field">
            <label for="w-stop">預計停損價</label>
            <input id="w-stop" class="input mono" type="number" inputmode="decimal" step="any" value="${prefill.stop || ''}" required />
          </div>
        </div>
        <div class="field">
          <label for="w-target">波段目標價（選填）</label>
          <input id="w-target" class="input mono" type="number" inputmode="decimal" step="any" value="${prefill.target || ''}" />
        </div>
        <div class="field">
          <label for="w-note">觀察重點</label>
          <textarea id="w-note" class="input" placeholder="如：等帶量突破樞紐點再出手">${escapeHtml(prefill.note || '')}</textarea>
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">加入觀察雷達</button>
      </form>
      `
    );

    const wMktEl = document.getElementById('w-mkt');
    wMktEl.addEventListener('change', () => {
      document.getElementById('w-lot-field').style.display = wMktEl.value === 'HK' ? 'flex' : 'none';
    });

    document.getElementById('form-watch').addEventListener('submit', (e) => {
      e.preventDefault();
      const market = document.getElementById('w-mkt').value === 'HK' ? 'HK' : 'US';
      const lotSize = market === 'HK' ? Math.max(1, parseInt(document.getElementById('w-lot').value, 10) || 100) : 1;
      const symbol = document.getElementById('w-sym').value.trim().toUpperCase();
      const name = document.getElementById('w-name').value.trim();
      const trigger = parseFloat(document.getElementById('w-trigger').value);
      const stop = parseFloat(document.getElementById('w-stop').value);
      const rawTarget = parseFloat(document.getElementById('w-target').value);
      const note = document.getElementById('w-note').value.trim();

      if (!symbol || !name || !trigger || !stop || stop >= trigger) {
        return showToast('請確認觸發價高於停損價');
      }

      state.watchlist.unshift({
        id: `watch-${Date.now()}`,
        market,
        lotSize,
        symbol,
        name,
        trigger,
        stop,
        target: Number.isFinite(rawTarget) && rawTarget > trigger ? rawTarget : Number((trigger + (trigger - stop) * 2).toFixed(2)),
        note
      });
      saveState();
      closeSheet();
      switchSubTab('watchlist');
      switchTab('positions');
      renderAll();
      showToast(`已將 ${symbol} ${name} 加入觀察雷達`);
    });
  }

  function openUpdatePriceSheet(id) {
    const pos = state.positions.find((p) => p.id === id);
    if (!pos) return;
    openSheet(
      `更新現價 · ${pos.symbol} ${pos.name}`,
      `
      <form id="form-price">
        <div class="field">
          <label for="inp-curr-price">最新市價（進場成本 ${formatPrice(pos.entry)}）</label>
          <input id="inp-curr-price" class="input mono" type="number" inputmode="decimal" step="any" value="${pos.current}" required />
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">更新現價</button>
      </form>
      `
    );

    document.getElementById('form-price').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = parseFloat(document.getElementById('inp-curr-price').value);
      if (!Number.isFinite(val) || val <= 0) return showToast('請輸入有效價格');
      pos.current = val;
      saveState();
      closeSheet();
      renderAll();
      showToast(`已更新 ${pos.symbol} 現價為 ${formatPrice(val)}`);
    });
  }

  function openTrailingStopSheet(id) {
    const pos = state.positions.find((p) => p.id === id);
    if (!pos) return;
    const unitRisk = Math.max(0.01, pos.entry - (pos.initialStop ?? pos.stop));
    const breakeven = Number((pos.entry * 1.003).toFixed(2));
    const plus1R = Number((pos.entry + unitRisk).toFixed(2));
    const plus2R = Number((pos.entry + unitRisk * 2).toFixed(2));

    openSheet(
      `移動停利 · ${pos.symbol} ${pos.name}`,
      `
      <form id="form-trail">
        <div class="field">
          <label>快速帶入移動停損位</label>
          <div class="chip-row" style="grid-template-columns: repeat(3, 1fr);">
            <button class="chip-btn mono" data-sp="${breakeven}" type="button">保本 ${formatPrice(breakeven)}</button>
            <button class="chip-btn mono" data-sp="${plus1R}" type="button">+1R ${formatPrice(plus1R)}</button>
            <button class="chip-btn mono" data-sp="${plus2R}" type="button">+2R ${formatPrice(plus2R)}</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="inp-new-stop">最新停損 / 停利價</label>
            <input id="inp-new-stop" class="input mono" type="number" inputmode="decimal" step="any" value="${pos.stop}" required />
          </div>
          <div class="field">
            <label for="inp-new-target">最新波段目標價</label>
            <input id="inp-new-target" class="input mono" type="number" inputmode="decimal" step="any" value="${pos.target || ''}" />
          </div>
        </div>
        <div class="field">
          <label for="inp-new-note">更新劇本備註</label>
          <textarea id="inp-new-note" class="input">${escapeHtml(pos.note || '')}</textarea>
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">套用移動停利</button>
      </form>
      `
    );

    sheetBodyEl.querySelectorAll('[data-sp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('inp-new-stop').value = btn.dataset.sp;
      });
    });

    document.getElementById('form-trail').addEventListener('submit', (e) => {
      e.preventDefault();
      const newStop = parseFloat(document.getElementById('inp-new-stop').value);
      const newTarget = parseFloat(document.getElementById('inp-new-target').value);
      if (!Number.isFinite(newStop) || newStop <= 0) return showToast('請輸入有效停損價');
      pos.stop = newStop;
      if (Number.isFinite(newTarget) && newTarget > 0) pos.target = newTarget;
      pos.note = document.getElementById('inp-new-note').value.trim();
      saveState();
      closeSheet();
      renderAll();
      showToast(newStop >= pos.entry ? `${pos.symbol} 已上移至鎖利區` : `已更新 ${pos.symbol} 停損價`);
    });
  }

  function openClosePositionSheet(id) {
    const pos = state.positions.find((p) => p.id === id);
    if (!pos) return;
    openSheet(
      `平倉覆盤 · ${pos.symbol} ${pos.name}`,
      `
      <form id="form-close-pos">
        <div class="form-grid">
          <div class="field">
            <label for="cls-shares">平倉股數（現有 ${pos.shares}）</label>
            <input id="cls-shares" class="input mono" type="number" inputmode="numeric" value="${pos.shares}" max="${pos.shares}" min="1" required />
          </div>
          <div class="field">
            <label for="cls-exit">實際出場價</label>
            <input id="cls-exit" class="input mono" type="number" inputmode="decimal" step="any" value="${pos.current}" required />
          </div>
        </div>
        <div class="field">
          <label for="cls-strategy">策略標籤</label>
          <select id="cls-strategy" class="input">
            ${STRATEGY_TAGS.map((t) => `<option value="${t}" ${t === pos.strategy ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="cls-note">交易心得與檢討</label>
          <textarea id="cls-note" class="input" placeholder="這筆波段做得好與需要改進的地方...">${escapeHtml(pos.note || '')}</textarea>
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">確認平倉並寫入覆盤</button>
      </form>
      `
    );

    document.getElementById('form-close-pos').addEventListener('submit', (e) => {
      e.preventDefault();
      const closeShares = parseInt(document.getElementById('cls-shares').value, 10);
      const exitPrice = parseFloat(document.getElementById('cls-exit').value);
      const strategy = document.getElementById('cls-strategy').value;
      const note = document.getElementById('cls-note').value.trim();

      if (!closeShares || closeShares <= 0 || closeShares > pos.shares || !exitPrice || exitPrice <= 0) {
        return showToast('請確認平倉股數與出場價');
      }

      const mkt = pos.market === 'HK' ? 'HK' : 'US';
      const entryVal = pos.entry * closeShares;
      const exitVal = exitPrice * closeShares;
      const fees = estimateRoundTripCost(entryVal, exitVal, mkt);
      const pnl = exitVal - entryVal - fees;
      const unitRisk = Math.max(0.0001, pos.entry - (pos.initialStop ?? pos.stop));
      const rMultiple = (exitPrice - pos.entry) / unitRisk;

      state.journal.unshift({
        id: `j-${Date.now()}`,
        market: mkt,
        lotSize: pos.lotSize || (mkt === 'HK' ? 100 : 1),
        symbol: pos.symbol,
        name: pos.name,
        shares: closeShares,
        entry: pos.entry,
        exit: exitPrice,
        initialStop: pos.initialStop ?? pos.stop,
        pnl,
        rMultiple,
        strategy,
        entryDate: pos.entryDate || '',
        exitDate: new Date().toISOString().slice(0, 10),
        note
      });

      if (closeShares >= pos.shares) {
        state.positions = state.positions.filter((p) => p.id !== pos.id);
      } else {
        pos.shares -= closeShares;
      }

      saveState();
      closeSheet();
      renderAll();
      showToast(`已平倉 ${pos.symbol}（${formatR(rMultiple)}），寫入覆盤日誌`);
    });
  }

  function openManualJournalSheet() {
    const today = new Date().toISOString().slice(0, 10);
    openSheet(
      '手動補登波段交易',
      `
      <form id="form-manual-j">
        <div class="form-grid">
          <div class="field">
            <label for="mj-mkt">市場</label>
            <select id="mj-mkt" class="input">
              <option value="US">美股 US (USD)</option>
              <option value="HK">港股 HK (HKD)</option>
            </select>
          </div>
          <div class="field">
            <label for="mj-shares">股數</label>
            <input id="mj-shares" class="input mono" type="number" inputmode="numeric" value="100" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="mj-sym">代號</label>
            <input id="mj-sym" class="input mono" type="text" placeholder="NVDA / 0700.HK" required />
          </div>
          <div class="field">
            <label for="mj-name">名稱</label>
            <input id="mj-name" class="input" type="text" placeholder="輝達 / 騰訊" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="mj-entry">進場價</label>
            <input id="mj-entry" class="input mono" type="number" inputmode="decimal" step="any" required />
          </div>
          <div class="field">
            <label for="mj-exit">出場價</label>
            <input id="mj-exit" class="input mono" type="number" inputmode="decimal" step="any" required />
          </div>
        </div>
        <div class="field">
          <label for="mj-stop">原始停損價</label>
          <input id="mj-stop" class="input mono" type="number" inputmode="decimal" step="any" required />
        </div>
        <div class="field">
          <label for="mj-strategy">策略標籤</label>
          <select id="mj-strategy" class="input">
            ${STRATEGY_TAGS.map((t) => `<option value="${t}">${t}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="mj-note">檢討心得</label>
          <textarea id="mj-note" class="input" placeholder="記錄進出場邏輯與改進重點..."></textarea>
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">儲存至覆盤日誌</button>
      </form>
      `
    );

    document.getElementById('form-manual-j').addEventListener('submit', (e) => {
      e.preventDefault();
      const market = document.getElementById('mj-mkt').value === 'HK' ? 'HK' : 'US';
      const symbol = document.getElementById('mj-sym').value.trim().toUpperCase();
      const name = document.getElementById('mj-name').value.trim();
      const shares = parseInt(document.getElementById('mj-shares').value, 10);
      const entry = parseFloat(document.getElementById('mj-entry').value);
      const exit = parseFloat(document.getElementById('mj-exit').value);
      const stop = parseFloat(document.getElementById('mj-stop').value);
      const strategy = document.getElementById('mj-strategy').value;
      const note = document.getElementById('mj-note').value.trim();

      if (!symbol || !name || !shares || !entry || !exit || !stop || stop >= entry) {
        return showToast('請確認數值完整且原始停損低於進場價');
      }

      const entryVal = entry * shares;
      const exitVal = exit * shares;
      const pnl = exitVal - entryVal - estimateRoundTripCost(entryVal, exitVal, market);
      const rMultiple = (exit - entry) / (entry - stop);

      state.journal.unshift({
        id: `j-${Date.now()}`,
        market,
        lotSize: market === 'HK' ? 100 : 1,
        symbol,
        name,
        shares,
        entry,
        exit,
        initialStop: stop,
        pnl,
        rMultiple,
        strategy,
        entryDate: today,
        exitDate: today,
        note
      });
      saveState();
      closeSheet();
      renderAll();
      showToast('已補登交易至覆盤日誌');
    });
  }

  function openFeeSettingsSheet() {
    openSheet(
      '匯率與港股稅費設定',
      `
      <form id="form-fee">
        <div class="field">
          <label for="inp-fx-rate">USD / HKD 參考匯率（1 美元換多少港幣）</label>
          <input id="inp-fx-rate" class="input mono" type="number" inputmode="decimal" step="0.01" min="7.5" max="8.2" value="${state.settings.fxRate}" required />
        </div>
        <div class="field">
          <label for="inp-hk-cost">港股自動扣除印花稅 (0.1% 雙邊) 與交易徵費</label>
          <select id="inp-hk-cost" class="input">
            <option value="yes" ${state.settings.includeHkCosts ? 'selected' : ''}>開啟（推薦，貼近真實交割淨利）</option>
            <option value="no" ${!state.settings.includeHkCosts ? 'selected' : ''}>關閉（僅算價差）</option>
          </select>
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">儲存設定</button>
      </form>
      `
    );

    document.getElementById('form-fee').addEventListener('submit', (e) => {
      e.preventDefault();
      const fx = parseFloat(document.getElementById('inp-fx-rate').value);
      if (Number.isFinite(fx) && fx >= 7 && fx <= 9) {
        state.settings.fxRate = fx;
      }
      state.settings.includeHkCosts = document.getElementById('inp-hk-cost').value === 'yes';
      saveState();
      closeSheet();
      renderAll();
      showToast('已更新匯率與港股稅費設定');
    });
  }

  function openInstallGuideSheet() {
    openSheet(
      '加入 iPhone 主畫面（App 模式）',
      `
      <p class="muted" style="margin: 0 0 8px; font-size: 0.84rem;">
        把「波段作戰室」加到主畫面後，會以全螢幕 App 啟動、隱藏 Safari 網址列，並支援離線秒開。
      </p>
      <div class="guide-steps">
        <div class="guide-step">
          <div class="guide-num mono">1</div>
          <div class="guide-copy">使用 iPhone 內建 <strong>Safari 瀏覽器</strong>開啟此網址。</div>
        </div>
        <div class="guide-step">
          <div class="guide-num mono">2</div>
          <div class="guide-copy">點擊底部工具列正中央的 <strong>「分享」圖示</strong>（方框向上箭頭）。</div>
        </div>
        <div class="guide-step">
          <div class="guide-num mono">3</div>
          <div class="guide-copy">往下滑點擊 <strong>「加入主畫面」</strong>，再點右上角 <strong>「新增」</strong> 即完成！</div>
        </div>
      </div>
      <button id="btn-copy-url" class="btn-primary" type="button">複製本頁網址</button>
      `
    );

    document.getElementById('btn-copy-url').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('已複製網址，可貼到 Safari 開啟');
      } catch {
        showToast('請直接複製 Safari 網址列');
      }
    });
  }

  /* ========================================================================
     Event Bindings
     ======================================================================== */

  document.getElementById('btn-quick-add').addEventListener('click', () => openPositionSheet());
  document.getElementById('btn-edit-capital').addEventListener('click', openCapitalSheet);
  document.getElementById('btn-add-watch').addEventListener('click', () => openWatchSheet());
  document.getElementById('btn-add-journal').addEventListener('click', openManualJournalSheet);
  document.getElementById('btn-install-guide').addEventListener('click', openInstallGuideSheet);
  document.getElementById('btn-banner-guide').addEventListener('click', openInstallGuideSheet);
  document.getElementById('btn-banner-dismiss').addEventListener('click', () => {
    state.settings.bannerDismissed = true;
    saveState();
    applySettingsToDom();
  });

  // Regime selection
  document.querySelectorAll('.regime-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.regime = btn.dataset.regime;
      saveState();
      renderAll();
      showToast(`已切換市場位階：${REGIMES[btn.dataset.regime].label}`);
    });
  });

  // Calculator bindings
  document.getElementById('calc-market').addEventListener('change', () => {
    syncCalculatorMarketUI();
    updateCalculator();
  });

  document.querySelectorAll('#risk-pct-chips .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      calcRiskPct = parseFloat(btn.dataset.risk);
      document.querySelectorAll('#risk-pct-chips .chip-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      updateCalculator();
    });
  });

  ['calc-entry', 'calc-stop', 'calc-target', 'calc-lot-size'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateCalculator);
    document.getElementById(id).addEventListener('change', updateCalculator);
  });

  document.getElementById('btn-calc-to-watch').addEventListener('click', () => {
    const mkt = document.getElementById('calc-market').value === 'HK' ? 'HK' : 'US';
    const symbol = getCalcSymbol();
    const name = document.getElementById('calc-name').value.trim();
    const entry = parseFloat(document.getElementById('calc-entry').value);
    const stop = parseFloat(document.getElementById('calc-stop').value);
    const target = parseFloat(document.getElementById('calc-target').value);
    const lotSize = mkt === 'HK' ? parseInt(document.getElementById('calc-lot-size').value, 10) || 100 : 1;
    openWatchSheet({
      market: mkt,
      lotSize,
      symbol,
      name,
      trigger: Number.isFinite(entry) ? entry : '',
      stop: Number.isFinite(stop) ? stop : '',
      target: Number.isFinite(target) ? target : ''
    });
  });

  document.getElementById('btn-calc-to-pos').addEventListener('click', () => {
    if (!lastCalcResult || lastCalcResult.shares <= 0) return;
    const symbol = getCalcSymbol();
    const name = document.getElementById('calc-name').value.trim();
    openPositionSheet({
      market: lastCalcResult.market,
      lotSize: lastCalcResult.lotSize,
      symbol,
      name,
      shares: lastCalcResult.shares,
      entry: lastCalcResult.entry,
      current: lastCalcResult.entry,
      stop: lastCalcResult.stop,
      target: Number(lastCalcResult.target.toFixed(2))
    });
    checklistState = DISCIPLINE_ITEMS.map(() => false);
    renderChecklist();
    updateCalcCommitButton();
  });

  // Settings bindings
  document.getElementById('btn-toggle-color').addEventListener('click', () => {
    state.settings.colorMode = state.settings.colorMode === 'us' ? 'tw' : 'us';
    saveState();
    renderAll();
    showToast(state.settings.colorMode === 'us' ? '已切換為綠漲紅跌（美港預設）' : '已切換為紅漲綠跌');
  });

  document.getElementById('btn-toggle-currency').addEventListener('click', () => {
    const prev = state.settings.currency;
    const next = prev === 'USD' ? 'HKD' : 'USD';
    state.settings.capital = Math.round(convertCurrency(state.settings.capital, prev, next));
    state.settings.currency = next;
    saveState();
    renderAll();
    showToast(next === 'HKD' ? '已切換為港幣 HK$ 計價' : '已切換為美元 US$ 計價');
  });

  document.getElementById('btn-edit-fee').addEventListener('click', openFeeSettingsSheet);

  document.getElementById('btn-export-data').addEventListener('click', () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trading-cockpit-ushk-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出 JSON 備份檔');
  });

  const importInput = document.getElementById('import-file-input');
  document.getElementById('btn-import-data').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !parsed.settings || !Array.isArray(parsed.positions)) {
          throw new Error('Invalid format');
        }
        state = {
          settings: Object.assign(createEmptyState().settings, parsed.settings),
          positions: parsed.positions,
          watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
          journal: Array.isArray(parsed.journal) ? parsed.journal : []
        };
        saveState();
        renderAll();
        showToast('備份資料還原成功');
      } catch {
        showToast('備份檔格式不正確，還原失敗');
      }
      importInput.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-load-demo').addEventListener('click', () => {
    state = createDemoState();
    saveState();
    renderAll();
    showToast('已重新載入美股・港股示範資料');
  });

  document.getElementById('btn-clear-all').addEventListener('click', () => {
    openSheet(
      '清空所有交易紀錄？',
      `
      <p class="muted" style="margin: 0 0 16px; font-size: 0.86rem;">
        此操作會清除目前所有的持倉、觀察雷達與覆盤日誌（保留總資金設定），建議先匯出 JSON 備份。
      </p>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
        <button id="btn-cancel-clear" class="btn-secondary" type="button">取消</button>
        <button id="btn-confirm-clear" class="btn-primary" style="background: var(--danger); color: #fff;" type="button">確認清空</button>
      </div>
      `
    );
    document.getElementById('btn-cancel-clear').addEventListener('click', closeSheet);
    document.getElementById('btn-confirm-clear').addEventListener('click', () => {
      const cap = state.settings.capital;
      const curr = state.settings.currency;
      state = createEmptyState();
      state.settings.capital = cap;
      state.settings.currency = curr;
      saveState();
      closeSheet();
      renderAll();
      showToast('已清空所有持倉與紀錄');
    });
  });

  // Register Service Worker for offline PWA support
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Initial Render
  renderAll();
})();
