/**
 * M L L — Language-Agnostic Lesson Engine
 *
 * Kisi bhi language ke JSON lesson ko chalata hai:
 * 1. listen_see (dekho + suno)
 * 2. recall (choose MCQ / type answer)
 * 3. build (akshar ya shabd jodna)
 * 4. speak (suno + khud bolo + self-rating)
 *
 * Accuracy track karta hai (speed par koi reward nahi).
 */

export function speakText(text, langCode, onStatus) {
  if (!('speechSynthesis' in window)) {
    if (onStatus) onStatus('Is browser mein TTS voice support nahi mila.');
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = langCode;

  const voices = window.speechSynthesis.getVoices();
  const baseLang = langCode.split('-')[0].toLowerCase();
  const matchingVoice = voices.find((v) =>
    v.lang.toLowerCase().startsWith(baseLang)
  );
  if (matchingVoice) {
    utterance.voice = matchingVoice;
  }

  utterance.onerror = () => {
    if (onStatus) onStatus(`Voice play nahi ho paayi (${langCode}).`);
  };

  window.speechSynthesis.speak(utterance);
}

export function startLessonSession({
  container,
  lang,
  meta,
  lesson,
  isReviewMode,
  sessionBadge,
  summaryTitle,
  exitLabel,
  onExerciseResult,
  onExit,
  onComplete
}) {
  const targetDir = lang.rtl ? 'rtl' : 'ltr';
  const ttsLang = meta.ttsLang || 'en-US';

  // Queue mein exercises copy karte hain taaki galat jawab ya repeat par end mein dubara aaye
  const queue = lesson.exercises.map((ex, idx) => ({
    ...ex,
    _uid: `${ex.id}_${idx}`,
    _isRetry: false
  }));

  let currentIndex = 0;
  let gradedAttempts = 0;
  let firstTryCorrect = 0;
  const seenGradedIds = new Set();

  function renderCurrent() {
    if (currentIndex >= queue.length) {
      renderSummary();
      return;
    }

    const ex = queue[currentIndex];
    const total = queue.length;
    const pct = Math.round(((currentIndex) / total) * 100);

    container.innerHTML = '';

    // Top Lesson Bar
    const topBar = document.createElement('div');
    topBar.className = 'lesson-topbar';
    topBar.setAttribute('dir', 'ltr');

    const exitBtn = document.createElement('button');
    exitBtn.type = 'button';
    exitBtn.className = 'btn btn-secondary btn-sm';
    exitBtn.textContent = '✕ Band Karo';
    exitBtn.addEventListener('click', () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      onExit();
    });

    const progressTrack = document.createElement('div');
    progressTrack.className = 'progress-track';
    const progressFill = document.createElement('div');
    progressFill.className = 'progress-fill';
    progressFill.style.width = `${pct}%`;
    progressTrack.appendChild(progressFill);

    const stepCount = document.createElement('span');
    stepCount.className = 'step-count';
    stepCount.textContent = `${currentIndex + 1}/${total}`;

    topBar.append(exitBtn, progressTrack, stepCount);
    container.appendChild(topBar);

    // Badges row (Needs Review / Review Mode / Retry)
    const badgeRow = document.createElement('div');
    badgeRow.className = 'badge-row';
    badgeRow.setAttribute('dir', 'ltr');

    const typePill = document.createElement('span');
    typePill.className = 'pill pill-muted';
    typePill.textContent = formatTypeLabel(ex.type);
    badgeRow.appendChild(typePill);

    if (sessionBadge) {
      const sPill = document.createElement('span');
      sPill.className = 'pill pill-active';
      sPill.textContent = sessionBadge;
      badgeRow.appendChild(sPill);
    }

    if (ex._boxLabel) {
      const boxPill = document.createElement('span');
      boxPill.className = 'pill pill-gold';
      boxPill.textContent = ex._boxLabel;
      badgeRow.appendChild(boxPill);
    }

    if (lesson.needsReview) {
      const revPill = document.createElement('span');
      revPill.className = 'pill pill-paused';
      revPill.textContent = 'Needs Review';
      badgeRow.appendChild(revPill);
    }

    if (isReviewMode) {
      const modePill = document.createElement('span');
      modePill.className = 'pill pill-active';
      modePill.textContent = 'Review Mode';
      badgeRow.appendChild(modePill);
    }

    if (ex._isRetry) {
      const retryPill = document.createElement('span');
      retryPill.className = 'pill pill-locked';
      retryPill.textContent = 'Dubara Practice';
      badgeRow.appendChild(retryPill);
    }

    container.appendChild(badgeRow);

    // Main Card
    const card = document.createElement('section');
    card.className = 'card lesson-card';
    container.appendChild(card);

    if (ex.type === 'listen_see') {
      renderListenSee(card, ex);
    } else if (ex.type === 'recall') {
      renderRecall(card, ex);
    } else if (ex.type === 'build') {
      renderBuild(card, ex);
    } else if (ex.type === 'speak') {
      renderSpeak(card, ex);
    } else {
      const p = document.createElement('p');
      p.textContent = `Unknown exercise type: ${ex.type}`;
      card.appendChild(p);
    }
  }

  function appendCognateTip(parent, tipText) {
    if (!tipText) return;
    const tip = document.createElement('div');
    tip.className = 'cognate-tip';
    tip.setAttribute('dir', 'ltr');
    const strong = document.createElement('strong');
    strong.textContent = 'Hindi–Marathi Connection: ';
    const span = document.createElement('span');
    span.textContent = tipText;
    tip.append(strong, span);
    parent.appendChild(tip);
  }

  function createAudioButton(text, label = '🔊 Suno') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary';
    btn.setAttribute('dir', 'ltr');
    btn.textContent = label;
    btn.addEventListener('click', () => speakText(text, ttsLang));
    return btn;
  }

  function recordGrade(ex, isCorrect) {
    if (!seenGradedIds.has(ex.id)) {
      seenGradedIds.add(ex.id);
      gradedAttempts += 1;
      if (isCorrect) {
        firstTryCorrect += 1;
      }
      if (onExerciseResult) {
        return onExerciseResult({ exercise: ex, isCorrect }) || null;
      }
    }
    return null;
  }

  function renderFeedback(card, { isCorrect, message, detail, onNext }) {
    const fb = document.createElement('div');
    fb.className = `feedback-box ${isCorrect ? 'is-correct' : 'is-wrong'}`;
    fb.setAttribute('dir', 'ltr');

    const title = document.createElement('div');
    title.className = 'feedback-title';
    title.textContent = message;
    fb.appendChild(title);

    if (detail) {
      const desc = document.createElement('div');
      desc.className = 'feedback-detail';
      desc.textContent = detail;
      fb.appendChild(desc);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary btn-full mt-12';
    nextBtn.textContent = 'Aage Badho →';
    nextBtn.addEventListener('click', onNext);

    fb.appendChild(nextBtn);
    card.appendChild(fb);
  }

  // 1. LISTEN + SEE
  function renderListenSee(card, ex) {
    const prompt = document.createElement('p');
    prompt.className = 'exercise-prompt';
    prompt.setAttribute('dir', 'ltr');
    prompt.textContent = ex.prompt;

    const targetBox = document.createElement('div');
    targetBox.className = 'target-showcase';
    targetBox.setAttribute('dir', targetDir);
    targetBox.textContent = ex.targetText;

    const audioBtn = createAudioButton(ex.ttsText || ex.targetText, '🔊 Suno');

    const info = document.createElement('div');
    info.className = 'info-box mt-12';
    info.setAttribute('dir', 'ltr');
    if (ex.transliteration) {
      const tr = document.createElement('div');
      tr.innerHTML = '';
      const b = document.createElement('strong');
      b.textContent = 'Bolne ka tarika: ';
      tr.append(b, document.createTextNode(ex.transliteration));
      info.appendChild(tr);
    }
    if (ex.meaning) {
      const mn = document.createElement('div');
      const b = document.createElement('strong');
      b.textContent = 'Matlab: ';
      mn.append(b, document.createTextNode(ex.meaning));
      info.appendChild(mn);
    }
    if (ex.ttsNote) {
      const note = document.createElement('div');
      note.className = 'helper-text';
      note.textContent = ex.ttsNote;
      info.appendChild(note);
    }

    card.append(prompt, targetBox, audioBtn, info);
    appendCognateTip(card, ex.cognateTip);

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary btn-full mt-12';
    nextBtn.textContent = 'Samajh Gaya →';
    nextBtn.addEventListener('click', () => {
      currentIndex += 1;
      renderCurrent();
    });
    card.appendChild(nextBtn);
  }

  // 2. RECALL (Choose or Type)
  function renderRecall(card, ex) {
    const prompt = document.createElement('p');
    prompt.className = 'exercise-prompt';
    prompt.setAttribute('dir', 'ltr');
    prompt.textContent = ex.prompt;
    card.appendChild(prompt);

    if (ex.displayTarget) {
      const disp = document.createElement('div');
      disp.className = 'target-showcase';
      disp.setAttribute('dir', targetDir);
      disp.textContent = ex.displayTarget;
      card.appendChild(disp);
    }

    if (ex.audioText) {
      const audioWrap = document.createElement('div');
      audioWrap.className = 'mb-12';
      audioWrap.appendChild(createAudioButton(ex.audioText, '🔊 Audio Suno'));
      card.appendChild(audioWrap);
    }

    let answered = false;

    if (ex.mode === 'type') {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'text-input';
      input.placeholder = 'Apna jawab yahan type karo...';
      input.autocomplete = 'off';
      input.autocapitalize = 'off';

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'btn btn-primary btn-full';
      checkBtn.textContent = 'Check Karo';
      checkBtn.disabled = true;

      input.addEventListener('input', () => {
        checkBtn.disabled = input.value.trim().length === 0 || answered;
      });

      checkBtn.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        input.disabled = true;
        checkBtn.disabled = true;

        const userAns = input.value.trim().toLowerCase();
        const accepted = (ex.acceptedAnswers || [ex.answer]).map((a) =>
          a.trim().toLowerCase()
        );
        const isCorrect = accepted.includes(userAns);
        const resultExtra = recordGrade(ex, isCorrect);

        if (!isCorrect && !ex._isRetry) {
          queue.push({ ...ex, _uid: `${ex.id}_retry_${queue.length}`, _isRetry: true });
        }

        appendCognateTip(card, ex.cognateTip);
        renderFeedback(card, {
          isCorrect,
          message: isCorrect ? 'Bilkul sahi!' : `Sahi jawab: ${ex.answer}`,
          detail: [ex.hint, resultExtra?.note].filter(Boolean).join(' • '),
          onNext: () => {
            currentIndex += 1;
            renderCurrent();
          }
        });
      });

      card.append(input, checkBtn);
      return;
    }

    // Default: choose (MCQ)
    let selectedOption = null;
    const optionsGrid = document.createElement('div');
    optionsGrid.className = 'options-grid';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'btn btn-primary btn-full mt-12';
    checkBtn.textContent = 'Check Karo';
    checkBtn.disabled = true;

    const optionBtns = [];
    for (const opt of ex.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.setAttribute('dir', targetDir);
      btn.textContent = opt;

      btn.addEventListener('click', () => {
        if (answered) return;
        selectedOption = opt;
        for (const b of optionBtns) b.classList.remove('is-selected');
        btn.classList.add('is-selected');
        checkBtn.disabled = false;
      });

      optionBtns.push(btn);
      optionsGrid.appendChild(btn);
    }

    checkBtn.addEventListener('click', () => {
      if (answered || selectedOption === null) return;
      answered = true;
      checkBtn.disabled = true;

      const isCorrect = selectedOption === ex.answer;
      const resultExtra = recordGrade(ex, isCorrect);

      for (const b of optionBtns) {
        b.disabled = true;
        if (b.textContent === ex.answer) {
          b.classList.add('is-correct');
        } else if (b.textContent === selectedOption && !isCorrect) {
          b.classList.add('is-wrong');
        }
      }

      if (!isCorrect && !ex._isRetry) {
        queue.push({ ...ex, _uid: `${ex.id}_retry_${queue.length}`, _isRetry: true });
      }

      appendCognateTip(card, ex.cognateTip);
      renderFeedback(card, {
        isCorrect,
        message: isCorrect ? 'Sahi chuna!' : `Galat — sahi jawab "${ex.answer}" hai.`,
        detail: [ex.hint, resultExtra?.note].filter(Boolean).join(' • '),
        onNext: () => {
          currentIndex += 1;
          renderCurrent();
        }
      });
    });

    card.append(optionsGrid, checkBtn);
  }

  // 3. BUILD (Letters -> Word, or Words -> Sentence)
  function renderBuild(card, ex) {
    const prompt = document.createElement('p');
    prompt.className = 'exercise-prompt';
    prompt.setAttribute('dir', 'ltr');
    prompt.textContent = ex.prompt;
    card.appendChild(prompt);

    if (ex.meaning) {
      const mn = document.createElement('p');
      mn.className = 'helper-text';
      mn.setAttribute('dir', 'ltr');
      mn.textContent = `Target meaning: ${ex.meaning}`;
      card.appendChild(mn);
    }

    const selectedIndices = [];
    let answered = false;

    const answerArea = document.createElement('div');
    answerArea.className = 'build-answer-area';
    answerArea.setAttribute('dir', targetDir);

    const previewText = document.createElement('div');
    previewText.className = 'build-preview-text';
    previewText.setAttribute('dir', targetDir);

    const bankArea = document.createElement('div');
    bankArea.className = 'tile-bank';
    bankArea.setAttribute('dir', targetDir);

    const controlsRow = document.createElement('div');
    controlsRow.className = 'btn-row mt-12';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn btn-secondary';
    clearBtn.textContent = 'Clear';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'btn btn-primary';
    checkBtn.style.flex = '1';
    checkBtn.textContent = 'Check Karo';
    checkBtn.disabled = true;

    const joiner = ex.joinWith ?? '';
    const expectedString = ex.answerTiles.join(joiner);

    function syncBuildUI() {
      answerArea.innerHTML = '';
      bankArea.innerHTML = '';

      if (selectedIndices.length === 0) {
        const placeholder = document.createElement('span');
        placeholder.className = 'helper-text';
        placeholder.setAttribute('dir', 'ltr');
        placeholder.textContent = 'Neeche ke tiles par tap karo...';
        answerArea.appendChild(placeholder);
      } else {
        selectedIndices.forEach((tileIdx, pos) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'tile-btn is-placed';
          chip.textContent = ex.tiles[tileIdx];
          chip.disabled = answered;
          chip.addEventListener('click', () => {
            if (answered) return;
            selectedIndices.splice(pos, 1);
            syncBuildUI();
          });
          answerArea.appendChild(chip);
        });
      }

      const builtWord = selectedIndices.map((i) => ex.tiles[i]).join(joiner);
      previewText.textContent = builtWord ? `Ban raha hai: ${builtWord}` : '';

      ex.tiles.forEach((tileText, idx) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'tile-btn';
        chip.textContent = tileText;
        const alreadyUsed = selectedIndices.includes(idx);
        chip.disabled = answered || alreadyUsed;
        if (alreadyUsed) chip.classList.add('is-used');

        chip.addEventListener('click', () => {
          if (answered || alreadyUsed) return;
          selectedIndices.push(idx);
          syncBuildUI();
        });
        bankArea.appendChild(chip);
      });

      checkBtn.disabled = answered || selectedIndices.length === 0;
      clearBtn.disabled = answered || selectedIndices.length === 0;
    }

    clearBtn.addEventListener('click', () => {
      if (answered) return;
      selectedIndices.length = 0;
      syncBuildUI();
    });

    checkBtn.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      const builtString = selectedIndices.map((i) => ex.tiles[i]).join(joiner);
      const isCorrect = builtString === expectedString;
      const resultExtra = recordGrade(ex, isCorrect);
      syncBuildUI();

      if (ex.ttsText) {
        speakText(ex.ttsText, ttsLang);
      }

      if (!isCorrect && !ex._isRetry) {
        queue.push({ ...ex, _uid: `${ex.id}_retry_${queue.length}`, _isRetry: true });
      }

      appendCognateTip(card, ex.cognateTip);
      renderFeedback(card, {
        isCorrect,
        message: isCorrect
          ? `Zabardast! Sahi bana: ${expectedString}`
          : `Sahi order tha: ${expectedString}`,
        detail: [ex.hint, resultExtra?.note].filter(Boolean).join(' • '),
        onNext: () => {
          currentIndex += 1;
          renderCurrent();
        }
      });
    });

    controlsRow.append(clearBtn, checkBtn);
    card.append(answerArea, previewText, bankArea, controlsRow);
    syncBuildUI();
  }

  // 4. SPEAK / REPEAT (Self-rated)
  function renderSpeak(card, ex) {
    const prompt = document.createElement('p');
    prompt.className = 'exercise-prompt';
    prompt.setAttribute('dir', 'ltr');
    prompt.textContent = ex.prompt;

    const targetBox = document.createElement('div');
    targetBox.className = 'target-showcase';
    targetBox.setAttribute('dir', targetDir);
    targetBox.textContent = ex.targetText;

    const audioBtn = createAudioButton(ex.ttsText || ex.targetText, '🔊 Pehle Suno');

    const info = document.createElement('div');
    info.className = 'info-box mt-12';
    info.setAttribute('dir', 'ltr');
    info.textContent = `${ex.transliteration ? ex.transliteration + ' — ' : ''}${ex.meaning || ''}`;

    const selfNote = document.createElement('p');
    selfNote.className = 'helper-text mt-12';
    selfNote.setAttribute('dir', 'ltr');
    selfNote.textContent = 'Imaandari se self-rate karo (mic check baad mein aayega):';

    const goodBtn = document.createElement('button');
    goodBtn.type = 'button';
    goodBtn.className = 'btn btn-primary btn-full';
    goodBtn.textContent = 'Maine sahi bola ✓';
    goodBtn.addEventListener('click', () => {
      recordGrade(ex, true);
      currentIndex += 1;
      renderCurrent();
    });

    const repeatBtn = document.createElement('button');
    repeatBtn.type = 'button';
    repeatBtn.className = 'btn btn-secondary btn-full mt-8';
    repeatBtn.textContent = 'Dubara practice karna hai ↻';
    repeatBtn.addEventListener('click', () => {
      recordGrade(ex, false);
      queue.push({ ...ex, _uid: `${ex.id}_speak_${queue.length}`, _isRetry: true });
      currentIndex += 1;
      renderCurrent();
    });

    card.append(prompt, targetBox, audioBtn, info, selfNote);
    appendCognateTip(card, ex.cognateTip);
    card.append(goodBtn, repeatBtn);
  }

  function renderSummary() {
    const accuracy =
      gradedAttempts > 0 ? Math.round((firstTryCorrect / gradedAttempts) * 100) : 100;

    onComplete({ lessonId: lesson.id, accuracy });

    container.innerHTML = '';
    const card = document.createElement('section');
    card.className = 'card summary-card';
    card.setAttribute('dir', 'ltr');

    const title = document.createElement('h2');
    title.textContent = summaryTitle || 'Lesson Complete!';

    const score = document.createElement('div');
    score.className = 'summary-score';
    score.textContent = `Accuracy: ${accuracy}%`;

    const sub = document.createElement('p');
    sub.className = 'helper-text';
    sub.textContent =
      accuracy >= 80
        ? 'Bahut badhiya! Accuracy strong rahi — speed se zyada sahi samajhna zaroori hai.'
        : 'Acchi koshish! Jo cheezein confuse kar rahi hain, unhe dubara review karna.';

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btn btn-primary btn-full';
    doneBtn.textContent = exitLabel || 'Unit Par Wapas Jaao';
    doneBtn.addEventListener('click', onExit);

    card.append(title, score, sub, doneBtn);
    container.appendChild(card);
  }

  renderCurrent();
}

function formatTypeLabel(type) {
  switch (type) {
    case 'listen_see':
      return 'Step 1: Listen + See';
    case 'recall':
      return 'Step 2: Recall';
    case 'build':
      return 'Step 3: Build';
    case 'speak':
      return 'Step 4: Speak & Repeat';
    default:
      return type;
  }
}
