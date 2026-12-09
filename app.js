/* ==========================================================================
   波段作戰室 — Swing Trading Cockpit
   Core state, financial math, iPhone-first UI rendering & offline storage
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'swing_trading_cockpit_v1';

  const REGIMES = {
    bull: {
      label: '多頭進攻',
      capPct: 80,
      note: '大盤站穩月線且均線多頭排列：可積極佈局強勢突破股，總持股水位上限 80%，單筆風險 1%～1.5%。'
    },
    range: {
      label: '區間震盪',
      capPct: 50,
      note: '指數高檔箱型整理、類股輪動快：不追高、逢支撐低接，總持股水位控制在 50% 以內，達 +1.5R～+2R 適度減碼。'
    },
    bear: {
      label: '空頭防守',
      capPct: 20,
      note: '大盤跌破季線或波動劇烈：保留現金為主，總持股不超過 20%，僅做極高勝率反彈並嚴守 0.5% 停損紀律。'
    }
  };

  const DISCIPLINE_ITEMS = [
    '大盤位階與類股強弱方向一致，未逆勢接刀',
    'K 線型態明確（突破箱型 / 回測均線有撐）且量價配合',
    '停損價位已定在結構支撐下方，單筆風險未超標',
    '股價未過度乖離 20MA，進場點具備至少 1:2 賺賠比',
    '已確認近期財報、法說會與除權息等跳空事件風險'
  ];

  const STRATEGY_TAGS = ['箱型突破', '回測月線', '強勢股拉回', '底部轉強', '趨勢加碼', '紀律停損'];

  function createDemoState() {
    const today = new Date().toISOString().slice(0, 10);
    return {
      settings: {
        capital: 1500000,
        currency: 'TWD',
        colorMode: 'tw',
        regime: 'bull',
        feeDiscount: 0.6,
        includeFees: true,
        bannerDismissed: false
      },
      positions: [
        {
          id: 'pos-demo-1',
          symbol: '2330',
          name: '台積電',
          shares: 300,
          entry: 985,
          current: 1045,
          initialStop: 945,
          stop: 990,
          target: 1105,
          entryDate: '2026-11-24',
          strategy: '箱型突破',
          note: '帶量突破整理平台，已將停損上移至成本上方鎖利'
        },
        {
          id: 'pos-demo-2',
          symbol: '2454',
          name: '聯發科',
          shares: 250,
          entry: 1280,
          current: 1315,
          initialStop: 1225,
          stop: 1225,
          target: 1410,
          entryDate: '2026-12-02',
          strategy: '回測月線',
          note: '量縮回測 20MA 出現下影線承接，跌破 1225 嚴格停損'
        }
      ],
      watchlist: [
        {
          id: 'watch-demo-1',
          symbol: '2382',
          name: '廣達',
          trigger: 308,
          stop: 292,
          target: 348,
          note: '觀察是否帶量站上 308 頸線，站上才出手'
        },
        {
          id: 'watch-demo-2',
          symbol: '3017',
          name: '奇鋐',
          trigger: 665,
          stop: 630,
          target: 750,
          note: '散熱族群轉強，等縮量整理後突破介入'
        }
      ],
      journal: [
        {
          id: 'j-demo-1',
          symbol: '2308',
          name: '台達電',
          shares: 1000,
          entry: 382,
          exit: 416,
          initialStop: 368,
          pnl: 31815,
          rMultiple: 2.43,
          strategy: '箱型突破',
          entryDate: '2026-10-18',
          exitDate: '2026-11-02',
          note: '突破後沿 5MA 上攻，跌破 10MA 獲利了結'
        },
        {
          id: 'j-demo-2',
          symbol: '2317',
          name: '鴻海',
          shares: 2000,
          entry: 212,
          exit: 204.5,
          initialStop: 205,
          pnl: -16944,
          rMultiple: -1.07,
          strategy: '紀律停損',
          entryDate: '2026-11-05',
          exitDate: '2026-11-11',
          note: '假突破量能不足，觸及停損果斷出場未凹單'
        },
        {
          id: 'j-demo-3',
          symbol: '3661',
          name: '世芯-KY',
          shares: 200,
          entry: 2420,
          exit: 2740,
          initialStop: 2290,
          pnl: 61522,
          rMultiple: 2.46,
          strategy: '強勢股拉回',
          entryDate: '2026-11-14',
          exitDate: today,
          note: '高價股改以 200 股零股嚴控 1R 風險，順利吃到主升段'
        }
      ]
    };
  }

  function createEmptyState() {
    return {
      settings: {
        capital: 1000000,
        currency: 'TWD',
        colorMode: 'tw',
        regime: 'bull',
        feeDiscount: 0.6,
        includeFees: true,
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
     Formatting & Financial Calculations
     ======================================================================== */

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function currencyPrefix() {
    return state.settings.currency === 'USD' ? 'US$\u00A0' : 'NT$\u00A0';
  }

  function formatMoney(val, showSign = false) {
    const num = Number(val) || 0;
    const abs = Math.abs(num);
    const decimals = state.settings.currency === 'USD' ? 2 : 0;
    const formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    const sign = num > 0 ? (showSign ? '+' : '') : num < 0 ? '-' : '';
    return `${sign}${currencyPrefix()}${formatted}`;
  }

  function formatPrice(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return '--';
    if (Math.abs(num) >= 1000) return num.toLocaleString('en-US', { maximumFractionDigits: 1 });
    return Number(num.toFixed(2)).toString();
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

  function formatSharesLabel(shares) {
    const qty = Math.round(Number(shares) || 0);
    if (state.settings.currency === 'USD') {
      return `${qty.toLocaleString('en-US')} 股`;
    }
    if (qty >= 1000) {
      const lots = Math.floor(qty / 1000);
      const odd = qty % 1000;
      return odd === 0 ? `${lots} 張 (${qty.toLocaleString('en-US')} 股)` : `${lots} 張 ${odd} 股`;
    }
    return `${qty.toLocaleString('en-US')} 股（零股）`;
  }

  function estimateRoundTripCost(entryVal, exitVal) {
    if (state.settings.currency !== 'TWD' || !state.settings.includeFees) return 0;
    const discount = Number(state.settings.feeDiscount) || 0.6;
    const buyFee = entryVal * 0.001425 * discount;
    const sellFee = exitVal * 0.001425 * discount;
    const sellTax = exitVal * 0.003;
    return buyFee + sellFee + sellTax;
  }

  function calcPositionMetrics(pos) {
    const cost = pos.entry * pos.shares;
    const marketValue = pos.current * pos.shares;
    const fees = estimateRoundTripCost(cost, marketValue);
    const pnl = marketValue - cost - fees;
    const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
    const initialUnitRisk = Math.max(0.0001, pos.entry - (pos.initialStop ?? pos.stop));
    const currentR = (pos.current - pos.entry) / initialUnitRisk;
    const openRisk = Math.max(0, (pos.entry - pos.stop) * pos.shares);
    const lockedProfit = pos.stop >= pos.entry;
    const distToStopPct = pos.current > 0 ? ((pos.current - pos.stop) / pos.current) * 100 : 0;
    const distToTargetPct = pos.target && pos.current > 0 ? ((pos.target - pos.current) / pos.current) * 100 : null;
    return {
      cost,
      marketValue,
      pnl,
      pnlPct,
      currentR,
      openRisk,
      lockedProfit,
      distToStopPct,
      distToTargetPct
    };
  }

  function calcJournalStats() {
    const trades = state.journal;
    if (!trades.length) {
      return {
        count: 0,
        winRate: null,
        totalPnl: 0,
        totalR: 0,
        avgRR: null,
        expectancy: null
      };
    }
    let wins = 0;
    let winRSum = 0;
    let lossCount = 0;
    let lossRSum = 0;
    let totalPnl = 0;
    let totalR = 0;

    trades.forEach((t) => {
      totalPnl += Number(t.pnl) || 0;
      const r = Number(t.rMultiple) || 0;
      totalR += r;
      if ((Number(t.pnl) || 0) > 0) {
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
      totalPnl,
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
     Tab & Sub-tab Navigation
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

  /* ========================================================================
     Render All Views
     ======================================================================== */

  function applySettingsToDom() {
    document.documentElement.setAttribute('data-color-mode', state.settings.colorMode);
    const marketLabel = state.settings.currency === 'USD' ? '美股 USD' : '台股 TWD';
    const regimeObj = REGIMES[state.settings.regime] || REGIMES.bull;
    document.getElementById('header-market-tag').textContent = marketLabel;
    document.getElementById('header-regime-tag').textContent = regimeObj.label;

    document.getElementById('btn-toggle-color').textContent =
      state.settings.colorMode === 'tw' ? '紅漲綠跌' : '綠漲紅跌';
    document.getElementById('btn-toggle-currency').textContent =
      state.settings.currency === 'USD' ? '美股 US$' : '台股 NT$';

    const feeText = state.settings.includeFees
      ? `手續費 0.1425% × ${(state.settings.feeDiscount * 10).toFixed(1).replace(/\.0$/, '')} 折 ＋ 證交稅 0.3%`
      : '已關閉台股交易成本估算';
    document.getElementById('fee-desc-text').textContent = feeText;

    // Default unit mode in calculator matches currency
    const unitSelect = document.getElementById('calc-unit-mode');
    if (state.settings.currency === 'USD' && unitSelect.value !== 'us-share') {
      unitSelect.value = 'us-share';
    } else if (state.settings.currency === 'TWD' && unitSelect.value === 'us-share') {
      unitSelect.value = 'tw-lot';
    }

    // Install banner: hide if already standalone PWA or dismissed
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    const banner = document.getElementById('install-banner');
    banner.classList.toggle('hidden', isStandalone || state.settings.bannerDismissed);
  }

  function renderOverview() {
    const capital = Number(state.settings.capital) || 0;
    const regime = REGIMES[state.settings.regime] || REGIMES.bull;
    const jStats = calcJournalStats();

    let totalMarketVal = 0;
    let totalUnrealized = 0;
    let totalOpenRisk = 0;

    state.positions.forEach((pos) => {
      const m = calcPositionMetrics(pos);
      totalMarketVal += m.marketValue;
      totalUnrealized += m.pnl;
      totalOpenRisk += m.openRisk;
    });

    const totalEquity = capital + totalUnrealized;
    const unrealizedPct = capital > 0 ? (totalUnrealized / capital) * 100 : 0;
    const exposurePct = totalEquity > 0 ? (totalMarketVal / totalEquity) * 100 : 0;
    const openRiskPct = totalEquity > 0 ? (totalOpenRisk / totalEquity) * 100 : 0;

    document.getElementById('hero-total-equity').textContent = formatMoney(totalEquity);

    const badge = document.getElementById('hero-unrealized-badge');
    badge.textContent = formatPct(unrealizedPct, true);
    badge.className = `badge mono ${totalUnrealized > 0 ? 'badge-up' : totalUnrealized < 0 ? 'badge-down' : 'badge-neutral'}`;

    const uEl = document.getElementById('hero-unrealized-amt');
    uEl.textContent = formatMoney(totalUnrealized, true);
    uEl.className = `mono ${totalUnrealized > 0 ? 'up' : totalUnrealized < 0 ? 'down' : ''}`;

    const rEl = document.getElementById('hero-realized-amt');
    rEl.textContent = formatMoney(jStats.totalPnl, true);
    rEl.className = `mono ${jStats.totalPnl > 0 ? 'up' : jStats.totalPnl < 0 ? 'down' : ''}`;

    // Meters
    document.getElementById('meter-exposure-pct').textContent = `${exposurePct.toFixed(1)}%`;
    const expFill = document.getElementById('meter-exposure-fill');
    expFill.style.width = `${Math.min(100, exposurePct)}%`;
    expFill.classList.toggle('danger', exposurePct > regime.capPct);
    document.getElementById('meter-exposure-sub').textContent =
      exposurePct > regime.capPct
        ? `超出建議上限 ${regime.capPct}%`
        : `${formatMoney(totalMarketVal)} / 上限 ${regime.capPct}%`;

    document.getElementById('meter-risk-pct').textContent = `${openRiskPct.toFixed(2)}%`;
    const riskFill = document.getElementById('meter-risk-fill');
    riskFill.style.width = `${Math.min(100, (openRiskPct / 6) * 100)}%`;
    riskFill.classList.toggle('danger', openRiskPct > 4);
    document.getElementById('meter-risk-sub').textContent = `最大虧損 ${formatMoney(totalOpenRisk)}`;

    // KPI Strip
    document.getElementById('kpi-pos-count').textContent = `${state.positions.length} 檔`;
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
            <div class="alert-title">所有倉位與風險均在紀律範圍內</div>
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

    if (!state.positions.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <strong>目前空手等待機會</strong>
          <p>空手也是一種部位。可先到「風控」計算部位，或點下方直接建立波段持倉。</p>
          <button id="btn-empty-add-pos" class="pill-btn" type="button">＋ 建立新持倉</button>
        </div>
      `;
      document.getElementById('btn-empty-add-pos').addEventListener('click', () => openPositionSheet());
      return;
    }

    listEl.innerHTML = state.positions
      .map((pos) => {
        const m = calcPositionMetrics(pos);
        const dirClass = m.pnl > 0 ? 'up' : m.pnl < 0 ? 'down' : '';
        const badgeClass = m.pnl > 0 ? 'badge-up' : m.pnl < 0 ? 'badge-down' : 'badge-neutral';

        // Price track coordinates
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
                  <span class="pos-symbol mono">${escapeHtml(pos.symbol)}</span>
                  <span class="pos-name">${escapeHtml(pos.name)}</span>
                  ${m.lockedProfit ? '<span class="badge badge-accent">已鎖利</span>' : ''}
                </div>
                <div class="pos-meta mono">${escapeHtml(formatSharesLabel(pos.shares))} · 均價 ${formatPrice(pos.entry)}</div>
              </div>
              <div class="pos-pnl-block">
                <div class="pos-pnl-amt mono ${dirClass}">${formatMoney(m.pnl, true)}</div>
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
                <div class="pos-stat-val mono">${formatMoney(m.marketValue)}</div>
              </div>
              <div>
                <div class="pos-stat-label">剩餘風險</div>
                <div class="pos-stat-val mono">${m.openRisk > 0 ? formatMoney(m.openRisk) : '無風險'}</div>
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

    if (!state.watchlist.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <strong>觀察雷達目前是空的</strong>
          <p>把盤後選出的口袋名單記在這裡，設好突破觸發價與停損價，盤中不用猶豫。</p>
          <button id="btn-empty-add-watch" class="pill-btn" type="button">＋ 新增觀察股</button>
        </div>
      `;
      document.getElementById('btn-empty-add-watch').addEventListener('click', () => openWatchSheet());
      return;
    }

    listEl.innerHTML = state.watchlist
      .map((w) => {
        const risk = w.trigger - w.stop;
        const reward = w.target ? w.target - w.trigger : 0;
        const rr = risk > 0 && reward > 0 ? (reward / risk).toFixed(2) : '--';
        const stopPct = w.trigger > 0 ? ((w.trigger - w.stop) / w.trigger) * 100 : 0;

        return `
          <article class="pos-card">
            <div class="pos-top">
              <div class="pos-identity">
                <div class="pos-symbol-row">
                  <span class="pos-symbol mono">${escapeHtml(w.symbol)}</span>
                  <span class="pos-name">${escapeHtml(w.name)}</span>
                </div>
                <div class="pos-meta mono">停損幅 -${stopPct.toFixed(1)}%</div>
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
        const act = btn.dataset.wact;
        if (act === 'calc') {
          document.getElementById('calc-symbol').value = w.symbol;
          document.getElementById('calc-name').value = w.name;
          document.getElementById('calc-entry').value = w.trigger;
          document.getElementById('calc-stop').value = w.stop;
          document.getElementById('calc-target').value = w.target || '';
          switchTab('calculator');
          showToast(`已帶入 ${w.symbol} ${w.name} 至風控計算機`);
        } else if (act === 'enter') {
          openPositionSheet({
            symbol: w.symbol,
            name: w.name,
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

  function updateCalcCommitButton() {
    const allChecked = checklistState.every(Boolean);
    const btn = document.getElementById('btn-calc-to-pos');
    btn.disabled = !(allChecked && lastCalcResult && lastCalcResult.shares > 0);
  }

  function updateCalculator() {
    const capital = Number(state.settings.capital) || 0;
    const riskBudget = capital * (calcRiskPct / 100);
    document.getElementById('calc-risk-amt-label').textContent = formatMoney(riskBudget);

    const entry = parseFloat(document.getElementById('calc-entry').value);
    const stop = parseFloat(document.getElementById('calc-stop').value);
    const rawTarget = parseFloat(document.getElementById('calc-target').value);
    const unitMode = document.getElementById('calc-unit-mode').value;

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
    const rawShares = Math.floor(riskBudget / riskPerShare);

    let shares = rawShares;
    let mainText = '';
    let subText = '';

    if (unitMode === 'tw-lot') {
      const lots = Math.floor(rawShares / 1000);
      if (lots >= 1) {
        shares = lots * 1000;
        mainText = `${lots} 張`;
        subText = `共 ${shares.toLocaleString('en-US')} 股（整張下單）`;
      } else {
        shares = Math.max(0, rawShares);
        mainText = `${shares.toLocaleString('en-US')} 股`;
        subText = '風險預算不足 1 張，改用零股試算';
      }
    } else if (unitMode === 'tw-odd') {
      const lots = Math.floor(shares / 1000);
      const odd = shares % 1000;
      mainText = lots > 0 ? `${lots} 張 ${odd} 股` : `${shares.toLocaleString('en-US')} 股`;
      subText = `精準合計 ${shares.toLocaleString('en-US')} 股`;
    } else {
      mainText = `${shares.toLocaleString('en-US')} 股`;
      subText = '美股單股精算';
    }

    const totalCost = shares * entry;
    const costPct = capital > 0 ? (totalCost / capital) * 100 : 0;
    const stopPct = (riskPerShare / entry) * 100;
    const actualRisk = shares * riskPerShare;
    const rr = (target - entry) / riskPerShare;
    const grossReward = shares * (target - entry);
    const estFees = estimateRoundTripCost(totalCost, shares * target);
    const netReward = grossReward - estFees;

    mainEl.textContent = mainText;
    subEl.textContent = subText;

    rrBadge.textContent = `R:R 1 : ${rr.toFixed(2)}`;
    rrBadge.className = `badge mono ${rr >= 2 ? 'badge-up' : rr >= 1.5 ? 'badge-accent' : 'badge-down'}`;

    document.getElementById('res-cost').textContent = `${formatMoney(totalCost)} (${costPct.toFixed(1)}%)`;
    document.getElementById('res-stop-pct').textContent = `-${stopPct.toFixed(1)}% / ${formatMoney(actualRisk)}`;

    const rewardEl = document.getElementById('res-reward');
    rewardEl.textContent = formatMoney(netReward, true);
    rewardEl.className = `calc-metric-val mono ${netReward > 0 ? 'up' : ''}`;

    const capEl = document.getElementById('res-cap-check');
    if (costPct > 30) {
      capEl.textContent = '單檔過重 (>30%)';
      capEl.className = 'calc-metric-val mono down';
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

    lastCalcResult = { entry, stop, target, shares };
    updateCalcCommitButton();
  }

  function renderEquityCurve() {
    const wrap = document.getElementById('equity-curve-wrap');
    const trades = [...state.journal].reverse(); // chronological order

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
          <p>持倉按下「平倉覆盤」後會自動歸檔到這裡，幫你持續優化波段期望值。</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = state.journal
      .map((t) => {
        const pnl = Number(t.pnl) || 0;
        const dirClass = pnl > 0 ? 'up' : pnl < 0 ? 'down' : '';
        const badgeClass = pnl > 0 ? 'badge-up' : pnl < 0 ? 'badge-down' : 'badge-neutral';
        return `
          <article class="journal-row">
            <div class="journal-head">
              <div>
                <div class="pos-symbol-row">
                  <span class="pos-symbol mono">${escapeHtml(t.symbol)}</span>
                  <span class="pos-name">${escapeHtml(t.name)}</span>
                </div>
                <div class="pos-meta mono">${escapeHtml(t.entryDate || '')} → ${escapeHtml(t.exitDate || '')}</div>
                <div class="pos-meta mono">進 ${formatPrice(t.entry)} → 出 ${formatPrice(t.exit)}</div>
              </div>
              <div style="text-align: right;">
                <div class="pos-pnl-amt mono ${dirClass}">${formatMoney(pnl, true)}</div>
                <span class="badge ${badgeClass} mono" style="margin-top: 3px;">${formatR(t.rMultiple)}</span>
              </div>
            </div>
            <div class="journal-tags">
              ${t.strategy ? `<span class="badge badge-neutral">${escapeHtml(t.strategy)}</span>` : ''}
              <span class="badge badge-neutral mono">${escapeHtml(formatSharesLabel(t.shares))}</span>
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
    updateCalculator();
  }

  /* ========================================================================
     Bottom Sheets: Create / Edit / Update / Close / Guide
     ======================================================================== */

  function openCapitalSheet() {
    openSheet(
      '調整波段總資金',
      `
      <form id="form-capital">
        <div class="field">
          <label for="inp-capital">帳戶本金 (${currencyPrefix().trim()})</label>
          <input id="inp-capital" class="input mono" type="number" inputmode="decimal" step="any" value="${state.settings.capital}" required />
        </div>
        <div class="chip-row" style="margin-top: 8px;">
          <button class="chip-btn mono" data-cap="300000" type="button">30 萬</button>
          <button class="chip-btn mono" data-cap="500000" type="button">50 萬</button>
          <button class="chip-btn mono" data-cap="1000000" type="button">100 萬</button>
          <button class="chip-btn mono" data-cap="3000000" type="button">300 萬</button>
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
    openSheet(
      '新增波段持倉',
      `
      <form id="form-pos">
        <div class="form-grid">
          <div class="field">
            <label for="pos-sym">股票代號</label>
            <input id="pos-sym" class="input mono" type="text" placeholder="如 2330 / NVDA" value="${escapeHtml(prefill.symbol || '')}" required />
          </div>
          <div class="field">
            <label for="pos-name">名稱</label>
            <input id="pos-name" class="input" type="text" placeholder="如 台積電" value="${escapeHtml(prefill.name || '')}" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pos-shares">持股股數（1張=1000）</label>
            <input id="pos-shares" class="input mono" type="number" inputmode="numeric" value="${prefill.shares || 1000}" required />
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

    document.getElementById('form-pos').addEventListener('submit', (e) => {
      e.preventDefault();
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
        symbol,
        name,
        shares,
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
    openSheet(
      '新增觀察雷達',
      `
      <form id="form-watch">
        <div class="form-grid">
          <div class="field">
            <label for="w-sym">股票代號</label>
            <input id="w-sym" class="input mono" type="text" placeholder="如 2382" value="${escapeHtml(prefill.symbol || '')}" required />
          </div>
          <div class="field">
            <label for="w-name">名稱</label>
            <input id="w-name" class="input" type="text" placeholder="如 廣達" value="${escapeHtml(prefill.name || '')}" required />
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
          <textarea id="w-note" class="input" placeholder="如：等帶量突破頸線再出手">${escapeHtml(prefill.note || '')}</textarea>
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">加入觀察雷達</button>
      </form>
      `
    );

    document.getElementById('form-watch').addEventListener('submit', (e) => {
      e.preventDefault();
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
    const breakeven = Number((pos.entry * 1.005).toFixed(2));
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

      const entryVal = pos.entry * closeShares;
      const exitVal = exitPrice * closeShares;
      const fees = estimateRoundTripCost(entryVal, exitVal);
      const pnl = exitVal - entryVal - fees;
      const unitRisk = Math.max(0.0001, pos.entry - (pos.initialStop ?? pos.stop));
      const rMultiple = (exitPrice - pos.entry) / unitRisk;

      state.journal.unshift({
        id: `j-${Date.now()}`,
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
            <label for="mj-sym">代號</label>
            <input id="mj-sym" class="input mono" type="text" placeholder="如 2330" required />
          </div>
          <div class="field">
            <label for="mj-name">名稱</label>
            <input id="mj-name" class="input" type="text" placeholder="如 台積電" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="mj-shares">股數</label>
            <input id="mj-shares" class="input mono" type="number" inputmode="numeric" value="1000" required />
          </div>
          <div class="field">
            <label for="mj-stop">原始停損價</label>
            <input id="mj-stop" class="input mono" type="number" inputmode="decimal" step="any" required />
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
      const pnl = exitVal - entryVal - estimateRoundTripCost(entryVal, exitVal);
      const rMultiple = (exit - entry) / (entry - stop);

      state.journal.unshift({
        id: `j-${Date.now()}`,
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
      '台股手續費與交易稅設定',
      `
      <form id="form-fee">
        <div class="field">
          <label for="inp-fee-toggle">損益自動扣除手續費與證交稅 (0.3%)</label>
          <select id="inp-fee-toggle" class="input">
            <option value="yes" ${state.settings.includeFees ? 'selected' : ''}>開啟（推薦，貼近真實交割淨利）</option>
            <option value="no" ${!state.settings.includeFees ? 'selected' : ''}>關閉（僅算價差）</option>
          </select>
        </div>
        <div class="field">
          <label for="inp-fee-disc">券商電子下單折數（如 6 折填 0.6，2.8 折填 0.28）</label>
          <input id="inp-fee-disc" class="input mono" type="number" inputmode="decimal" step="0.01" min="0.1" max="1" value="${state.settings.feeDiscount}" required />
        </div>
        <button class="btn-primary" type="submit" style="margin-top: 6px;">儲存設定</button>
      </form>
      `
    );

    document.getElementById('form-fee').addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.includeFees = document.getElementById('inp-fee-toggle').value === 'yes';
      const disc = parseFloat(document.getElementById('inp-fee-disc').value);
      if (Number.isFinite(disc) && disc > 0 && disc <= 1) {
        state.settings.feeDiscount = disc;
      }
      saveState();
      closeSheet();
      renderAll();
      showToast('已更新交易成本設定');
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
  document.querySelectorAll('#risk-pct-chips .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      calcRiskPct = parseFloat(btn.dataset.risk);
      document.querySelectorAll('#risk-pct-chips .chip-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      updateCalculator();
    });
  });

  ['calc-entry', 'calc-stop', 'calc-target', 'calc-unit-mode'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateCalculator);
    document.getElementById(id).addEventListener('change', updateCalculator);
  });

  document.getElementById('btn-calc-to-watch').addEventListener('click', () => {
    const symbol = document.getElementById('calc-symbol').value.trim().toUpperCase();
    const name = document.getElementById('calc-name').value.trim();
    const entry = parseFloat(document.getElementById('calc-entry').value);
    const stop = parseFloat(document.getElementById('calc-stop').value);
    const target = parseFloat(document.getElementById('calc-target').value);
    openWatchSheet({
      symbol,
      name,
      trigger: Number.isFinite(entry) ? entry : '',
      stop: Number.isFinite(stop) ? stop : '',
      target: Number.isFinite(target) ? target : ''
    });
  });

  document.getElementById('btn-calc-to-pos').addEventListener('click', () => {
    if (!lastCalcResult || lastCalcResult.shares <= 0) return;
    const symbol = document.getElementById('calc-symbol').value.trim().toUpperCase();
    const name = document.getElementById('calc-name').value.trim();
    openPositionSheet({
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
    state.settings.colorMode = state.settings.colorMode === 'tw' ? 'us' : 'tw';
    saveState();
    renderAll();
    showToast(state.settings.colorMode === 'tw' ? '已切換為台股紅漲綠跌' : '已切換為美股綠漲紅跌');
  });

  document.getElementById('btn-toggle-currency').addEventListener('click', () => {
    state.settings.currency = state.settings.currency === 'TWD' ? 'USD' : 'TWD';
    saveState();
    renderAll();
    showToast(state.settings.currency === 'USD' ? '已切換為美股 USD 模式' : '已切換為台股 TWD 模式');
  });

  document.getElementById('btn-edit-fee').addEventListener('click', openFeeSettingsSheet);

  document.getElementById('btn-export-data').addEventListener('click', () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trading-cockpit-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
    showToast('已重新載入示範資料');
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
      state = createEmptyState();
      state.settings.capital = cap;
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
