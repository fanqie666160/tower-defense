/* 程序化音效 — Web Audio，零外部文件
 * T24 拟真升级：
 *   - 卷积混响总线（程序生成脉冲响应，无外部 wav）
 *   - 六把武器多层拟真合成（瞬态爆裂 + 中频主体 + 低频冲击 + 尾音 + 机械声）
 *   - 脚步声 SFX.footstep(surface, running)
 *   - 背景音乐 window.BGM（menu / combat 两套，lookahead 调度，ducking）
 * 保留全部旧接口与 SFX.log 验收日志，main.js 调用方式不变。
 */
(function () {
  let ctx = null, master = null;
  let sfxBus = null, musicBus = null, reverb = null, reverbSend = null;
  let userMusic = null;                              // S1：用户音乐音量节点（musicBus → userMusic → master）
                                                     // duck() 只动 musicBus.gain，不与用户音量打架
  let wantMaster = null, wantMusic = null;           // AudioContext 未建前的暂存（ensure 时补生效）
  let lastHit = 0, lastKill = 0, lastStep = 0;      // 限流时间戳
  const callLog = [];
  function log(name, id, stage) {
    callLog.push({ n: name, id: id || '', s: stage || '', t: +performance.now().toFixed(1) });
    if (callLog.length > 240) callLog.shift();
  }

  // 程序生成的混响脉冲响应：衰减白噪声，零外部文件、盘符无关
  function makeImpulse(dur, decay) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * dur);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  function ensure() {
    if (ctx) return ctx;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.30;
      master.connect(ctx.destination);

      sfxBus = ctx.createGain(); sfxBus.gain.value = 1.0; sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.85;
      userMusic = ctx.createGain();                   // S1：用户音乐音量独立成节点
      musicBus.disconnect();
      musicBus.connect(userMusic); userMusic.connect(master);

      reverb = ctx.createConvolver();
      reverb.buffer = makeImpulse(1.15, 2.8);
      reverbSend = ctx.createGain(); reverbSend.gain.value = 0.75;
      reverbSend.connect(reverb); reverb.connect(master);
      applyPending();                                 // S1：把 AudioContext 建立前的音量设置补生效
    } catch (e) { ctx = null; }
    return ctx;
  }

  // ---------- S1：设置面板音量接口 ----------
  // 百分比 0-100 → 增益。上限读 CFG.settings（config.js 先于本文件加载）。
  function settingsCfg() { return (window.CFG && window.CFG.settings) || null; }
  function applyPending() {
    if (!ctx) return;
    if (wantMaster != null && master) master.gain.value = wantMaster;
    if (wantMusic != null && userMusic) userMusic.gain.value = wantMusic;
  }
  function setMaster(pct) {
    const cfg = settingsCfg();
    const gmax = (cfg && cfg.volume && cfg.volume.gainMax) || 0.75;
    const g = Math.max(0, Math.min(100, Number(pct) || 0)) / 100 * gmax;
    wantMaster = g;
    if (master) master.gain.value = g;
    return g;
  }
  function setMusicVolume(pct) {
    const cfg = settingsCfg();
    const gmax = (cfg && cfg.musicVol && cfg.musicVol.gainMax) || 0.85;
    const g = Math.max(0, Math.min(100, Number(pct) || 0)) / 100 * gmax;
    wantMusic = g;
    if (userMusic) userMusic.gain.value = g;
    return g;
  }

  // ---------- 底层原语 ----------
  // 旧签名保留（main.js / 旧验收脚本依赖）
  function tone(freq, dur, type, vol, slideTo, when) {
    if (!ensure()) return;
    const t = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol == null ? 0.3 : vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(sfxBus);
    osc.start(t); osc.stop(t + dur + 0.01);
  }
  function noise(dur, vol, filterFreq, when, filterType) {
    if (!ensure()) return;
    const t = ctx.currentTime + (when || 0);
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType || 'lowpass'; filt.frequency.value = filterFreq || 2000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol == null ? 0.25 : vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(sfxBus);
    src.start(t); src.stop(t + dur + 0.01);
  }

  // 新原语：可指定滤波类型 / Q / 混响送出 / 目标总线 的噪声层
  function band(o) {
    if (!ensure()) return;
    const t = ctx.currentTime + (o.when || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * o.dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = o.type || 'bandpass';
    filt.frequency.setValueAtTime(o.f0 || 1000, t);
    if (o.f1) filt.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1), t + o.dur);
    filt.Q.value = o.q == null ? 1 : o.q;
    const g = ctx.createGain();
    const peak = o.vol == null ? 0.2 : o.vol;
    const atk = o.atk == null ? 0.002 : o.atk;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(filt); filt.connect(g);
    g.connect(o.bus || sfxBus);
    if (o.send) { const s = ctx.createGain(); s.gain.value = o.send; g.connect(s); s.connect(reverbSend); }
    src.start(t); src.stop(t + o.dur + 0.02);
  }
  // 低频冲击：正弦快速下滑，给"打实了"的重量
  function thump(f0, f1, dur, vol, when, bus) {
    if (!ensure()) return;
    const t = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(bus || sfxBus);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  // 金属撞击：多个不谐和正弦叠加 + 短噪声，做"铿/咔"的机械质感
  function metal(freqs, dur, vol, when, send) {
    if (!ensure()) return;
    const t = ctx.currentTime + (when || 0);
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(f, t);
      const a = vol * (1 - i * 0.16);
      g.gain.setValueAtTime(a, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (1 - i * 0.12));
      osc.connect(g); g.connect(sfxBus);
      if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(reverbSend); }
      osc.start(t); osc.stop(t + dur + 0.02);
    });
  }

  // ducking：开枪/爆炸瞬间压低背景乐，让武器声"站"在最前面
  let duckT = 0;
  function duck(amount, hold) {
    if (!ensure() || !musicBus) return;
    const t = ctx.currentTime;
    const base = 0.85;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(musicBus.gain.value, t);
    musicBus.gain.linearRampToValueAtTime(base * (amount == null ? 0.28 : amount), t + 0.012);
    musicBus.gain.linearRampToValueAtTime(base, t + (hold || 0.22));
    duckT = t;
  }

  window.SFX = {
    log: callLog,
    clearLog() { callLog.length = 0; },
    resume() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },

    // ===== S1：设置面板音量接口（百分比 0-100；AudioContext 未建时暂存，ensure 后补生效） =====
    setMaster(pct) { return setMaster(pct); },
    getMasterGain() { return master ? master.gain.value : (wantMaster != null ? wantMaster : null); },
    getMusicGain() { return userMusic ? userMusic.gain.value : (wantMusic != null ? wantMusic : null); },

    // ===== 六把武器：多层拟真开火声 =====
    shoot(id) {
      log('shoot', id);
      const p = 1 + (Math.random() * 0.08 - 0.04);           // 每发 ±4% 音高差，避免机械重复
      if (id === 'shortbow') {
        // 弓：弦振 twang（带颤音下滑）+ 箭矢破空 whoosh + 木质弓身 knock
        if (!ensure()) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator(); const g = ctx.createGain();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(320 * p, t);
        osc.frequency.exponentialRampToValueAtTime(150 * p, t + 0.13);
        g.gain.setValueAtTime(0.20, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        osc.connect(g); g.connect(sfxBus);
        const s = ctx.createGain(); s.gain.value = 0.3; g.connect(s); s.connect(reverbSend);
        osc.start(t); osc.stop(t + 0.16);
        band({ dur: 0.09, vol: 0.16, f0: 900, f1: 3200, q: 0.8, send: 0.15 });   // 破空扫频
        band({ dur: 0.03, vol: 0.10, type: 'lowpass', f0: 420, atk: 0.001 });      // 弓身闷响
      } else if (id === 'staff') {
        // 法杖：能量上扫 + 释放爆裂 + 水晶谐波尾音（走混响）
        if (!ensure()) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator(); const g = ctx.createGain();
        osc.type = 'sine'; osc.frequency.setValueAtTime(180 * p, t);
        osc.frequency.exponentialRampToValueAtTime(880 * p, t + 0.16);
        g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
        osc.connect(g); g.connect(sfxBus); osc.start(t); osc.stop(t + 0.2);
        band({ dur: 0.12, vol: 0.14, f0: 2600, f1: 700, q: 0.7, send: 0.5 });
        metal([1046, 1568, 2093], 0.28, 0.07, 0.03, 0.55);                        // 水晶尾音
      } else if (id === 'longsword') {
        // 长剑：宽频破空 whoosh（上升再衰减）+ 金属嗡鸣 + 混响
        band({ dur: 0.16, vol: 0.20, f0: 400, f1: 2600, q: 0.6, send: 0.25 });
        band({ dur: 0.09, vol: 0.12, f0: 3000, f1: 900, q: 1.2, when: 0.05, send: 0.3 });
        metal([520, 780, 1170], 0.22, 0.10, 0.02, 0.4);
      } else if (id === 'dagger') {
        // 匕首：高频短促破空 + 尖细金属，几乎没有低频
        band({ dur: 0.07, vol: 0.18, type: 'highpass', f0: 4200, q: 0.7, send: 0.2 });
        metal([1320, 1980, 2640], 0.12, 0.08, 0, 0.25);
      } else if (id === 'chainsaw') {
        // 链锯：引擎锯齿波抖动 + 链条摩擦带通噪声 + 不规则冲击
        if (!ensure()) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator(); const g = ctx.createGain();
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(96 * p, t);
        osc.frequency.linearRampToValueAtTime(112 * p, t + 0.05);
        osc.frequency.linearRampToValueAtTime(88 * p, t + 0.11);
        g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        osc.connect(g); g.connect(sfxBus); osc.start(t); osc.stop(t + 0.13);
        band({ dur: 0.12, vol: 0.11, f0: 1400, f1: 1900, q: 2.0 });
        band({ dur: 0.02, vol: 0.07, type: 'highpass', f0: 3000, when: 0.06 });
      } else {
        // 步枪：瞬态爆裂 crack + 中频 body + 低频冲击 + 空间尾音 + 枪机 click
        band({ dur: 0.012, vol: 0.42, type: 'highpass', f0: 2600, q: 0.7, atk: 0.0008 });  // 枪口爆裂
        band({ dur: 0.075, vol: 0.30, f0: 1500 * p, f1: 420 * p, q: 0.9, send: 0.35 });    // 中频主体
        thump(165 * p, 52 * p, 0.12, 0.42);                                                  // 低频冲击
        band({ dur: 0.26, vol: 0.10, type: 'lowpass', f0: 700, when: 0.015, send: 0.8 });    // 远处尾音
        metal([2400, 3300], 0.035, 0.07, 0.075, 0.15);                                       // 枪机回膛
      }
      duck();
    },

    // 蓄力分段声（保留）
    draw(id, step) {
      log('draw', id, String(+(step || 0).toFixed(2)));
      const k = Math.max(0, Math.min(1, step || 0));
      if (id === 'shortbow') {
        tone(160 + k * 200, 0.07, 'sawtooth', 0.045 + k * 0.025, 130 + k * 170);
        noise(0.05, 0.04 + k * 0.025, 1100);
      } else {
        tone(120 + k * 170, 0.12, 'sine', 0.055 + k * 0.025, 150 + k * 200);
        tone(470 + k * 300, 0.07, 'triangle', 0.030, 520 + k * 340);
      }
    },
    drawFull(id) {
      log('drawFull', id);
      if (id === 'shortbow') {
        tone(1046, 0.10, 'sine', 0.14, 1568);
        tone(1568, 0.14, 'sine', 0.08, 2093, 0.04);
      } else {
        [523, 784, 1046].forEach((f, i) => tone(f, 0.16, 'sine', 0.10, f * 1.25, i * 0.045));
      }
    },

    // 命中：按武器族分派的拟真击打，连击升调保留
    hit(step, id) {
      const now = performance.now();
      if (now - lastHit < 30) { duck(0.5, 0.10); return; }
      lastHit = now;
      log('hit', id, String(step || 1));
      const k = Math.pow(1.06, Math.max(0, Math.min(8, (step || 1) - 1)));
      if (id === 'bow') {
        tone(210 * k, 0.085, 'sine', 0.26, 120 * k);
        tone(90 * k, 0.10, 'sine', 0.20, 58 * k);
        band({ dur: 0.05, vol: 0.10, type: 'lowpass', f0: 900 });
      } else if (id === 'staff') {
        tone(520 * k, 0.09, 'triangle', 0.20, 760 * k);
        tone(1040 * k, 0.05, 'sine', 0.09, 1400 * k);
        band({ dur: 0.05, vol: 0.08, f0: 3000, send: 0.3 });
      } else if (id === 'sword') {
        metal([880 * k, 1320 * k], 0.14, 0.13, 0, 0.35);       // 剑砍金属的"锵"
        band({ dur: 0.06, vol: 0.13, type: 'highpass', f0: 3800 });
        tone(150 * k, 0.06, 'sine', 0.12, 90 * k);
      } else if (id === 'dagger') {
        metal([1200 * k, 1800 * k], 0.09, 0.11, 0, 0.25);
        band({ dur: 0.045, vol: 0.11, type: 'highpass', f0: 5000 });
        tone(150 * k, 0.05, 'sine', 0.12, 90 * k);
      } else if (id === 'saw') {
        tone(140 * k, 0.07, 'sawtooth', 0.16, 110 * k);
        tone(90 * k, 0.10, 'sawtooth', 0.09, 70 * k);
        band({ dur: 0.05, vol: 0.13, f0: 1800 });
      } else {
        tone(440 * k, 0.055, 'triangle', 0.23, 380 * k);
        tone(880 * k, 0.030, 'sine', 0.10, 760 * k);
        tone(110 * k, 0.045, 'sine', 0.16, 70 * k);
        band({ dur: 0.03, vol: 0.07, f0: 1600 });
      }
      duck(0.45, 0.12);
    },

    // 击杀：低频冲击 + 短混响反射，和命中明显区分
    kill() {
      const now = performance.now();
      if (now - lastKill < 40) return;
      lastKill = now;
      log('kill');
      thump(96, 38, 0.22, 0.30);
      thump(64, 28, 0.32, 0.22, 0.02);
      band({ dur: 0.20, vol: 0.14, type: 'lowpass', f0: 700, send: 0.6 });
      metal([180, 260, 400], 0.16, 0.07, 0.09, 0.4);
      duck(0.35, 0.25);
    },

    // ===== 脚步声：surface 默认 stone，running 跑步更重更快 =====
    footstep(surface, running) {
      const now = performance.now();
      const minGap = running ? 130 : 190;
      if (now - lastStep < minGap) return;
      lastStep = now;
      log('footstep', surface || 'stone', running ? 'run' : 'walk');
      const p = 0.92 + Math.random() * 0.16;                 // 每一步音量/音高微差
      const vol = (running ? 0.11 : 0.075) * p;
      if (surface === 'metal') {
        band({ dur: 0.05, vol: vol * 1.1, f0: 2200 * p, q: 1.4, send: 0.25 });
        metal([320 * p, 480 * p], 0.09, vol * 0.7, 0.005, 0.3);
      } else if (surface === 'wood') {
        band({ dur: 0.06, vol: vol, type: 'lowpass', f0: 700 * p });
        thump(120 * p, 70 * p, 0.05, vol * 0.9);
      } else if (surface === 'grass') {
        band({ dur: 0.09, vol: vol * 0.9, type: 'highpass', f0: 2400 * p, q: 0.5 });
      } else {
        // stone：短促鞋底摩擦 + 轻低频
        band({ dur: 0.055, vol: vol, f0: 1200 * p, q: 0.8 });
        band({ dur: 0.035, vol: vol * 0.55, type: 'highpass', f0: 3600 * p });
        thump(95 * p, 60 * p, 0.04, vol * 0.7);
      }
    },

    build() { tone(320, 0.10, 'triangle', 0.25, 640); setTimeout(() => tone(640, 0.14, 'sine', 0.20, 880), 90); },
    deny() { tone(160, 0.18, 'square', 0.22, 100); },
    hurt() { tone(90, 0.22, 'sawtooth', 0.28, 45); band({ dur: 0.18, vol: 0.18, type: 'lowpass', f0: 600 }); },

    reload() { band({ dur: 0.035, vol: 0.15, f0: 2400 }); tone(320, 0.055, 'square', 0.14, 210); },
    reloadIn() { tone(180, 0.06, 'square', 0.17, 260); band({ dur: 0.045, vol: 0.13, f0: 1800 }); },
    bolt() { metal([620, 930], 0.06, 0.15); band({ dur: 0.035, vol: 0.13, f0: 3200 });
             setTimeout(() => metal([340, 510], 0.07, 0.14), 55); },
    reloadDone() { tone(520, 0.05, 'triangle', 0.13, 660); },

    // T24：检视动作的"翻手"声——布料摩擦 + 一声轻金属/器物音，按武器族分派
    inspectFor(id) {
      log('inspectFor', id);
      const fam = (id === 'staff') ? 'arcane' : (id === 'shortbow') ? 'arrow'
        : (id === 'chainsaw' || id === 'longsword') ? 'whet' : 'metal';
      if (fam === 'arcane') {
        band({ dur: 0.16, vol: 0.08, type: 'lowpass', f0: 700 });
        tone(880, 0.22, 'sine', 0.09, 1170, 0.10);            // 水晶轻鸣
      } else if (fam === 'arrow') {
        band({ dur: 0.14, vol: 0.09, type: 'highpass', f0: 2000 });
        tone(240, 0.08, 'triangle', 0.08, 180, 0.06);         // 弦的闷响
      } else if (fam === 'whet') {
        metal([340, 510], 0.08, 0.10);                        // 刃器轻碰
        band({ dur: 0.12, vol: 0.07, f0: 1500 });
      } else {
        band({ dur: 0.13, vol: 0.10, f0: 900 });              // 布料+机件摩擦
        setTimeout(() => metal([620, 930], 0.05, 0.09), 70);  // 金属件轻响
      }
    },

    // 换弹四段按武器族分派（保留族语言，金属段用拟真 metal 增强）
    reloadFor(id, stage) {
      log('reloadFor', id, stage);
      const CFG = window.CFG;
      const fam = (CFG && CFG.juice && CFG.juice.reloadTone && CFG.juice.reloadTone[id]) || 'metal';
      if (fam === 'arrow') {
        if (stage === 'out') { band({ dur: 0.11, vol: 0.17, type: 'highpass', f0: 2400 }); tone(250, 0.07, 'triangle', 0.11, 150); }
        else if (stage === 'in') { tone(540, 0.055, 'square', 0.15, 300); band({ dur: 0.045, vol: 0.12, f0: 2200 }); tone(180, 0.10, 'sine', 0.12, 260, 0.055); }
        else if (stage === 'bolt') { tone(320, 0.09, 'sawtooth', 0.10, 520); band({ dur: 0.05, vol: 0.09, f0: 1800 }); }
        else if (stage === 'done') { tone(880, 0.09, 'sine', 0.15, 1320); }
        else if (stage === 'topup') { band({ dur: 0.07, vol: 0.10, type: 'highpass', f0: 2800 }); tone(620, 0.05, 'triangle', 0.09, 380); }
      } else if (fam === 'arcane') {
        if (stage === 'out') { tone(150, 0.18, 'sine', 0.15, 88); band({ dur: 0.10, vol: 0.06, type: 'lowpass', f0: 900 }); }
        else if (stage === 'in') { tone(320, 0.18, 'sine', 0.14, 660); tone(640, 0.10, 'triangle', 0.08, 980, 0.06); }
        else if (stage === 'bolt') { tone(600, 0.20, 'triangle', 0.11, 1200); band({ dur: 0.09, vol: 0.07, f0: 2600 }); }
        else if (stage === 'done') { [523, 784, 1046].forEach((f, i) => tone(f, 0.11, 'sine', 0.11, f * 1.2, i * 0.045)); }
        else if (stage === 'topup') { tone(200, 0.10, 'sine', 0.09, 420); tone(640, 0.06, 'triangle', 0.05, 880, 0.04); }
      } else if (fam === 'whet') {
        if (stage === 'out') { band({ dur: 0.20, vol: 0.14, type: 'bandpass', f0: 1700, q: 0.7, send: 0.2 }); tone(230, 0.14, 'sawtooth', 0.08, 180); }
        else if (stage === 'in') { metal([420, 630], 0.08, 0.13); band({ dur: 0.05, vol: 0.11, f0: 2400 }); }
        else if (stage === 'bolt') { band({ dur: 0.07, vol: 0.13, type: 'highpass', f0: 4200 }); metal([1180, 1770], 0.09, 0.10, 0, 0.3); }
        else if (stage === 'done') { tone(700, 0.08, 'triangle', 0.13, 980); }
      } else if (fam === 'engine') {
        if (stage === 'out') { tone(88, 0.20, 'sawtooth', 0.16, 55); band({ dur: 0.09, vol: 0.08, type: 'lowpass', f0: 1000 }); }
        else if (stage === 'in') { tone(120, 0.14, 'sawtooth', 0.14, 190); band({ dur: 0.08, vol: 0.09, f0: 1300 }); }
        else if (stage === 'bolt') { tone(210, 0.12, 'square', 0.11, 340); }
        else if (stage === 'done') { tone(160, 0.18, 'sawtooth', 0.14, 92); }
      } else {
        // 金属弹匣四段：拟真金属撞击
        if (stage === 'out') { band({ dur: 0.045, vol: 0.20, f0: 2400 }); metal([320, 480], 0.09, 0.19); band({ dur: 0.05, vol: 0.11, f0: 1600, when: 0.10, send: 0.2 }); }
        else if (stage === 'in') { tone(180, 0.07, 'square', 0.22, 260); band({ dur: 0.06, vol: 0.18, f0: 1800 }); thump(140, 90, 0.06, 0.13, 0.045); }
        else if (stage === 'bolt') { metal([620, 930], 0.07, 0.19); band({ dur: 0.045, vol: 0.17, f0: 3200 }); metal([340, 510], 0.07, 0.16, 0.055); }
        else if (stage === 'done') { metal([560, 840], 0.08, 0.17); }
      }
    },

    wave() { tone(300, 0.5, 'sawtooth', 0.20, 600); setTimeout(() => tone(450, 0.4, 'sawtooth', 0.18, 750), 200); },
    upgrade() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'sine', 0.20), i * 70)); },
    soul() { tone(500, 0.8, 'sine', 0.22, 120); },
    revive() { [200, 400, 800].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.22), i * 120)); },
    ult() { thump(90, 20, 0.8, 0.35); band({ dur: 0.7, vol: 0.28, f0: 1800, q: 0.5, send: 0.6 }); duck(0.2, 0.8); },
    boom() { band({ dur: 0.35, vol: 0.32, type: 'lowpass', f0: 800, send: 0.7 }); thump(115, 34, 0.35, 0.25); duck(0.25, 0.4); },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.22), i * 150)); },
    lose() { [400, 330, 260, 180].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'sawtooth', 0.22), i * 180)); },

    // P5 协同处决专属音：金属合鸣（双音阶上行）+ 低频冲击，跟 ult/boom 都不重样
    execute() {
      metal([660, 990, 1320], 0.30, 0.16, 0, 0.55);
      [440, 587, 880].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.20), i * 60));
      thump(130, 40, 0.3, 0.30);
      duck(0.2, 0.5);
    }
  };

  // ===== 背景音乐：lookahead 调度，menu / combat 两套，零外部文件 =====
  // 采用小调音阶的分解和弦 + 低音脉冲，combat 加鼓点；全部走 musicBus，可被 duck 压低。
  const BGM = {
    // S1：设置面板音乐音量（走独立 userMusic 节点，与 duck() 互不干扰）
    setVolume(pct) { return setMusicVolume(pct); },
    getVolume() { return userMusic ? userMusic.gain.value : (wantMusic != null ? wantMusic : null); },

    mode: null, playing: false, timer: null, nextTime: 0, step: 0, tempo: 0.30,
    PATTERNS: {
      menu:   { bpm: 100, bass: [110, 110, 146.83, 110], lead: [220, 261.63, 329.63, 261.63, 293.66, 220, 196, 220], drum: 0 },
      combat: { bpm: 132, bass: [82.41, 82.41, 98, 73.42], lead: [329.63, 0, 392, 329.63, 293.66, 0, 261.63, 293.66], drum: 1 }
    },
    start(mode) {
      if (!ensure()) return;
      this.mode = mode || 'combat';
      if (this.playing && this._startedMode === this.mode) return;
      this._startedMode = this.mode;
      this.playing = true; this.step = 0;
      this.tempo = 60 / (this.PATTERNS[this.mode].bpm * 2);  // 八分音符
      this.nextTime = ctx.currentTime + 0.06;
      if (this.timer) clearInterval(this.timer);
      this.timer = setInterval(() => this._tick(), 25);
      log('bgm', this.mode, 'start');
    },
    stop() {
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      this.playing = false; this._startedMode = null;
      if (ctx && musicBus) musicBus.gain.setValueAtTime(0.85, ctx.currentTime);
      log('bgm', this.mode || '', 'stop');
    },
    setMode(mode) { if (!this.playing) this.start(mode); else if (mode !== this.mode) this.start(mode); },
    pause() { if (this.timer) { clearInterval(this.timer); this.timer = null; } log('bgm', this.mode || '', 'pause'); },
    resume() { if (!this.playing) return; this.nextTime = ctx.currentTime + 0.06; if (!this.timer) this.timer = setInterval(() => this._tick(), 25); },
    _note(freq, dur, type, vol, when, send) {
      const t = when;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = type || 'triangle'; osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(musicBus);
      if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(reverbSend); }
      osc.start(t); osc.stop(t + dur + 0.02);
    },
    _kick(t) { thump(120, 45, 0.16, 0.09, t - ctx.currentTime, musicBus); },
    _hat(t) {
      const len = Math.floor(ctx.sampleRate * 0.03);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.035, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      src.connect(f); f.connect(g); g.connect(musicBus); src.start(t); src.stop(t + 0.04);
    },
    _tick() {
      if (!this.playing || !ctx) return;
      const pat = this.PATTERNS[this.mode];
      while (this.nextTime < ctx.currentTime + 0.12) {
        const s = this.step % 8;
        const bar = Math.floor(this.step / 8) % 4;
        const bass = pat.bass[bar];
        // 低音：每小节头 + 第 5 个八分音符
        if (s === 0 || s === 4) this._note(bass, this.tempo * 3.4, 'sine', this.mode === 'combat' ? 0.11 : 0.08, this.nextTime);
        // 旋律分解
        const lead = pat.lead[s];
        if (lead) this._note(lead, this.tempo * 1.6, 'triangle', this.mode === 'combat' ? 0.055 : 0.045, this.nextTime, 0.25);
        // 鼓点
        if (pat.drum) {
          if (s === 0 || s === 4) this._kick(this.nextTime);
          if (s % 2 === 1) this._hat(this.nextTime);
        }
        this.nextTime += this.tempo;
        this.step++;
      }
    }
  };
  window.BGM = BGM;
})();
