/* ============================================
   APRENDA LUAU — script.js
   Lógica principal da aplicação
   ============================================ */

'use strict';

// ── ESTADO GLOBAL ──────────────────────────────────────────────
const State = {
  level: null,
  uiChoice: null,
  goal: null,
  currentPhase: 0,
  currentLesson: 0,
  currentStep: 0,   // 0 = conteúdo, 1 = challenge
  lives: 3,
  correctAnswers: 0,
  totalAnswers: 0,
  lessonData: null,
  lessons: [],   // lista de aulas da fase atual
  xp: 0,
  playerLevel: 1,
  streak: 0,
  lastActive: null,
  completedLessons: {},
};

let lessonsDB = null;

// ── SONS ──────────────────────────────────────────────────────
const SFX = {
  ctx: null,
  init() {
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) {}
  },
  play(type) {
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain); gain.connect(this.ctx.destination);
      if (type === 'correct') {
        osc.frequency.setValueAtTime(520, this.ctx.currentTime);
        osc.frequency.setValueAtTime(780, this.ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.4);
        osc.start(); osc.stop(this.ctx.currentTime + 0.4);
      } else if (type === 'wrong') {
        osc.frequency.setValueAtTime(220, this.ctx.currentTime);
        osc.frequency.setValueAtTime(180, this.ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.3);
        osc.type = 'sawtooth';
        osc.start(); osc.stop(this.ctx.currentTime + 0.3);
      } else if (type === 'click') {
        osc.frequency.setValueAtTime(440, this.ctx.currentTime);
        gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.1);
        osc.start(); osc.stop(this.ctx.currentTime + 0.1);
      } else if (type === 'victory') {
        const freqs = [523, 659, 784, 1047];
        freqs.forEach((f, i) => {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.connect(g); g.connect(this.ctx.destination);
          o.frequency.value = f;
          g.gain.setValueAtTime(0, this.ctx.currentTime + i * 0.12);
          g.gain.linearRampToValueAtTime(0.12, this.ctx.currentTime + i * 0.12 + 0.05);
          g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + i * 0.12 + 0.4);
          o.start(this.ctx.currentTime + i * 0.12);
          o.stop(this.ctx.currentTime + i * 0.12 + 0.4);
        });
      }
    } catch(e) {}
  }
};

// ── PARTÍCULAS ────────────────────────────────────────────────
function initParticles() {
  const container = document.getElementById('particles');
  const colors = ['#4FC3F7', '#7C4DFF', '#FF1744', '#00E676'];
  for (let i = 0; i < 28; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 4 + 2;
    const color = colors[Math.floor(Math.random() * colors.length)];
    p.style.cssText = `
      width: ${size}px; height: ${size}px;
      left: ${Math.random() * 100}%;
      background: ${color};
      box-shadow: 0 0 ${size * 2}px ${color};
      animation-duration: ${8 + Math.random() * 12}s;
      animation-delay: ${Math.random() * 10}s;
    `;
    container.appendChild(p);
  }
}

// ── STORAGE ───────────────────────────────────────────────────
const Store = {
  save() {
    const data = {
      xp: State.xp,
      playerLevel: State.playerLevel,
      streak: State.streak,
      lastActive: State.lastActive,
      completedLessons: State.completedLessons,
      goal: State.goal,
      level: State.level,
    };
    localStorage.setItem('luau_progress', JSON.stringify(data));
  },
  load() {
    try {
      const raw = localStorage.getItem('luau_progress');
      if (!raw) return false;
      const data = JSON.parse(raw);
      Object.assign(State, data);
      return true;
    } catch(e) { return false; }
  },
  clear() { localStorage.removeItem('luau_progress'); }
};

// ── TOAST ─────────────────────────────────────────────────────
function showToast(msg, duration = 2500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), duration);
}

// ── STREAK CHECK ──────────────────────────────────────────────
function checkStreak() {
  const today = new Date().toDateString();
  if (!State.lastActive) {
    State.streak = 1;
    State.lastActive = today;
  } else {
    const last = new Date(State.lastActive);
    const now  = new Date(today);
    const diff = Math.floor((now - last) / 86400000);
    if (diff === 1) {
      State.streak += 1;
      showToast(`🔥 Streak ${State.streak} dias! Incrível!`);
    } else if (diff > 1) {
      State.streak = 1;
      showToast('💔 Streak perdido. Vamos recomeçar!');
    }
    State.lastActive = today;
  }
  Store.save();
}

// ── APP CONTROLLER ─────────────────────────────────────────────
const App = {
  // Navega entre telas
  go(id, fromId = null) {
    SFX.play('click');
    const screens = document.querySelectorAll('.screen');
    const target = document.getElementById(id);

    screens.forEach(s => {
      if (s.classList.contains('active')) {
        s.classList.add('exit');
        s.classList.remove('active');
        setTimeout(() => s.classList.remove('exit'), 400);
      }
    });

    setTimeout(() => {
      target.classList.add('active');
    }, 100);
  },

  // Carregar JSON de aulas
  async loadLessons() {
    try {
      const res = await fetch('lessons.json');
      lessonsDB = await res.json();
    } catch(e) {
      console.error('Erro ao carregar lessons.json', e);
      lessonsDB = { studio: { phases: [] }, exploit: { phases: [] } };
    }
  },

  // TELA 1 → 2
  init() {
    const hasSave = Store.load();
    if (hasSave && State.goal) {
      document.getElementById('progress-badge').classList.remove('hidden');
    }
    checkStreak();
    this.updateStats();
  },

  continueProgress() {
    SFX.play('click');
    this.go('screen-map');
    this.buildMap();
  },

  // TELA 2: Nível
  setLevel(lvl) {
    SFX.play('click');
    State.level = lvl;
    if (lvl === 'mestre') {
      this.go('screen-master');
    } else {
      document.getElementById('goal-step-num').textContent = '02 / 03';
      document.getElementById('goal-back-btn').onclick = () => this.go('screen-level');
      this.go('screen-goal');
    }
  },

  // TELA 3: UI choice (mestre)
  setUiChoice(choice) {
    SFX.play('click');
    State.uiChoice = choice;
    document.getElementById('goal-step-num').textContent = '03 / 03';
    document.getElementById('goal-back-btn').onclick = () => this.go('screen-master');
    this.go('screen-goal');
  },

  // TELA 4: Objetivo
  setGoal(goal) {
    SFX.play('click');
    State.goal = goal;
    if (goal === 'exploit') {
      this.go('screen-warning');
    } else {
      this.startLearning();
    }
  },

  // TELA 5: Warning
  toggleWarningBtn() {
    const checked = document.getElementById('warning-check').checked;
    document.getElementById('btn-confirm-warning').disabled = !checked;
  },

  confirmWarning() {
    SFX.play('click');
    this.startLearning();
  },

  // Iniciar aprendizado → mapa
  startLearning() {
    Store.save();
    this.go('screen-map');
    this.buildMap();
  },

  // ── MAPA ──────────────────────────────────────────────────
  updateStats() {
    const xpNeeded = State.playerLevel * 100;
    document.getElementById('stat-xp').textContent = State.xp;
    document.getElementById('stat-streak').textContent = State.streak;
    document.getElementById('stat-level').textContent = State.playerLevel;
    document.getElementById('xp-bar-fill').style.width = `${Math.min((State.xp % xpNeeded) / xpNeeded * 100, 100)}%`;
    document.getElementById('xp-bar-text').textContent = `${State.xp % xpNeeded} / ${xpNeeded} XP`;
  },

  buildMap() {
    if (!lessonsDB) return;
    const path = State.goal === 'exploit' ? 'exploit' : 'studio';
    const data = lessonsDB[path];

    document.getElementById('map-title').textContent =
      `Caminho: ${State.goal === 'exploit' ? 'Exploit 🔓' : 'Roblox Studio 🎮'}`;

    const container = document.getElementById('phases-container');
    container.innerHTML = '';

    const LETTERS = ['A','B','C','D','E','F','G','H'];

    data.phases.forEach((phase, phaseIdx) => {
      const phaseKey = `${path}_p${phase.id}`;
      const completedInPhase = phase.lessons.filter(l =>
        State.completedLessons[`${phaseKey}_${l.id}`]
      ).length;
      const pct = Math.round((completedInPhase / phase.lessons.length) * 100);

      // Phase block
      const block = document.createElement('div');
      block.className = 'phase-block' + (phaseIdx === 0 ? ' open' : '');
      block.innerHTML = `
        <div class="phase-header" onclick="App.togglePhase(this)">
          <span class="phase-icon">${phase.icon}</span>
          <div class="phase-info">
            <div class="phase-title">Fase ${phase.id}: ${phase.title}</div>
            <div class="phase-sub">${completedInPhase}/${phase.lessons.length} aulas · ${pct}% completo</div>
          </div>
          <span class="phase-chevron">›</span>
        </div>
        <div class="phase-progress-mini">
          <div class="phase-progress-mini-fill" style="width:${pct}%"></div>
        </div>
        <div class="phase-lessons"></div>
      `;

      const lessonsDiv = block.querySelector('.phase-lessons');

      // Determinar quais são desbloqueadas
      phase.lessons.forEach((lesson, lessonIdx) => {
        const lKey = `${phaseKey}_${lesson.id}`;
        const isDone = !!State.completedLessons[lKey];

        // Desbloqueado se: primeira aula, ou a anterior está completa
        const isUnlocked = lessonIdx === 0
          || !!State.completedLessons[`${phaseKey}_${phase.lessons[lessonIdx - 1].id}`]
          || isDone;

        const btn = document.createElement('div');
        btn.className = `lesson-btn ${isDone ? 'completed' : ''} ${!isUnlocked ? 'locked' : ''}`;

        const iconState = isDone ? 'done' : (isUnlocked ? 'available' : 'lock');
        const iconContent = isDone ? '✓' : (isUnlocked ? LETTERS[lessonIdx] : '🔒');

        btn.innerHTML = `
          <div class="lb-icon ${iconState}">${iconContent}</div>
          <div class="lb-info">
            <div class="lb-title">${lesson.title}</div>
            <div class="lb-sub">${isDone ? '✓ Completo' : (isUnlocked ? 'Disponível' : 'Bloqueado')}</div>
          </div>
          <div class="lb-xp">${isDone ? '✓' : '+50 XP'}</div>
        `;

        if (isUnlocked) {
          btn.addEventListener('click', () => {
            SFX.play('click');
            this.startLesson(path, phaseIdx, lessonIdx, phaseKey, lesson);
          });
        }

        lessonsDiv.appendChild(btn);
      });

      container.appendChild(block);
    });

    this.updateStats();
  },

  togglePhase(header) {
    const block = header.parentElement;
    block.classList.toggle('open');
  },

  // ── AULA ──────────────────────────────────────────────────
  startLesson(path, phaseIdx, lessonIdx, phaseKey, lesson) {
    State.currentLesson = lessonIdx;
    State.lessonData = lesson;
    State.phaseKey = phaseKey;
    State.lives = 3;
    State.correctAnswers = 0;
    State.totalAnswers = 0;

    // Step 0 = conteúdo, Step 1 = challenge
    State.currentStep = 0;

    this.go('screen-lesson');
    this.renderLessonStep();
  },

  renderLessonStep() {
    const lesson = State.lessonData;
    const content = document.getElementById('lesson-content');
    const progressFill = document.getElementById('lesson-progress-fill');
    const livesEl = document.getElementById('lesson-lives');

    // Atualizar vidas
    livesEl.innerHTML = '❤️'.repeat(State.lives) + '🖤'.repeat(3 - State.lives);

    // Progresso
    const progress = State.currentStep === 0 ? 30 : 60;
    progressFill.style.width = progress + '%';

    if (State.currentStep === 0) {
      // ── TELA DE CONTEÚDO
      content.innerHTML = '';

      // Card de explicação
      const card = document.createElement('div');
      card.className = 'lesson-card';
      card.innerHTML = `
        <div class="lesson-card-header">
          <span class="lesson-tag">TEORIA</span>
          <strong style="font-size:1rem">${lesson.title}</strong>
        </div>
        <div class="lesson-card-body">${lesson.content}</div>
      `;
      content.appendChild(card);

      // Code block
      if (lesson.code) {
        const codeBlock = document.createElement('div');
        codeBlock.className = 'code-block';
        const highlighted = this.highlightLua(lesson.code);
        codeBlock.innerHTML = `
          <div class="code-block-header">
            <span class="code-lang">LUAU</span>
            <button class="btn-copy" onclick="App.copyCode(this)">Copiar</button>
          </div>
          <pre>${highlighted}</pre>
        `;
        codeBlock.querySelector('pre').dataset.raw = lesson.code;
        content.appendChild(codeBlock);
      }

      // Botão próximo
      const btn = document.createElement('button');
      btn.className = 'btn-next';
      btn.textContent = lesson.challenge ? '→ RESPONDER DESAFIO' : '→ PRÓXIMA AULA';
      btn.addEventListener('click', () => {
        SFX.play('click');
        if (lesson.challenge) {
          State.currentStep = 1;
          this.renderLessonStep();
        } else {
          this.completeLesson();
        }
      });
      content.appendChild(btn);

    } else {
      // ── TELA DE DESAFIO
      content.innerHTML = '';
      progressFill.style.width = '70%';

      const ch = lesson.challenge;
      const card = document.createElement('div');
      card.className = 'challenge-card';

      let challengeHTML = `
        <div class="challenge-label">⚡ DESAFIO</div>
        <div class="challenge-question">${ch.question}</div>
      `;

      if (ch.type === 'multiple') {
        const letters = ['A','B','C','D'];
        challengeHTML += `<div class="choices-list" id="choices-list">`;
        ch.options.forEach((opt, i) => {
          challengeHTML += `
            <div class="choice-opt" data-idx="${i}" onclick="App.answerMultiple(this, ${i})">
              <span class="choice-letter">${letters[i]}</span>
              <span>${opt}</span>
            </div>
          `;
        });
        challengeHTML += `</div>`;
      } else if (ch.type === 'fill') {
        challengeHTML += `
          <div class="fill-input-wrap">
            <input class="fill-input" id="fill-input" type="text"
              placeholder="Digite a resposta..." autocomplete="off" autocorrect="off" spellcheck="false"
              onkeydown="if(event.key==='Enter') App.answerFill()" />
            <button class="btn-check" onclick="App.answerFill()">✓</button>
          </div>
        `;
      } else if (ch.type === 'fix') {
        challengeHTML += `
          <div class="fix-hint">Corrija o trecho destacado:</div>
          <div class="fix-broken">${this.highlightLua(ch.broken)}</div>
          <div class="fill-input-wrap">
            <input class="fill-input" id="fill-input" type="text"
              placeholder="Sua correção..." autocomplete="off" autocorrect="off" spellcheck="false"
              onkeydown="if(event.key==='Enter') App.answerFill()" />
            <button class="btn-check" onclick="App.answerFill()">✓</button>
          </div>
        `;
      }

      card.innerHTML = challengeHTML;
      content.appendChild(card);
    }
  },

  // ── RESPOSTAS ─────────────────────────────────────────────
  answerMultiple(el, idx) {
    const ch = State.lessonData.challenge;
    const opts = document.querySelectorAll('.choice-opt');

    opts.forEach(o => o.classList.add('disabled'));

    State.totalAnswers++;

    if (idx === ch.answer) {
      State.correctAnswers++;
      el.classList.add('correct');
      SFX.play('correct');
      this.showExplanation(true, ch.explanation);
    } else {
      el.classList.add('wrong');
      opts[ch.answer].classList.add('correct');
      SFX.play('wrong');
      this.loseLife();
      this.showExplanation(false, ch.explanation);
    }
  },

  answerFill() {
    const input = document.getElementById('fill-input');
    if (!input) return;
    const ch = State.lessonData.challenge;
    const val = input.value.trim();
    if (!val) return;

    input.disabled = true;
    document.querySelector('.btn-check').disabled = true;
    State.totalAnswers++;

    // Case-insensitive, ignorar espaços extras
    const normalize = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
    if (normalize(val) === normalize(ch.answer)) {
      State.correctAnswers++;
      input.classList.add('correct');
      SFX.play('correct');
      this.showExplanation(true, ch.explanation);
    } else {
      input.classList.add('wrong');
      SFX.play('wrong');
      this.loseLife();
      this.showExplanation(false, `Resposta correta: <strong>${ch.explanation}</strong>`);
    }
  },

  loseLife() {
    State.lives = Math.max(0, State.lives - 1);
    const livesEl = document.getElementById('lesson-lives');
    livesEl.innerHTML = '❤️'.repeat(State.lives) + '🖤'.repeat(3 - State.lives);
    // Shake animation
    livesEl.style.animation = 'none';
    livesEl.offsetHeight;
    livesEl.style.animation = '';
  },

  showExplanation(correct, text) {
    const ch = State.lessonData.challenge;
    const card = document.querySelector('.challenge-card');

    // Remover explicação anterior
    const old = card.querySelector('.explanation');
    if (old) old.remove();
    const oldBtn = card.querySelector('.btn-next');
    if (oldBtn) oldBtn.remove();

    const expl = document.createElement('div');
    expl.className = `explanation ${correct ? 'success' : 'error'}`;
    expl.innerHTML = `
      <span class="expl-icon">${correct ? '✅' : '❌'}</span>
      ${text}
    `;
    card.appendChild(expl);

    // Botão avançar
    const btn = document.createElement('button');
    btn.className = 'btn-next';
    btn.style.marginTop = '14px';
    btn.textContent = '→ CONTINUAR';
    btn.addEventListener('click', () => {
      SFX.play('click');
      this.completeLesson();
    });
    card.appendChild(btn);

    document.getElementById('lesson-progress-fill').style.width = '100%';
  },

  completeLesson() {
    const lKey = `${State.phaseKey}_${State.lessonData.id}`;
    if (!State.completedLessons[lKey]) {
      State.completedLessons[lKey] = true;
      State.xp += 50;

      // Level up
      const needed = State.playerLevel * 100;
      if (State.xp >= State.playerLevel * needed) {
        State.playerLevel++;
        showToast(`🏆 LEVEL UP! Você é nível ${State.playerLevel}!`);
      }
    }

    const accuracy = State.totalAnswers > 0
      ? Math.round((State.correctAnswers / State.totalAnswers) * 100)
      : 100;

    // Tela de vitória
    document.getElementById('victory-xp').textContent = '+50 XP';
    document.getElementById('v-correct').textContent = State.correctAnswers;
    document.getElementById('v-accuracy').textContent = accuracy + '%';

    Store.save();
    SFX.play('victory');
    this.go('screen-victory');

    // Rebuild map
    setTimeout(() => this.buildMap(), 500);
  },

  // ── COPY CODE ──────────────────────────────────────────────
  copyCode(btn) {
    const pre = btn.closest('.code-block').querySelector('pre');
    const text = pre.dataset.raw || pre.textContent;
    navigator.clipboard.writeText(text).then(() => {
      btn.textContent = 'Copiado!';
      setTimeout(() => btn.textContent = 'Copiar', 2000);
    });
  },

  // ── SYNTAX HIGHLIGHT (simples, sem lib externa) ────────────
  highlightLua(code) {
    const escaped = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    return escaped
      // Comentários
      .replace(/(--[^\n]*)/g, '<span class="c">$1</span>')
      // Strings
      .replace(/"([^"]*)"/g, '<span class="s">"$1"</span>')
      // Keywords
      .replace(/\b(local|function|end|if|then|else|elseif|for|while|do|return|and|or|not|nil|true|false|in|pairs|ipairs|repeat|until|break|continue)\b/g,
        '<span class="kw">$1</span>')
      // Built-ins / Roblox
      .replace(/\b(print|require|wait|task\.wait|game|workspace|script|Instance|Color3|UDim2|CFrame|Vector3|math|table|string|type|tostring|tonumber|pcall|xpcall|error|warn|tick|os|coroutine|spawn|delay)\b/g,
        '<span class="fn">$1</span>')
      // Numbers
      .replace(/\b(\d+\.?\d*)\b/g, '<span class="num">$1</span>');
  },
};

// ── INIT ──────────────────────────────────────────────────────
(async function() {
  initParticles();
  SFX.init();
  await App.loadLessons();
  App.init();

  // Inicializar sons com clique (autoplay policy)
  document.addEventListener('click', () => {
    if (SFX.ctx && SFX.ctx.state === 'suspended') SFX.ctx.resume();
  }, { once: true });

  // Botão de back na tela goal
  document.getElementById('goal-back-btn').onclick = () => App.go('screen-level');
})();
