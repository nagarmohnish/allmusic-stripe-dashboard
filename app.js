/* AllMusic dashboard — ECharts rendering layer */
(function () {
  const D = window.__DATA__;
  const C = {
    accent: '#635bff',
    accent2: '#8b85ff',
    accent3: '#b7b3ff',
    accentSoft: '#efeeff',
    text: '#0a2540',
    text2: '#425466',
    text3: '#8898aa',
    grid: '#eef1f6',
    border: '#e6ebf1',
    green: '#00b67a',
    amber: '#f5a623',
    red: '#df1b41',
    surface: '#ffffff',
  };
  const FONT = "'Inter', -apple-system, 'Segoe UI', sans-serif";

  // ---------- Formatters ----------
  const fmtMoney = (v, opts = {}) => {
    if (v == null) return '—';
    const abs = Math.abs(v);
    if (opts.compact && abs >= 1000) {
      if (abs >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
      return '$' + Math.round(v / 100) / 10 + 'K';
    }
    const sign = v < 0 ? '-' : '';
    return sign + '$' + Math.round(Math.abs(v)).toLocaleString('en-US');
  };
  const fmtMoney2 = (v) => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtCount = (v) => Number(v).toLocaleString('en-US');
  const fmtPct = (v, dec = 1) => Number(v).toFixed(dec) + '%';

  // ---------- Base chart options ----------
  const baseOpts = () => ({
    textStyle: { fontFamily: FONT, color: C.text2 },
    grid: { left: 50, right: 20, top: 16, bottom: 36, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#ffffff',
      borderColor: C.border,
      borderWidth: 1,
      padding: [10, 12],
      textStyle: { color: C.text, fontFamily: FONT, fontSize: 12 },
      extraCssText: 'box-shadow: 0 6px 22px rgba(10,37,64,0.10); border-radius: 8px;',
      axisPointer: { lineStyle: { color: C.border } },
    },
    legend: {
      textStyle: { color: C.text2, fontFamily: FONT, fontSize: 12 },
      icon: 'circle', itemWidth: 8, itemHeight: 8, top: 0, right: 0,
    },
    xAxis: {
      type: 'category',
      axisLine: { lineStyle: { color: C.border } },
      axisTick: { show: false },
      axisLabel: { color: C.text3, fontFamily: FONT, fontSize: 11 },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: C.text3, fontFamily: FONT, fontSize: 11 },
      splitLine: { lineStyle: { color: C.grid, type: 'dashed' } },
    },
  });

  function mount(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    const c = echarts.init(el, null, { renderer: 'svg' });
    window.addEventListener('resize', () => c.resize());
    return c;
  }

  function fmtMonthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return names[m - 1] + " '" + String(y).slice(2);
  }

  // ---------- Charts ----------

  // Monthly revenue stacked area by site
  function chartMonthlyRevenue() {
    const c = mount('chart-monthly-revenue');
    if (!c) return;
    const palette = [C.accent, C.accent2, C.accent3];
    const opt = {
      ...baseOpts(),
      legend: { ...baseOpts().legend, data: D.monthly_revenue_by_site.series.map(s => s.name) },
      grid: { left: 50, right: 20, top: 30, bottom: 36, containLabel: true },
      xAxis: {
        ...baseOpts().xAxis,
        data: D.monthly_revenue_by_site.months.map(fmtMonthLabel),
      },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtMoney(v, { compact: true }) },
      },
      tooltip: {
        ...baseOpts().tooltip,
        valueFormatter: v => fmtMoney(v),
      },
      series: D.monthly_revenue_by_site.series.map((s, i) => ({
        name: s.name,
        type: 'line',
        stack: 'total',
        smooth: 0.2,
        symbol: 'none',
        lineStyle: { width: 0 },
        emphasis: { focus: 'series' },
        areaStyle: { opacity: 0.85, color: palette[i % palette.length] },
        itemStyle: { color: palette[i % palette.length] },
        data: s.values,
      })),
    };
    c.setOption(opt);
  }

  // Waterfall: gross -> refunds -> fees -> take-home
  function chartWaterfall() {
    const c = mount('chart-waterfall');
    if (!c) return;
    const w = D.waterfall;
    const labels = ['Gross', 'Refunds', 'Stripe fees', 'Take-home'];
    const values = [w.gross, -w.refunds, -w.fees, w.take_home];
    // Build placeholder + change series
    const placeholders = [0];
    let running = w.gross;
    placeholders.push(running - w.refunds); running -= w.refunds;
    placeholders.push(running - w.fees); running -= w.fees;
    placeholders.push(0);
    const bars = [
      { value: w.gross, itemStyle: { color: C.accent, borderRadius: [4, 4, 0, 0] } },
      { value: w.refunds, itemStyle: { color: C.amber, borderRadius: [4, 4, 0, 0] } },
      { value: w.fees, itemStyle: { color: C.red, borderRadius: [4, 4, 0, 0] } },
      { value: w.take_home, itemStyle: { color: C.green, borderRadius: [4, 4, 0, 0] } },
    ];
    const opt = {
      ...baseOpts(),
      grid: { left: 60, right: 20, top: 30, bottom: 36, containLabel: true },
      xAxis: { ...baseOpts().xAxis, data: labels },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtMoney(v, { compact: true }) },
      },
      tooltip: {
        ...baseOpts().tooltip,
        formatter: (params) => {
          const p = params.find(x => x.seriesName !== 'placeholder');
          return `<div style="font-weight:600;margin-bottom:4px">${p.name}</div>${fmtMoney2(p.value)}`;
        },
      },
      series: [
        {
          name: 'placeholder',
          type: 'bar',
          stack: 'total',
          itemStyle: { borderColor: 'transparent', color: 'transparent' },
          emphasis: { itemStyle: { borderColor: 'transparent', color: 'transparent' } },
          data: placeholders,
        },
        {
          name: 'value',
          type: 'bar',
          stack: 'total',
          barWidth: '46%',
          label: {
            show: true, position: 'top', color: C.text, fontFamily: FONT, fontSize: 12, fontWeight: 600,
            formatter: p => fmtMoney(p.value, { compact: true }),
          },
          data: bars,
        },
      ],
    };
    c.setOption(opt);
  }

  // Per-site horizontal bars
  function chartSiteBreakdown() {
    const c = mount('chart-sites');
    if (!c) return;
    const sites = D.site_breakdown;
    const totalRev = sites.reduce((a, b) => a + b.revenue, 0);
    const opt = {
      ...baseOpts(),
      grid: { left: 80, right: 80, top: 16, bottom: 24, containLabel: true },
      xAxis: { ...baseOpts().yAxis, type: 'value', show: false, splitLine: { show: false } },
      yAxis: {
        ...baseOpts().xAxis, type: 'category',
        data: sites.map(s => s.site).reverse(),
        axisLabel: { color: C.text, fontFamily: FONT, fontSize: 13, fontWeight: 500 },
      },
      tooltip: {
        ...baseOpts().tooltip,
        formatter: (p) => {
          const s = sites.find(x => x.site === p.name);
          const pct = (s.revenue / totalRev * 100).toFixed(1);
          return `<div style="font-weight:600;margin-bottom:4px">${s.site}</div>
            ${fmtMoney2(s.revenue)} <span style="color:${C.text3}">(${pct}%)</span><br/>
            ${fmtCount(s.txns)} txns · ${fmtCount(s.users)} users`;
        },
      },
      series: [{
        type: 'bar',
        barWidth: 22,
        itemStyle: { color: C.accent, borderRadius: [0, 4, 4, 0] },
        label: {
          show: true, position: 'right', color: C.text, fontFamily: FONT, fontSize: 12, fontWeight: 500,
          formatter: p => {
            const pct = (p.value / totalRev * 100).toFixed(1);
            return `${fmtMoney(p.value, { compact: true })}  ${pct}%`;
          },
        },
        data: sites.map(s => s.revenue).reverse(),
      }],
    };
    c.setOption(opt);
  }

  // Cumulative paying users
  function chartCumulativeUsers() {
    const c = mount('chart-cumulative');
    if (!c) return;
    const opt = {
      ...baseOpts(),
      grid: { left: 50, right: 20, top: 16, bottom: 36, containLabel: true },
      xAxis: {
        ...baseOpts().xAxis,
        type: 'time',
        axisLabel: { ...baseOpts().xAxis.axisLabel, formatter: '{MMM} \'{yy}' },
      },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtCount(v) },
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#ffffff', borderColor: C.border, borderWidth: 1,
        textStyle: { color: C.text, fontFamily: FONT, fontSize: 12 },
        extraCssText: 'box-shadow: 0 6px 22px rgba(10,37,64,0.10); border-radius: 8px;',
        valueFormatter: v => fmtCount(v) + ' users',
      },
      series: [{
        name: 'Paying users',
        type: 'line',
        showSymbol: false,
        smooth: true,
        lineStyle: { color: C.accent, width: 2.5 },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(99,91,255,0.22)' },
            { offset: 1, color: 'rgba(99,91,255,0.02)' },
          ]),
        },
        data: D.cumulative_users.dates.map((d, i) => [d, D.cumulative_users.values[i]]),
      }],
    };
    c.setOption(opt);
  }

  // New vs recurring monthly
  function chartNewVsRecurring() {
    const c = mount('chart-new-recurring');
    if (!c) return;
    const opt = {
      ...baseOpts(),
      legend: { ...baseOpts().legend, data: ['New', 'Recurring'] },
      grid: { left: 50, right: 20, top: 30, bottom: 36, containLabel: true },
      xAxis: { ...baseOpts().xAxis, data: D.new_vs_recurring.months.map(fmtMonthLabel) },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtCount(v) },
      },
      tooltip: { ...baseOpts().tooltip, valueFormatter: v => fmtCount(v) + ' txns' },
      series: [
        {
          name: 'New',
          type: 'bar',
          stack: 'total',
          itemStyle: { color: C.accent, borderRadius: [0, 0, 0, 0] },
          data: D.new_vs_recurring.new,
        },
        {
          name: 'Recurring',
          type: 'bar',
          stack: 'total',
          itemStyle: { color: C.accent3, borderRadius: [4, 4, 0, 0] },
          data: D.new_vs_recurring.recurring,
        },
      ],
    };
    c.setOption(opt);
  }

  // Transactions per user histogram
  function chartTxnPerUser() {
    const c = mount('chart-txn-per-user');
    if (!c) return;
    const opt = {
      ...baseOpts(),
      xAxis: {
        ...baseOpts().xAxis,
        data: D.txn_per_user_dist.map(d => d.label),
        name: 'transactions per user', nameLocation: 'middle', nameGap: 28,
        nameTextStyle: { color: C.text3, fontSize: 11 },
      },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtCount(v) },
      },
      tooltip: {
        ...baseOpts().tooltip,
        formatter: p => `<b>${p[0].name} txns</b><br/>${fmtCount(p[0].value)} users`,
      },
      series: [{
        type: 'bar',
        barWidth: '60%',
        itemStyle: { color: C.accent, borderRadius: [4, 4, 0, 0] },
        data: D.txn_per_user_dist.map(d => d.count),
      }],
    };
    c.setOption(opt);
  }

  // Cohort retention heatmap
  function chartCohort() {
    const c = mount('chart-cohort');
    if (!c) return;
    const r = D.cohort_retention;
    const data = [];
    for (let i = 0; i < r.cohorts.length; i++) {
      for (let j = 0; j < r.months_since.length; j++) {
        const v = r.matrix[i][j];
        if (j === 0 || v > 0) data.push([j, r.cohorts.length - 1 - i, v]);
      }
    }
    const opt = {
      textStyle: { fontFamily: FONT, color: C.text2 },
      grid: { left: 90, right: 30, top: 30, bottom: 40, containLabel: true },
      tooltip: {
        backgroundColor: '#ffffff', borderColor: C.border, borderWidth: 1,
        textStyle: { color: C.text, fontFamily: FONT, fontSize: 12 },
        extraCssText: 'box-shadow: 0 6px 22px rgba(10,37,64,0.10); border-radius: 8px;',
        formatter: p => {
          const cohortIdx = r.cohorts.length - 1 - p.data[1];
          return `<div style="font-weight:600">${r.cohorts[cohortIdx]}</div>
            cohort size: ${fmtCount(r.cohort_sizes[cohortIdx])}<br/>
            month +${p.data[0]}: <b>${p.data[2].toFixed(1)}%</b> active`;
        },
      },
      xAxis: {
        type: 'category',
        data: r.months_since.map(m => 'M+' + m),
        position: 'top',
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: C.text3, fontFamily: FONT, fontSize: 11 },
        splitArea: { show: false },
      },
      yAxis: {
        type: 'category',
        data: r.cohorts.slice().reverse(),
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: C.text2, fontFamily: FONT, fontSize: 11 },
        splitArea: { show: false },
      },
      visualMap: {
        min: 0, max: 100, show: false,
        inRange: { color: ['#f6f9fc', '#e7e5ff', '#b9b4ff', '#7d75ff', '#4f46e5'] },
      },
      series: [{
        type: 'heatmap',
        data: data,
        label: {
          show: true, color: C.text, fontFamily: FONT, fontSize: 10,
          formatter: p => p.data[2] >= 1 ? Math.round(p.data[2]) + '%' : '',
        },
        itemStyle: { borderColor: '#fff', borderWidth: 2 },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0,0,0,0.1)' } },
      }],
    };
    c.setOption(opt);
  }

  // LTV buckets
  function chartLtv() {
    const c = mount('chart-ltv');
    if (!c) return;
    const opt = {
      ...baseOpts(),
      xAxis: { ...baseOpts().xAxis, data: D.ltv_buckets.map(d => d.label) },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtCount(v) },
      },
      tooltip: {
        ...baseOpts().tooltip,
        formatter: p => `<b>${p[0].name}</b><br/>${fmtCount(p[0].value)} users`,
      },
      series: [{
        type: 'bar',
        barWidth: '60%',
        itemStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: C.accent },
            { offset: 1, color: C.accent2 },
          ]),
          borderRadius: [4, 4, 0, 0],
        },
        data: D.ltv_buckets.map(d => d.count),
      }],
    };
    c.setOption(opt);
  }

  // Top customers table
  function renderTopCustomers() {
    const tbody = document.getElementById('top-customers-body');
    if (!tbody) return;
    tbody.innerHTML = D.top_customers.map(t => `
      <tr>
        <td><span class="rank">${t.rank}</span></td>
        <td>
          <div style="font-weight:500">${t.name}</div>
          <div class="muted" style="font-size:12px">${t.email}</div>
        </td>
        <td><span class="badge">${t.site}</span></td>
        <td class="right tabular">${fmtCount(t.txns)}</td>
        <td class="right tabular" style="font-weight:600">${fmtMoney2(t.spend)}</td>
        <td class="right muted tabular">${t.last_seen}</td>
      </tr>`).join('');
  }

  // Weekly success rate
  function chartSuccessRate() {
    const c = mount('chart-success');
    if (!c) return;
    const dates = D.weekly_success_rate.weeks;
    const vals = D.weekly_success_rate.values;
    const minVal = Math.max(70, Math.floor(Math.min(...vals) - 2));
    const opt = {
      ...baseOpts(),
      grid: { left: 50, right: 20, top: 24, bottom: 36, containLabel: true },
      xAxis: {
        ...baseOpts().xAxis,
        type: 'time',
        axisLabel: { ...baseOpts().xAxis.axisLabel, formatter: '{MMM} \'{yy}' },
      },
      yAxis: {
        ...baseOpts().yAxis,
        min: minVal, max: 100,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: '{value}%' },
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#ffffff', borderColor: C.border, borderWidth: 1,
        textStyle: { color: C.text, fontFamily: FONT, fontSize: 12 },
        extraCssText: 'box-shadow: 0 6px 22px rgba(10,37,64,0.10); border-radius: 8px;',
        valueFormatter: v => Number(v).toFixed(1) + '%',
      },
      series: [{
        name: 'Success rate',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { color: C.green, width: 2.5 },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(0,182,122,0.18)' },
            { offset: 1, color: 'rgba(0,182,122,0.02)' },
          ]),
        },
        markLine: {
          symbol: 'none',
          silent: true,
          lineStyle: { color: C.text3, type: 'dashed', width: 1 },
          label: {
            color: C.text3, fontFamily: FONT, fontSize: 10, position: 'insideEndTop',
            formatter: '{c}%',
          },
          data: [{ yAxis: 95 }, { yAxis: 90 }],
        },
        data: dates.map((d, i) => [d, vals[i]]),
      }],
    };
    c.setOption(opt);
  }

  // Decline reasons
  function chartDeclines() {
    const c = mount('chart-declines');
    if (!c) return;
    const sorted = D.decline_reasons.slice().reverse();
    const opt = {
      ...baseOpts(),
      grid: { left: 140, right: 40, top: 8, bottom: 24, containLabel: true },
      xAxis: { ...baseOpts().yAxis, type: 'value', show: false },
      yAxis: {
        ...baseOpts().xAxis, type: 'category',
        data: sorted.map(r => r.reason.replace(/_/g, ' ')),
        axisLabel: { color: C.text2, fontFamily: FONT, fontSize: 12 },
      },
      tooltip: {
        ...baseOpts().tooltip, trigger: 'item',
        formatter: p => `<b>${p.name}</b><br/>${fmtCount(p.value)} failed payments`,
      },
      series: [{
        type: 'bar',
        barWidth: 16,
        itemStyle: { color: C.red, borderRadius: [0, 4, 4, 0] },
        label: {
          show: true, position: 'right', color: C.text, fontFamily: FONT, fontSize: 12,
          formatter: p => fmtCount(p.value),
        },
        data: sorted.map(r => r.count),
      }],
    };
    c.setOption(opt);
  }

  // Refund timing
  function chartRefundTiming() {
    const c = mount('chart-refund-timing');
    if (!c) return;
    const opt = {
      ...baseOpts(),
      xAxis: { ...baseOpts().xAxis, data: D.refund_timing.map(r => r.label) },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtCount(v) },
      },
      tooltip: {
        ...baseOpts().tooltip,
        formatter: p => `<b>${p[0].name}</b><br/>${fmtCount(p[0].value)} refunds`,
      },
      series: [{
        type: 'bar',
        barWidth: '60%',
        itemStyle: { color: C.amber, borderRadius: [4, 4, 0, 0] },
        data: D.refund_timing.map(r => r.count),
      }],
    };
    c.setOption(opt);
  }

  // Day x hour heatmap
  function chartDayHour() {
    const c = mount('chart-day-hour');
    if (!c) return;
    const h = D.day_hour_heatmap;
    const opt = {
      textStyle: { fontFamily: FONT, color: C.text2 },
      grid: { left: 50, right: 20, top: 16, bottom: 30, containLabel: true },
      tooltip: {
        backgroundColor: '#ffffff', borderColor: C.border, borderWidth: 1,
        textStyle: { color: C.text, fontFamily: FONT, fontSize: 12 },
        extraCssText: 'box-shadow: 0 6px 22px rgba(10,37,64,0.10); border-radius: 8px;',
        formatter: p => `${h.days[p.data[1]]}, ${String(p.data[0]).padStart(2, '0')}:00 UTC<br/><b>${fmtCount(p.data[2])} txns</b>`,
      },
      xAxis: {
        type: 'category',
        data: h.hours.map(x => String(x).padStart(2, '0')),
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: C.text3, fontFamily: FONT, fontSize: 10 },
        splitArea: { show: false },
      },
      yAxis: {
        type: 'category',
        data: h.days,
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: C.text2, fontFamily: FONT, fontSize: 11 },
        splitArea: { show: false },
      },
      visualMap: {
        min: 0, max: h.max, show: false,
        inRange: { color: ['#f6f9fc', '#dcd9ff', '#a39cff', '#635bff', '#312e81'] },
      },
      series: [{
        type: 'heatmap',
        data: h.values,
        itemStyle: { borderColor: '#fff', borderWidth: 1.5 },
      }],
    };
    c.setOption(opt);
  }

  // Amount tier — paired bars (count vs volume) with % labels
  function chartTiers() {
    const c = mount('chart-tiers');
    if (!c) return;
    const t = D.amount_tiers;
    const totalCount = t.reduce((a, b) => a + b.count, 0);
    const totalVolume = t.reduce((a, b) => a + b.volume, 0);
    const opt = {
      ...baseOpts(),
      legend: { ...baseOpts().legend, data: ['Transactions', 'Volume ($)'] },
      grid: { left: 60, right: 60, top: 36, bottom: 36, containLabel: true },
      xAxis: { ...baseOpts().xAxis, data: t.map(x => x.label) },
      yAxis: [
        {
          ...baseOpts().yAxis,
          name: 'transactions', nameTextStyle: { color: C.text3, fontSize: 11, padding: [0, 0, 0, -30] },
          axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtCount(v) },
        },
        {
          ...baseOpts().yAxis,
          name: 'volume', nameTextStyle: { color: C.text3, fontSize: 11, padding: [0, -30, 0, 0] },
          axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: v => fmtMoney(v, { compact: true }) },
          splitLine: { show: false },
        },
      ],
      tooltip: {
        ...baseOpts().tooltip,
        formatter: (params) => {
          const tier = t.find(x => x.label === params[0].name);
          const cPct = (tier.count / totalCount * 100).toFixed(1);
          const vPct = (tier.volume / totalVolume * 100).toFixed(1);
          return `<div style="font-weight:600;margin-bottom:4px">${tier.label} tier</div>
            <span style="color:${C.text3}">Transactions:</span> ${fmtCount(tier.count)} <b>(${cPct}%)</b><br/>
            <span style="color:${C.text3}">Volume:</span> ${fmtMoney(tier.volume)} <b>(${vPct}%)</b><br/>
            <span style="color:${C.text3}">Fee:</span> ${tier.fee_pct.toFixed(2)}%`;
        },
      },
      series: [
        {
          name: 'Transactions',
          type: 'bar', yAxisIndex: 0, barWidth: '32%',
          itemStyle: { color: C.accent, borderRadius: [4, 4, 0, 0] },
          label: {
            show: true, position: 'top', color: C.accent, fontFamily: FONT, fontSize: 11, fontWeight: 600,
            formatter: p => (p.value / totalCount * 100).toFixed(1) + '%',
          },
          data: t.map(x => x.count),
        },
        {
          name: 'Volume ($)',
          type: 'bar', yAxisIndex: 1, barWidth: '32%',
          itemStyle: { color: C.green, borderRadius: [4, 4, 0, 0] },
          label: {
            show: true, position: 'top', color: C.green, fontFamily: FONT, fontSize: 11, fontWeight: 600,
            formatter: p => (p.value / totalVolume * 100).toFixed(1) + '%',
          },
          data: t.map(x => x.volume),
        },
      ],
    };
    c.setOption(opt);
  }

  // Tier share — single horizontal stacked bar showing % distribution
  function chartTierShare() {
    const c = mount('chart-tier-share');
    if (!c) return;
    const t = D.amount_tiers;
    const totalCount = t.reduce((a, b) => a + b.count, 0);
    const totalVolume = t.reduce((a, b) => a + b.volume, 0);
    const palette = ['#dcd9ff', '#b7b3ff', '#8b85ff', '#635bff', '#4f46e5', '#312e81'];
    // Two rows: by transactions, by volume
    const seriesByTxn = t.map((x, i) => ({
      name: x.label,
      type: 'bar', stack: 'mix', barWidth: 28,
      itemStyle: { color: palette[i % palette.length] },
      label: {
        show: true, color: '#fff', fontFamily: FONT, fontSize: 11, fontWeight: 600,
        formatter: (p) => {
          const v = p.data;
          const pct = v / (p.dataIndex === 0 ? totalCount : totalVolume) * 100;
          return pct >= 4 ? `${x.label} ${pct.toFixed(1)}%` : '';
        },
      },
      data: [x.count, x.volume],
    }));
    const opt = {
      ...baseOpts(),
      grid: { left: 110, right: 30, top: 16, bottom: 24, containLabel: true },
      tooltip: {
        ...baseOpts().tooltip,
        trigger: 'item',
        formatter: (p) => {
          const total = p.dataIndex === 0 ? totalCount : totalVolume;
          const pct = (p.value / total * 100).toFixed(2);
          const label = p.dataIndex === 0 ? 'transactions' : 'of volume';
          const display = p.dataIndex === 0 ? fmtCount(p.value) : fmtMoney(p.value);
          return `<div style="font-weight:600;margin-bottom:2px">${p.seriesName} tier</div>
            ${display} <b>(${pct}%)</b> ${label}`;
        },
      },
      legend: {
        ...baseOpts().legend,
        bottom: 0, top: 'auto',
        data: t.map(x => x.label),
      },
      xAxis: { type: 'value', show: false, max: 'dataMax' },
      yAxis: {
        type: 'category',
        data: ['By # transactions', 'By $ volume'],
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: C.text2, fontFamily: FONT, fontSize: 12, fontWeight: 500 },
      },
      series: seriesByTxn,
    };
    c.setOption(opt);
  }

  // Tier mix over time (% normalized stacked area)
  function chartTierMix() {
    const c = mount('chart-tier-mix');
    if (!c) return;
    const palette = ['#312e81', '#4f46e5', '#635bff', '#8b85ff', '#b7b3ff', '#dcd9ff'];
    const opt = {
      ...baseOpts(),
      legend: { ...baseOpts().legend, data: D.tier_mix.series.map(s => s.label) },
      grid: { left: 50, right: 20, top: 30, bottom: 36, containLabel: true },
      xAxis: { ...baseOpts().xAxis, data: D.tier_mix.months.map(fmtMonthLabel) },
      yAxis: {
        ...baseOpts().yAxis,
        max: 100,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: '{value}%' },
      },
      tooltip: {
        ...baseOpts().tooltip,
        valueFormatter: v => Number(v).toFixed(1) + '%',
      },
      series: D.tier_mix.series.map((s, i) => ({
        name: s.label,
        type: 'line',
        stack: 'total',
        smooth: 0.2,
        symbol: 'none',
        lineStyle: { width: 0 },
        areaStyle: { opacity: 0.92, color: palette[i % palette.length] },
        emphasis: { focus: 'series' },
        data: s.values,
      })),
    };
    c.setOption(opt);
  }

  // Effective fee % by tier
  function chartFeePct() {
    const c = mount('chart-fee-pct');
    if (!c) return;
    const t = D.amount_tiers;
    const opt = {
      ...baseOpts(),
      grid: { left: 50, right: 20, top: 24, bottom: 36, containLabel: true },
      xAxis: { ...baseOpts().xAxis, data: t.map(x => x.label) },
      yAxis: {
        ...baseOpts().yAxis,
        axisLabel: { ...baseOpts().yAxis.axisLabel, formatter: '{value}%' },
      },
      tooltip: {
        ...baseOpts().tooltip,
        formatter: p => `<b>${p[0].name} tier</b><br/>Effective fee: ${p[0].value.toFixed(2)}%`,
      },
      series: [{
        type: 'bar',
        barWidth: '50%',
        itemStyle: { color: C.amber, borderRadius: [4, 4, 0, 0] },
        label: {
          show: true, position: 'top', color: C.text, fontFamily: FONT, fontSize: 11, fontWeight: 500,
          formatter: p => p.value.toFixed(2) + '%',
        },
        data: t.map(x => x.fee_pct),
      }],
    };
    c.setOption(opt);
  }

  // ---------- Hero KPIs ----------
  function fillHero() {
    const k = D.kpis;
    document.getElementById('kpi-take-home').textContent = fmtMoney(k.take_home);
    document.getElementById('kpi-take-home-sub').textContent =
      `after $${(k.fees / 1000).toFixed(1)}K fees · $${(k.refunds / 1000).toFixed(1)}K refunds`;
    document.getElementById('kpi-net-rev').textContent = fmtMoney(k.net_revenue);
    document.getElementById('kpi-net-rev-sub').textContent = `${fmtMoney(k.gross)} gross volume`;
    document.getElementById('kpi-users').textContent = fmtCount(k.paying_users);
    document.getElementById('kpi-users-sub').textContent = `${k.new_payers_per_month.toFixed(0)} new / month average`;
    document.getElementById('kpi-success').textContent = k.success_rate.toFixed(1) + '%';
    document.getElementById('kpi-success-sub').textContent =
      `${fmtCount(k.paid_transactions)} paid · ${fmtCount(k.failed_transactions)} failed`;

    document.getElementById('range-label').textContent = D.meta.date_label;
    document.getElementById('hero-sub').textContent =
      `${fmtCount(k.total_transactions)} transactions across ${D.site_breakdown.length} properties · ${D.meta.date_label}`;
  }

  // ---------- Sub-strips ----------
  function fillStrips() {
    const k = D.kpis;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

    // Revenue strip
    set('s-gross', fmtMoney(k.gross));
    set('s-fees', fmtMoney(k.fees));
    set('s-fees-sub', `${k.fees_pct.toFixed(2)}% effective`);
    set('s-refunds', fmtMoney(k.refunds));
    set('s-refunds-sub', `${fmtCount(k.refunded_transactions)} refunded txns`);
    set('s-take-home', fmtMoney(k.take_home));

    // Customers strip
    set('s-arpu', fmtMoney2(k.arpu));
    set('s-repeat', fmtPct(k.repeat_rate, 1));
    set('s-repeat-sub', `${fmtCount(k.repeat_users)} of ${fmtCount(k.paying_users)} users`);
    set('s-new-month', k.new_payers_per_month.toFixed(0));
    set('s-recurring-pmts', fmtCount(k.recurring_payments));
    set('s-recurring-vol', fmtMoney(k.recurring_payments_volume) + ' value');

    // Health strip
    set('s-success', k.success_rate.toFixed(1) + '%');
    set('s-failed', fmtCount(k.failed_transactions));
    set('s-failed-sub', 'declined attempts');
    set('s-refund-count', fmtCount(k.refunded_transactions));
    set('s-refund-amt', fmtMoney(k.refunds) + ' returned');
    set('s-avg-txn', fmtMoney2(k.avg_transaction));

    // Pricing strip
    const tiers = D.amount_tiers;
    const top = tiers.reduce((a, b) => b.count > a.count ? b : a);
    const topShare = top.count / tiers.reduce((a, b) => a + b.count, 0) * 100;
    set('s-top-tier', top.label);
    set('s-top-tier-sub', topShare.toFixed(1) + '% of paid txns');
    set('s-tier-count', tiers.length.toString());
    set('s-tier-count-sub', 'distinct price points');
    set('s-blended', fmtMoney2(k.avg_transaction));
    set('s-blended-sub', 'avg paid charge');
  }

  // ---------- Sticky nav highlight ----------
  function setupNav() {
    const links = document.querySelectorAll('nav.anchors a');
    const sections = Array.from(links).map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    const obs = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          links.forEach(l => l.classList.toggle('active', l.getAttribute('href') === '#' + e.target.id));
        }
      });
    }, { rootMargin: '-30% 0px -60% 0px' });
    sections.forEach(s => obs.observe(s));
  }

  // ---------- Boot ----------
  document.addEventListener('DOMContentLoaded', () => {
    fillHero();
    fillStrips();
    chartMonthlyRevenue();
    chartWaterfall();
    chartSiteBreakdown();
    chartCumulativeUsers();
    chartNewVsRecurring();
    chartTxnPerUser();
    chartCohort();
    chartLtv();
    renderTopCustomers();
    chartSuccessRate();
    chartDeclines();
    chartRefundTiming();
    chartDayHour();
    chartTiers();
    chartTierShare();
    chartTierMix();
    chartFeePct();
    setupNav();
  });
})();
