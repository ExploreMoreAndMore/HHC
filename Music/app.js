(function () {
  "use strict";

  var pitchEngine = window.HHCPitchEngine;
  var practiceEngine = window.HHCPracticeEngine;
  var builtInSongs = window.HHCSongLibrary || [];
  var NOTE_MIN = 36;
  var NOTE_MAX = 96;
  var ANALYSIS_INTERVAL_MS = 48;

  var elements = {
    statusPill: document.getElementById("statusPill"),
    statusText: document.getElementById("statusText"),
    startMicButton: document.getElementById("startMicButton"),
    stopButton: document.getElementById("stopButton"),
    audioFileInput: document.getElementById("audioFileInput"),
    audioPlayer: document.getElementById("audioPlayer"),
    fileName: document.getElementById("fileName"),
    noteName: document.getElementById("noteName"),
    frequencyValue: document.getElementById("frequencyValue"),
    centsValue: document.getElementById("centsValue"),
    tunerNeedle: document.getElementById("tunerNeedle"),
    confidenceFill: document.getElementById("confidenceFill"),
    confidenceValue: document.getElementById("confidenceValue"),
    waveformCanvas: document.getElementById("waveformCanvas"),
    pitchCanvas: document.getElementById("pitchCanvas"),
    timeWindowSelect: document.getElementById("timeWindowSelect"),
    concertAInput: document.getElementById("concertAInput"),
    clearButton: document.getElementById("clearButton"),
    exportButton: document.getElementById("exportButton"),
    emptyState: document.getElementById("emptyState"),
    songSelect: document.getElementById("songSelect"),
    notationSelect: document.getElementById("notationSelect"),
    notationKey: document.getElementById("notationKey"),
    previewSongButton: document.getElementById("previewSongButton"),
    startPracticeButton: document.getElementById("startPracticeButton"),
    stopPracticeButton: document.getElementById("stopPracticeButton"),
    practiceAudioInput: document.getElementById("practiceAudioInput"),
    practiceAudioName: document.getElementById("practiceAudioName"),
    practiceAudioPlayer: document.getElementById("practiceAudioPlayer"),
    songChartInput: document.getElementById("songChartInput"),
    songChartName: document.getElementById("songChartName"),
    practiceSongTitle: document.getElementById("practiceSongTitle"),
    practiceSongArtist: document.getElementById("practiceSongArtist"),
    practiceSongDescription: document.getElementById("practiceSongDescription"),
    songAvailability: document.getElementById("songAvailability"),
    karaokeCanvas: document.getElementById("karaokeCanvas"),
    countdownOverlay: document.getElementById("countdownOverlay"),
    countdownValue: document.getElementById("countdownValue"),
    practiceTime: document.getElementById("practiceTime"),
    practiceProgressText: document.getElementById("practiceProgressText"),
    lyricLine: document.getElementById("lyricLine"),
    syllableStrip: document.getElementById("syllableStrip"),
    overallScore: document.getElementById("overallScore"),
    activeCharacter: document.getElementById("activeCharacter"),
    targetNote: document.getElementById("targetNote"),
    targetCents: document.getElementById("targetCents"),
    noteAlias: document.getElementById("noteAlias")
  };

  var state = {
    audioContext: null,
    analyser: null,
    sampleBuffer: null,
    inputNode: null,
    micStream: null,
    mediaElementSource: null,
    animationFrame: null,
    mode: "idle",
    sessionOrigin: 0,
    lastAnalysisAt: 0,
    lastPitchAt: 0,
    lastRecordedTime: -Infinity,
    history: [],
    currentPitch: null,
    objectUrl: null,
    songs: builtInSongs.map(function (song) { return practiceEngine.prepareSong(song); }),
    selectedSongId: builtInSongs.length ? builtInSongs[0].id : null,
    practiceAudioAssets: {},
    practiceStartedAt: 0,
    countdownTimer: null,
    countdownRemaining: 0,
    syllableStats: [],
    syllableScores: [],
    activeSyllableIndex: -1,
    renderedLyricLine: null,
    lastTargetCents: null
  };

  function setStatus(message, type) {
    elements.statusText.textContent = message;
    elements.statusPill.dataset.state = type || "idle";
  }

  function isPracticeMode() {
    return state.mode === "practice" || state.mode === "practice-preview" || state.mode === "practice-countdown";
  }

  function getSelectedSong() {
    return state.songs.find(function (song) { return song.id === state.selectedSongId; }) || null;
  }

  function hasSongChart(song) {
    return Boolean(song && song.syllables && song.syllables.length);
  }

  function getNotationMode() {
    return elements.notationSelect.value || "both";
  }

  function getTonicMidi(song) {
    return practiceEngine.resolveTonicMidi(song || getSelectedSong());
  }

  function getKeyLabel(song) {
    var selected = song || getSelectedSong();
    if (selected && selected.keyLabel) { return selected.keyLabel; }
    var tonicName = noteNameFromMidi(getTonicMidi(selected)).replace(/-?\d+$/, "");
    return "1=" + tonicName;
  }

  function formatPitchLabel(midi, note, song, mode) {
    return practiceEngine.formatPitch(
      midi,
      note,
      getTonicMidi(song),
      mode || getNotationMode()
    );
  }

  function renderSongOptions() {
    elements.songSelect.replaceChildren();
    state.songs.forEach(function (song) {
      var option = document.createElement("option");
      option.value = song.id;
      option.textContent = song.title + " · " + song.artist + (hasSongChart(song) ? "" : "（需标注）");
      elements.songSelect.appendChild(option);
    });
    elements.songSelect.value = state.selectedSongId || "";
  }

  function renderSelectedSong() {
    var song = getSelectedSong();
    if (!song) { return; }

    var ready = hasSongChart(song);
    var asset = state.practiceAudioAssets[song.id];
    elements.practiceSongTitle.textContent = song.title;
    elements.practiceSongArtist.textContent = song.artist;
    elements.practiceSongDescription.textContent = song.description || "逐字练唱歌曲";
    elements.songAvailability.textContent = ready
      ? (asset ? "音频与标注已就绪" : (song.source === "user-provided-score" ? "内置简谱已就绪" : "音高标注已就绪"))
      : "等待逐字标注";
    elements.songAvailability.dataset.state = ready ? "ready" : "missing";
    elements.startPracticeButton.disabled = !ready;
    elements.previewSongButton.disabled = !ready;
    elements.songChartName.textContent = song.source === "user-import"
      ? "已导入：" + song.title
      : (song.source === "user-provided-score" ? "已内置：1=G 练习段" : "可导入 JSON 覆盖");
    elements.notationKey.textContent = getKeyLabel(song);

    if (asset) {
      elements.practiceAudioPlayer.src = asset.url;
      elements.practiceAudioPlayer.hidden = false;
      elements.practiceAudioName.textContent = asset.name;
    } else {
      elements.practiceAudioPlayer.pause();
      elements.practiceAudioPlayer.removeAttribute("src");
      elements.practiceAudioPlayer.load();
      elements.practiceAudioPlayer.hidden = true;
      elements.practiceAudioName.textContent = "未选择音频";
    }

    resetPracticeResults();
    renderPracticeFrame(0, true);
  }

  function resetPracticeResults() {
    state.syllableStats = [];
    state.syllableScores = [];
    state.activeSyllableIndex = -1;
    state.renderedLyricLine = null;
    state.lastTargetCents = null;
    state.practiceStartedAt = 0;
    elements.overallScore.textContent = "--";
    elements.activeCharacter.textContent = "--";
    elements.targetNote.textContent = "--";
    elements.targetCents.textContent = "--";
    elements.practiceTime.textContent = "0:00.0";
    elements.practiceProgressText.textContent = "等待开始";
  }

  function cancelCountdown() {
    if (state.countdownTimer) {
      clearTimeout(state.countdownTimer);
      state.countdownTimer = null;
    }
    state.countdownRemaining = 0;
    elements.countdownOverlay.hidden = true;
  }

  function playCountdownBeep(count) {
    if (!state.audioContext) { return; }
    var oscillator = state.audioContext.createOscillator();
    var gain = state.audioContext.createGain();
    oscillator.frequency.value = count === 1 ? 1046.5 : 783.99;
    gain.gain.setValueAtTime(0.0001, state.audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.1, state.audioContext.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, state.audioContext.currentTime + 0.16);
    oscillator.connect(gain);
    gain.connect(state.audioContext.destination);
    oscillator.start();
    oscillator.stop(state.audioContext.currentTime + 0.18);
  }

  async function preparePractice(withMicrophone) {
    var song = getSelectedSong();
    if (!hasSongChart(song)) {
      setStatus("请先导入这首歌的逐字标注 JSON", "error");
      return;
    }

    stopAll();
    clearHistory();
    resetPracticeResults();

    try {
      await ensureAudioContext();
      if (withMicrophone) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("当前浏览器无法使用麦克风");
        }
        setStatus("等待麦克风授权", "active");
        var stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
        state.micStream = stream;
        state.inputNode = state.audioContext.createMediaStreamSource(stream);
        state.inputNode.connect(state.analyser);
      }

      beginPracticeCountdown(withMicrophone);
    } catch (error) {
      disconnectMicrophone();
      state.mode = "idle";
      elements.startPracticeButton.disabled = false;
      elements.previewSongButton.disabled = false;
      elements.stopPracticeButton.disabled = true;
      if (error && error.name === "NotAllowedError") {
        setStatus("麦克风权限被拒绝", "error");
      } else {
        setStatus(error.message || "无法开始逐字练唱", "error");
      }
    }
  }

  function beginPracticeCountdown(withMicrophone) {
    state.mode = "practice-countdown";
    state.countdownRemaining = 3;
    elements.startPracticeButton.disabled = true;
    elements.previewSongButton.disabled = true;
    elements.stopPracticeButton.disabled = false;
    elements.countdownOverlay.hidden = false;
    setStatus(withMicrophone ? "3 秒后开始练唱" : "3 秒后开始轨道预览", "active");

    function tick() {
      if (state.mode !== "practice-countdown") { return; }
      elements.countdownValue.textContent = String(state.countdownRemaining);
      elements.countdownValue.style.animation = "none";
      void elements.countdownValue.offsetWidth;
      elements.countdownValue.style.animation = "";
      playCountdownBeep(state.countdownRemaining);

      if (state.countdownRemaining <= 1) {
        state.countdownTimer = setTimeout(function () { startPracticeSession(withMicrophone); }, 1000);
      } else {
        state.countdownRemaining -= 1;
        state.countdownTimer = setTimeout(tick, 1000);
      }
    }

    tick();
  }

  function startPracticeSession(withMicrophone) {
    cancelCountdown();
    state.mode = withMicrophone ? "practice" : "practice-preview";
    state.practiceStartedAt = performance.now();
    elements.practiceAudioPlayer.currentTime = 0;
    if (elements.practiceAudioPlayer.src) {
      elements.practiceAudioPlayer.play().catch(function () {
        setStatus("练唱已开始；请手动点击音频播放器启动伴奏", "error");
      });
    }
    setStatus(withMicrophone ? "正在逐字评分" : "正在预览逐字轨道", "active");
    startAnalysisLoop();
  }

  function stopPractice(message, completed) {
    var wasPractice = isPracticeMode();
    var wasPreview = state.mode === "practice-preview";
    cancelCountdown();
    cancelAnalysisFrame();
    disconnectMicrophone();
    if (!elements.practiceAudioPlayer.paused) {
      elements.practiceAudioPlayer.pause();
    }

    if (completed) {
      finalizePastSyllables(Number.POSITIVE_INFINITY);
    }
    if (wasPreview) {
      state.syllableStats = [];
      state.syllableScores = [];
    }
    state.mode = "idle";
    elements.startPracticeButton.disabled = !hasSongChart(getSelectedSong());
    elements.previewSongButton.disabled = !hasSongChart(getSelectedSong());
    elements.stopPracticeButton.disabled = true;
    elements.startMicButton.disabled = false;
    elements.stopButton.disabled = true;
    if (wasPractice && message) {
      setStatus(message, completed ? "active" : "idle");
    }
    renderPracticeFrame(getPracticeTime(), true);
  }

  function getPracticeTime() {
    if (!isPracticeMode() && state.mode !== "idle") { return 0; }
    if (elements.practiceAudioPlayer.src && !elements.practiceAudioPlayer.paused) {
      return elements.practiceAudioPlayer.currentTime || 0;
    }
    if (state.practiceStartedAt) {
      return Math.max(0, (performance.now() - state.practiceStartedAt) / 1000);
    }
    return 0;
  }

  function scorePracticePitch(pitchInfo, currentTime) {
    var song = getSelectedSong();
    var index = practiceEngine.findActiveSyllable(song, currentTime);
    if (index < 0) { return; }

    var syllable = song.syllables[index];
    var cents = practiceEngine.targetCents(pitchInfo.frequency, syllable.midi, getConcertA());
    var stats = state.syllableStats[index] || { samples: 0, absoluteCents: 0, accurateSamples: 0 };
    stats.samples += 1;
    stats.absoluteCents += Math.abs(cents);
    if (Math.abs(cents) <= 35) { stats.accurateSamples += 1; }
    state.syllableStats[index] = stats;
    state.syllableScores[index] = practiceEngine.scoreSyllable(stats, syllable.end - syllable.start);
    state.lastTargetCents = cents;
    pitchInfo.practiceSyllableIndex = index;
    pitchInfo.targetMidi = syllable.midi;
    pitchInfo.targetNote = syllable.note;
    pitchInfo.targetCharacter = syllable.char;
    pitchInfo.targetCents = cents;
  }

  function finalizePastSyllables(currentTime) {
    var song = getSelectedSong();
    if (!hasSongChart(song)) { return; }
    song.syllables.forEach(function (syllable, index) {
      if (syllable.end <= currentTime && !Number.isFinite(state.syllableScores[index])) {
        state.syllableScores[index] = practiceEngine.scoreSyllable(
          state.syllableStats[index],
          syllable.end - syllable.start
        );
      }
    });
  }

  function renderPracticeFrame(currentTime, force) {
    var song = getSelectedSong();
    if (!song) { return; }
    var time = Number.isFinite(currentTime) ? currentTime : getPracticeTime();
    var activeIndex = practiceEngine.findActiveSyllable(song, time);
    state.activeSyllableIndex = activeIndex;
    if (state.mode === "practice") {
      finalizePastSyllables(time);
    }

    var completedScores = state.syllableScores.filter(function (score) { return Number.isFinite(score); });
    var overall = completedScores.length
      ? Math.round(completedScores.reduce(function (sum, score) { return sum + score; }, 0) / completedScores.length)
      : null;
    elements.overallScore.textContent = state.mode === "practice-preview" ? "预览" : (overall === null ? "--" : overall);
    elements.practiceTime.textContent = formatTimeDetailed(time);
    elements.practiceProgressText.textContent = hasSongChart(song)
      ? Math.min(100, Math.round((time / song.duration) * 100)) + "% · " + song.syllables.length + " 字"
      : "等待导入逐字标注";

    if (activeIndex >= 0) {
      var active = song.syllables[activeIndex];
      elements.activeCharacter.textContent = active.char;
      elements.targetNote.textContent = formatPitchLabel(active.midi, active.note, song);
      if (state.currentPitch && state.currentPitch.practiceSyllableIndex === activeIndex) {
        var roundedCents = Math.round(state.currentPitch.targetCents);
        elements.targetCents.textContent = (roundedCents > 0 ? "+" : "") + roundedCents + " 音分";
      } else {
        elements.targetCents.textContent = "等待声音";
      }
    } else {
      elements.activeCharacter.textContent = "--";
      elements.targetNote.textContent = "--";
      elements.targetCents.textContent = "--";
    }

    renderLyricStrip(song, time, force);
    drawKaraokeStage(song, time);

    if (isPracticeMode() && state.mode !== "practice-countdown" && song.duration > 0 && time >= song.duration) {
      stopPractice("练唱完成，逐字得分已生成", true);
    }
  }

  function renderLyricStrip(song, currentTime, force) {
    if (!hasSongChart(song)) {
      elements.lyricLine.textContent = "导入逐字音高标注后，这里会显示每一个字";
      elements.syllableStrip.replaceChildren();
      return;
    }

    var focusIndex = state.activeSyllableIndex;
    if (focusIndex < 0) {
      focusIndex = song.syllables.findIndex(function (item) { return item.end > currentTime; });
    }
    if (focusIndex < 0) { focusIndex = song.syllables.length - 1; }
    var line = song.syllables[focusIndex].line;
    var lineItems = song.syllables.map(function (item, index) { return { item: item, index: index }; })
      .filter(function (entry) { return entry.item.line === line; });

    if (force || state.renderedLyricLine !== line) {
      state.renderedLyricLine = line;
      elements.lyricLine.replaceChildren();
      elements.syllableStrip.replaceChildren();
      lineItems.forEach(function (entry) {
        var inline = document.createElement("span");
        inline.textContent = entry.item.char;
        inline.dataset.index = String(entry.index);
        elements.lyricLine.appendChild(inline);

        var card = document.createElement("span");
        card.className = "lyric-character";
        card.dataset.index = String(entry.index);
        var character = document.createElement("strong");
        character.textContent = entry.item.char;
        var note = document.createElement("small");
        note.textContent = formatPitchLabel(entry.item.midi, entry.item.note, song);
        var score = document.createElement("em");
        card.append(character, note, score);
        elements.syllableStrip.appendChild(card);
      });
    }

    Array.from(elements.lyricLine.children).forEach(function (inline) {
      inline.classList.toggle("active", Number(inline.dataset.index) === state.activeSyllableIndex);
    });
    Array.from(elements.syllableStrip.children).forEach(function (card) {
      var index = Number(card.dataset.index);
      var score = state.syllableScores[index];
      card.className = "lyric-character";
      if (index === state.activeSyllableIndex) { card.classList.add("active"); }
      if (Number.isFinite(score)) {
        card.classList.add(practiceEngine.scoreTier(score));
        card.querySelector("em").textContent = score + " 分";
      } else {
        card.querySelector("em").textContent = "";
      }
    });
  }

  function drawKaraokeStage(song, currentTime) {
    var canvas = prepareCanvas(elements.karaokeCanvas);
    var context = canvas.context;
    var width = canvas.width;
    var height = canvas.height;
    context.fillStyle = "#040b13";
    context.fillRect(0, 0, width, height);

    if (!hasSongChart(song)) {
      context.fillStyle = "#6f899d";
      context.font = "14px Segoe UI, sans-serif";
      context.textAlign = "center";
      context.fillText("等待逐字音高标注", width / 2, height / 2);
      return;
    }

    var left = getNotationMode() === "both" ? 78 : 62;
    var right = 22;
    var top = 42;
    var bottom = 28;
    var plotWidth = Math.max(1, width - left - right);
    var plotHeight = Math.max(1, height - top - bottom);
    var windowSeconds = 9;
    var leadSeconds = 1.5;
    var startTime = currentTime - leadSeconds;
    var endTime = startTime + windowSeconds;
    var midiValues = song.syllables.map(function (item) { return item.midi; });
    var minMidi = Math.floor(Math.min.apply(Math, midiValues)) - 2;
    var maxMidi = Math.ceil(Math.max.apply(Math, midiValues)) + 2;
    if (maxMidi - minMidi < 12) {
      var middle = (minMidi + maxMidi) / 2;
      minMidi = Math.floor(middle - 6);
      maxMidi = Math.ceil(middle + 6);
    }

    function stageY(midi) {
      return top + ((maxMidi - midi) / (maxMidi - minMidi)) * plotHeight;
    }
    function stageX(time) {
      return left + ((time - startTime) / windowSeconds) * plotWidth;
    }

    for (var midi = minMidi; midi <= maxMidi; midi += 1) {
      var y = stageY(midi);
      var isC = midi % 12 === 0;
      var jianpu = practiceEngine.midiToJianpu(midi, getTonicMidi(song));
      var showScaleLabel = getNotationMode() === "note" ? isC : (jianpu && !jianpu.accidental);
      var isReferenceLine = getNotationMode() === "note" ? isC : (jianpu && jianpu.degree === 1 && !jianpu.accidental);
      context.strokeStyle = isReferenceLine ? "rgba(164, 199, 222, 0.22)" : "rgba(141, 175, 199, 0.08)";
      context.lineWidth = isReferenceLine ? 1 : 0.7;
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(width - right, y);
      context.stroke();
      if (showScaleLabel) {
        context.fillStyle = "#6f899d";
        context.font = "10px Segoe UI, sans-serif";
        context.textAlign = "right";
        context.textBaseline = "middle";
        context.fillText(formatPitchLabel(midi, noteNameFromMidi(midi), song), left - 8, y);
      }
    }

    for (var second = Math.ceil(Math.max(0, startTime)); second <= endTime; second += 1) {
      var gridX = stageX(second);
      context.strokeStyle = "rgba(145, 178, 202, 0.09)";
      context.beginPath();
      context.moveTo(gridX, top);
      context.lineTo(gridX, height - bottom);
      context.stroke();
    }

    song.syllables.forEach(function (syllable, index) {
      if (syllable.end < startTime || syllable.start > endTime) { return; }
      var x1 = Math.max(left, stageX(syllable.start));
      var x2 = Math.min(width - right, stageX(syllable.end));
      var barWidth = Math.max(4, x2 - x1);
      var barY = stageY(syllable.midi) - 12;
      var score = state.syllableScores[index];
      var fill = "rgba(85, 191, 255, 0.24)";
      if (index === state.activeSyllableIndex) { fill = "rgba(40, 226, 193, 0.62)"; }
      else if (Number.isFinite(score)) {
        var tier = practiceEngine.scoreTier(score);
        fill = tier === "accurate" ? "rgba(40, 226, 193, 0.43)" :
          (tier === "near" ? "rgba(255, 189, 90, 0.45)" : "rgba(255, 107, 118, 0.44)");
      }
      context.fillStyle = fill;
      context.fillRect(x1, barY, barWidth, 24);
      context.strokeStyle = index === state.activeSyllableIndex ? "#bafff1" : "rgba(173, 218, 235, 0.36)";
      context.strokeRect(x1, barY, barWidth, 24);
      if (barWidth >= 24) {
        context.fillStyle = "#eaffff";
        context.font = "700 11px Microsoft YaHei, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        var barLabel = barWidth >= 42
          ? syllable.char + " " + formatPitchLabel(syllable.midi, syllable.note, song, "jianpu")
          : syllable.char;
        context.fillText(barLabel, x1 + barWidth / 2, barY + 12);
      }
    });

    context.save();
    context.beginPath();
    context.rect(left, top, plotWidth, plotHeight);
    context.clip();
    state.history.filter(function (point) {
      return Number.isFinite(point.practiceSyllableIndex) && point.time >= startTime && point.time <= endTime;
    }).forEach(function (point) {
      context.fillStyle = pitchPointColor(point.targetCents);
      context.globalAlpha = 0.45 + point.confidence * 0.55;
      context.beginPath();
      context.arc(stageX(point.time), stageY(point.midiFloat), 2.5, 0, Math.PI * 2);
      context.fill();
    });
    context.restore();
    context.globalAlpha = 1;

    var playheadX = stageX(currentTime);
    context.strokeStyle = "#ff765a";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(playheadX, top - 8);
    context.lineTo(playheadX, height - bottom);
    context.stroke();
  }

  function formatTimeDetailed(seconds) {
    var safe = Math.max(0, seconds);
    var minutes = Math.floor(safe / 60);
    var remaining = Math.floor(safe % 60);
    var tenths = Math.floor((safe % 1) * 10);
    return minutes + ":" + String(remaining).padStart(2, "0") + "." + tenths;
  }

  async function ensureAudioContext() {
    if (!state.audioContext) {
      var AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        throw new Error("当前浏览器不支持 Web Audio API");
      }

      state.audioContext = new AudioContextClass();
      state.analyser = state.audioContext.createAnalyser();
      state.analyser.fftSize = 4096;
      state.analyser.smoothingTimeConstant = 0;
      state.sampleBuffer = new Float32Array(state.analyser.fftSize);
    }

    if (state.audioContext.state === "suspended") {
      await state.audioContext.resume();
    }
  }

  function disconnectMicrophone() {
    if (state.inputNode) {
      try { state.inputNode.disconnect(); } catch (error) { /* already disconnected */ }
      state.inputNode = null;
    }

    if (state.micStream) {
      state.micStream.getTracks().forEach(function (track) { track.stop(); });
      state.micStream = null;
    }
  }

  function cancelAnalysisFrame() {
    if (state.animationFrame) {
      cancelAnimationFrame(state.animationFrame);
      state.animationFrame = null;
    }
  }

  function clearHistory() {
    state.history = [];
    state.currentPitch = null;
    state.lastRecordedTime = -Infinity;
    elements.exportButton.disabled = true;
    elements.emptyState.hidden = false;
    resetPitchReadout();
    drawPitchTimeline();
    drawKaraokeStage(getSelectedSong(), getPracticeTime());
  }

  async function startMicrophone() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("请通过 localhost 打开应用，并使用支持麦克风的现代浏览器");
      }

      if (isPracticeMode()) {
        stopPractice(null, false);
      }
      state.mode = "idle";
      cancelAnalysisFrame();
      elements.audioPlayer.pause();
      disconnectMicrophone();
      await ensureAudioContext();

      setStatus("等待麦克风授权", "active");
      var stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });

      state.micStream = stream;
      state.inputNode = state.audioContext.createMediaStreamSource(stream);
      state.inputNode.connect(state.analyser);
      state.mode = "microphone";
      state.sessionOrigin = performance.now();
      state.lastAnalysisAt = 0;
      clearHistory();

      elements.startMicButton.disabled = true;
      elements.stopButton.disabled = false;
      setStatus("正在监听麦克风", "active");
      startAnalysisLoop();
    } catch (error) {
      disconnectMicrophone();
      state.mode = "idle";
      elements.startMicButton.disabled = false;
      elements.stopButton.disabled = true;

      if (error && error.name === "NotAllowedError") {
        setStatus("麦克风权限被拒绝", "error");
      } else if (error && error.name === "NotFoundError") {
        setStatus("没有检测到麦克风", "error");
      } else {
        setStatus(error.message || "无法启动麦克风", "error");
      }
    }
  }

  async function startFileAnalysis() {
    try {
      await ensureAudioContext();
      disconnectMicrophone();

      if (!state.mediaElementSource) {
        state.mediaElementSource = state.audioContext.createMediaElementSource(elements.audioPlayer);
        state.mediaElementSource.connect(state.analyser);
        state.mediaElementSource.connect(state.audioContext.destination);
      }

      if (elements.audioPlayer.currentTime < 0.1 && state.history.length) {
        clearHistory();
      }

      state.mode = "file";
      state.lastAnalysisAt = 0;
      state.lastRecordedTime = -Infinity;
      elements.startMicButton.disabled = false;
      elements.stopButton.disabled = false;
      setStatus("正在分析音频文件", "active");
      startAnalysisLoop();
    } catch (error) {
      setStatus(error.message || "无法分析音频文件", "error");
    }
  }

  function stopAll() {
    if (isPracticeMode()) {
      stopPractice("已停止练唱", false);
      return;
    }
    state.mode = "idle";
    cancelAnalysisFrame();
    disconnectMicrophone();
    if (!elements.audioPlayer.paused) {
      elements.audioPlayer.pause();
    }
    elements.startMicButton.disabled = false;
    elements.stopButton.disabled = true;
    setStatus("已停止", "idle");
  }

  function startAnalysisLoop() {
    cancelAnalysisFrame();

    function frame(timestamp) {
      if (state.mode === "idle" || state.mode === "paused") {
        return;
      }

      if (timestamp - state.lastAnalysisAt >= ANALYSIS_INTERVAL_MS) {
        if (state.mode === "practice-preview") {
          renderPracticeFrame(getPracticeTime(), false);
        } else {
          analyseCurrentBuffer(timestamp);
        }
        state.lastAnalysisAt = timestamp;
      }

      state.animationFrame = requestAnimationFrame(frame);
    }

    state.animationFrame = requestAnimationFrame(frame);
  }

  function analyseCurrentBuffer(timestamp) {
    state.analyser.getFloatTimeDomainData(state.sampleBuffer);
    drawWaveform(state.sampleBuffer);

    var detected = detectPitch(state.sampleBuffer, state.audioContext.sampleRate);
    var currentTime = getCurrentTime();

    if (detected) {
      var pitchInfo = frequencyToPitchInfo(detected.frequency);
      pitchInfo.frequency = detected.frequency;
      pitchInfo.confidence = detected.confidence;
      pitchInfo.time = currentTime;
      if (state.mode === "practice") {
        scorePracticePitch(pitchInfo, currentTime);
      }
      state.currentPitch = pitchInfo;
      state.lastPitchAt = timestamp;
      updatePitchReadout(pitchInfo);

      if (currentTime - state.lastRecordedTime >= 0.042) {
        state.history.push(pitchInfo);
        state.lastRecordedTime = currentTime;
        elements.exportButton.disabled = false;
        elements.emptyState.hidden = true;
      }
    } else if (timestamp - state.lastPitchAt > 450) {
      state.currentPitch = null;
      resetPitchReadout();
    }

    drawPitchTimeline();
    if (state.mode === "practice") {
      renderPracticeFrame(currentTime, false);
    }
  }

  function getCurrentTime() {
    if (state.mode === "practice" || state.mode === "practice-preview" || state.mode === "practice-countdown") {
      return getPracticeTime();
    }
    if (state.mode === "file") {
      return elements.audioPlayer.currentTime || 0;
    }
    if (state.mode === "microphone") {
      return Math.max(0, (performance.now() - state.sessionOrigin) / 1000);
    }
    if (state.history.length) {
      return state.history[state.history.length - 1].time;
    }
    return 0;
  }

  function detectPitch(buffer, sampleRate) {
    return pitchEngine.detectPitch(buffer, sampleRate);
  }

  function getConcertA() {
    var value = Number(elements.concertAInput.value);
    if (!Number.isFinite(value)) {
      return 440;
    }
    return Math.min(450, Math.max(430, value));
  }

  function frequencyToPitchInfo(frequency) {
    return pitchEngine.frequencyToPitchInfo(frequency, getConcertA());
  }

  function noteNameFromMidi(midi) {
    return pitchEngine.noteNameFromMidi(midi);
  }

  function updatePitchReadout(info) {
    var cents = Math.round(info.cents);
    var confidencePercent = Math.round(info.confidence * 100);
    var mode = getNotationMode();
    var jianpu = formatPitchLabel(info.midi, info.note, getSelectedSong(), "jianpu");
    elements.noteName.textContent = mode === "note" ? info.note : jianpu;
    elements.noteAlias.textContent = mode === "both"
      ? info.note + " · " + getKeyLabel()
      : (mode === "note" ? jianpu + " · " + getKeyLabel() : getKeyLabel());
    elements.frequencyValue.textContent = info.frequency.toFixed(1);
    elements.tunerNeedle.style.left = (Math.max(-50, Math.min(50, cents)) + 50) + "%";
    elements.centsValue.textContent = cents === 0 ? "音准准确" : ((cents > 0 ? "+" : "") + cents + " 音分");
    elements.confidenceFill.style.width = confidencePercent + "%";
    elements.confidenceValue.textContent = confidencePercent + "%";
  }

  function resetPitchReadout() {
    elements.noteName.textContent = "--";
    elements.noteAlias.textContent = getNotationMode() === "note"
      ? "字母音名 · " + getKeyLabel()
      : "简谱数字 · " + getKeyLabel();
    elements.frequencyValue.textContent = "--";
    elements.tunerNeedle.style.left = "50%";
    elements.centsValue.textContent = state.mode === "idle" ? "等待稳定声音" : "没有检测到稳定音高";
    elements.confidenceFill.style.width = "0%";
    elements.confidenceValue.textContent = "0%";
  }

  function prepareCanvas(canvas) {
    var rect = canvas.getBoundingClientRect();
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var pixelWidth = Math.max(1, Math.round(rect.width * ratio));
    var pixelHeight = Math.max(1, Math.round(rect.height * ratio));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    var context = canvas.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    return { context: context, width: rect.width, height: rect.height };
  }

  function drawWaveform(samples) {
    var canvas = prepareCanvas(elements.waveformCanvas);
    var context = canvas.context;
    var width = canvas.width;
    var height = canvas.height;

    context.fillStyle = "#050b12";
    context.fillRect(0, 0, width, height);

    context.strokeStyle = "rgba(129, 162, 187, 0.14)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, height / 2);
    context.lineTo(width, height / 2);
    context.stroke();

    if (!samples || !samples.length) {
      return;
    }

    context.strokeStyle = "#28e2c1";
    context.lineWidth = 1.6;
    context.shadowColor = "rgba(40, 226, 193, 0.42)";
    context.shadowBlur = 8;
    context.beginPath();

    var step = Math.max(1, Math.floor(samples.length / Math.max(1, width)));
    var point = 0;
    for (var i = 0; i < samples.length; i += step) {
      var x = (point / Math.ceil(samples.length / step)) * width;
      var y = height / 2 + samples[i] * height * 0.42;
      if (point === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
      point += 1;
    }
    context.stroke();
    context.shadowBlur = 0;
  }

  function drawPitchTimeline() {
    var canvas = prepareCanvas(elements.pitchCanvas);
    var context = canvas.context;
    var width = canvas.width;
    var height = canvas.height;
    var left = getNotationMode() === "both" ? 76 : 58;
    var right = left;
    var top = 28;
    var bottom = 34;
    var plotWidth = Math.max(1, width - left - right);
    var plotHeight = Math.max(1, height - top - bottom);
    var timeWindow = Number(elements.timeWindowSelect.value) || 30;
    var now = getCurrentTime();
    var startTime = now - timeWindow;

    context.fillStyle = "#050b12";
    context.fillRect(0, 0, width, height);

    if (state.currentPitch) {
      var currentRow = Math.round(state.currentPitch.midiFloat);
      if (currentRow >= NOTE_MIN && currentRow <= NOTE_MAX) {
        var rowTop = midiToY(currentRow + 0.5, top, plotHeight);
        var rowBottom = midiToY(currentRow - 0.5, top, plotHeight);
        context.fillStyle = "rgba(40, 226, 193, 0.055)";
        context.fillRect(left, rowTop, plotWidth, rowBottom - rowTop);
      }
    }

    for (var midi = NOTE_MIN; midi <= NOTE_MAX; midi += 1) {
      var y = midiToY(midi, top, plotHeight);
      var noteName = noteNameFromMidi(midi);
      var isC = midi % 12 === 0;
      var isNatural = noteName.indexOf("#") === -1;
      var jianpu = practiceEngine.midiToJianpu(midi, getTonicMidi());
      var showPitchLabel = getNotationMode() === "note" ? isNatural : (jianpu && !jianpu.accidental);
      var isReferenceLine = getNotationMode() === "note" ? isC : (jianpu && jianpu.degree === 1 && !jianpu.accidental);

      context.strokeStyle = isReferenceLine ? "rgba(163, 195, 219, 0.26)" : "rgba(145, 176, 201, 0.095)";
      context.lineWidth = isReferenceLine ? 1.1 : 0.7;
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(width - right, y);
      context.stroke();

      if (showPitchLabel) {
        context.fillStyle = isReferenceLine ? "#b9cfdd" : "#6f899d";
        context.font = (isReferenceLine ? "600 " : "400 ") + "10px Segoe UI, sans-serif";
        context.textBaseline = "middle";
        context.textAlign = "right";
        context.fillText(formatPitchLabel(midi, noteName, getSelectedSong()), left - 9, y);
        context.textAlign = "left";
        context.fillText(formatPitchLabel(midi, noteName, getSelectedSong()), width - right + 9, y);
      }
    }

    var timeStep = timeWindow <= 15 ? 1 : (timeWindow <= 30 ? 2 : (timeWindow <= 60 ? 5 : 10));
    var firstGridTime = Math.ceil(Math.max(0, startTime) / timeStep) * timeStep;
    for (var time = firstGridTime; time <= now; time += timeStep) {
      var x = left + ((time - startTime) / timeWindow) * plotWidth;
      context.strokeStyle = "rgba(155, 186, 209, 0.14)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x, top);
      context.lineTo(x, height - bottom);
      context.stroke();

      context.fillStyle = "#60798d";
      context.font = "10px Segoe UI, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "alphabetic";
      context.fillText(formatTime(time), x, 17);
    }

    context.save();
    context.beginPath();
    context.rect(left, top, plotWidth, plotHeight);
    context.clip();

    var visiblePoints = state.history.filter(function (point) {
      return point.time >= startTime && point.time <= now && point.midiFloat >= NOTE_MIN - 1 && point.midiFloat <= NOTE_MAX + 1;
    });

    context.lineWidth = 1.15;
    context.strokeStyle = "rgba(105, 222, 210, 0.28)";
    context.beginPath();
    var previousPoint = null;
    visiblePoints.forEach(function (point) {
      var pointX = left + ((point.time - startTime) / timeWindow) * plotWidth;
      var pointY = midiToY(point.midiFloat, top, plotHeight);
      var canConnect = previousPoint && point.time - previousPoint.time < 0.22 && Math.abs(point.midiFloat - previousPoint.midiFloat) < 3.5;
      if (canConnect) {
        context.lineTo(pointX, pointY);
      } else {
        context.moveTo(pointX, pointY);
      }
      previousPoint = point;
    });
    context.stroke();

    visiblePoints.forEach(function (point) {
      var pointX = left + ((point.time - startTime) / timeWindow) * plotWidth;
      var pointY = midiToY(point.midiFloat, top, plotHeight);
      context.fillStyle = pitchPointColor(point.cents);
      context.globalAlpha = 0.5 + point.confidence * 0.5;
      context.beginPath();
      context.arc(pointX, pointY, 2.2, 0, Math.PI * 2);
      context.fill();
    });
    context.globalAlpha = 1;
    context.restore();

    context.strokeStyle = "#ff765a";
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(width - right, top);
    context.lineTo(width - right, height - bottom);
    context.stroke();

    context.fillStyle = "#ff765a";
    context.beginPath();
    context.moveTo(width - right - 6, top - 4);
    context.lineTo(width - right + 6, top - 4);
    context.lineTo(width - right, top + 5);
    context.closePath();
    context.fill();
  }

  function midiToY(midi, top, plotHeight) {
    return top + ((NOTE_MAX - midi) / (NOTE_MAX - NOTE_MIN)) * plotHeight;
  }

  function pitchPointColor(cents) {
    var absolute = Math.abs(cents);
    if (absolute <= 15) { return "#28e2c1"; }
    if (absolute <= 35) { return "#ffbd5a"; }
    return "#ff6b76";
  }

  function formatTime(seconds) {
    var safe = Math.max(0, seconds);
    var minutes = Math.floor(safe / 60);
    var remaining = Math.floor(safe % 60);
    return minutes + ":" + String(remaining).padStart(2, "0");
  }

  function exportCsv() {
    if (!state.history.length) {
      return;
    }

    var song = getSelectedSong();
    var rows = ["time_seconds,frequency_hz,note,jianpu,midi,cents,confidence,target_character,target_note,target_jianpu,target_cents"];
    state.history.forEach(function (point) {
      rows.push([
        point.time.toFixed(3),
        point.frequency.toFixed(3),
        point.note,
        formatPitchLabel(point.midi, point.note, song, "jianpu"),
        point.midi,
        point.cents.toFixed(2),
        point.confidence.toFixed(3),
        point.targetCharacter || "",
        point.targetNote || "",
        Number.isFinite(point.targetMidi) ? formatPitchLabel(point.targetMidi, point.targetNote, song, "jianpu") : "",
        Number.isFinite(point.targetCents) ? point.targetCents.toFixed(2) : ""
      ].join(","));
    });

    var blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "hhc-pitch-data-" + new Date().toISOString().replace(/[:.]/g, "-") + ".csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function importPracticeAudio(file) {
    var song = getSelectedSong();
    if (!song || !file) { return; }
    if (isPracticeMode()) { stopPractice(null, false); }
    var previousAsset = state.practiceAudioAssets[song.id];
    if (previousAsset) {
      URL.revokeObjectURL(previousAsset.url);
    }
    state.practiceAudioAssets[song.id] = { name: file.name, url: URL.createObjectURL(file) };
    renderSelectedSong();
    setStatus("伴奏已载入，仅在本机使用", "idle");
  }

  async function importSongChart(file) {
    if (!file) { return; }
    try {
      if (isPracticeMode()) { stopPractice(null, false); }
      var raw = JSON.parse(await file.text());
      var normalized = practiceEngine.normalizeSong(raw);
      var selected = getSelectedSong();
      if (selected && selected.requiresChart) {
        normalized.id = selected.id;
        normalized.description = "已导入逐字音高标注，可配合本地音频练唱。";
      }

      var existingIndex = state.songs.findIndex(function (song) { return song.id === normalized.id; });
      if (existingIndex >= 0) {
        state.songs[existingIndex] = normalized;
      } else {
        state.songs.push(normalized);
      }
      state.selectedSongId = normalized.id;
      renderSongOptions();
      renderSelectedSong();
      elements.songChartName.textContent = file.name;
      setStatus("逐字标注已导入：" + normalized.title, "active");
    } catch (error) {
      setStatus(error.message || "无法读取逐字标注 JSON", "error");
    } finally {
      elements.songChartInput.value = "";
    }
  }

  elements.startMicButton.addEventListener("click", startMicrophone);
  elements.stopButton.addEventListener("click", stopAll);
  elements.clearButton.addEventListener("click", clearHistory);
  elements.exportButton.addEventListener("click", exportCsv);
  elements.timeWindowSelect.addEventListener("change", drawPitchTimeline);
  elements.notationSelect.addEventListener("change", function () {
    state.renderedLyricLine = null;
    elements.notationKey.textContent = getKeyLabel();
    if (state.currentPitch) { updatePitchReadout(state.currentPitch); }
    else { resetPitchReadout(); }
    renderPracticeFrame(getPracticeTime(), true);
    drawPitchTimeline();
    setStatus("音高标注已切换为：" + elements.notationSelect.options[elements.notationSelect.selectedIndex].text, "idle");
  });
  elements.concertAInput.addEventListener("change", function () {
    elements.concertAInput.value = String(getConcertA());
    drawPitchTimeline();
  });

  elements.songSelect.addEventListener("change", function () {
    if (isPracticeMode()) { stopPractice(null, false); }
    else { stopAll(); }
    state.selectedSongId = elements.songSelect.value;
    renderSelectedSong();
    setStatus("已切换到：" + getSelectedSong().title, "idle");
  });
  elements.previewSongButton.addEventListener("click", function () { preparePractice(false); });
  elements.startPracticeButton.addEventListener("click", function () { preparePractice(true); });
  elements.stopPracticeButton.addEventListener("click", function () { stopPractice("已停止练唱", false); });
  elements.practiceAudioInput.addEventListener("change", function (event) {
    importPracticeAudio(event.target.files && event.target.files[0]);
    event.target.value = "";
  });
  elements.songChartInput.addEventListener("change", function (event) {
    importSongChart(event.target.files && event.target.files[0]);
  });

  elements.audioFileInput.addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }

    stopAll();
    clearHistory();
    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
    }
    state.objectUrl = URL.createObjectURL(file);
    elements.audioPlayer.src = state.objectUrl;
    elements.audioPlayer.hidden = false;
    elements.fileName.textContent = file.name;
    setStatus("音频已载入，请点击播放", "idle");
  });

  elements.audioPlayer.addEventListener("play", startFileAnalysis);
  elements.audioPlayer.addEventListener("pause", function () {
    if (state.mode === "file") {
      state.mode = "paused";
      cancelAnalysisFrame();
      elements.stopButton.disabled = true;
      setStatus("音频已暂停", "idle");
    }
  });
  elements.audioPlayer.addEventListener("ended", function () {
    state.mode = "idle";
    cancelAnalysisFrame();
    elements.stopButton.disabled = true;
    setStatus("音频分析完成", "idle");
  });

  elements.practiceAudioPlayer.addEventListener("ended", function () {
    if (state.mode === "practice" || state.mode === "practice-preview") {
      stopPractice("练唱完成，逐字得分已生成", state.mode === "practice");
    }
  });
  elements.practiceAudioPlayer.addEventListener("pause", function () {
    if ((state.mode === "practice" || state.mode === "practice-preview") &&
        elements.practiceAudioPlayer.currentTime > 0 &&
        !elements.practiceAudioPlayer.ended) {
      stopPractice("伴奏已暂停，练唱同步停止", false);
    }
  });

  var resizeObserver = new ResizeObserver(function () {
    drawWaveform(state.sampleBuffer);
    drawPitchTimeline();
  });
  resizeObserver.observe(elements.waveformCanvas);
  resizeObserver.observe(elements.pitchCanvas);
  resizeObserver.observe(elements.karaokeCanvas);

  window.addEventListener("beforeunload", function () {
    disconnectMicrophone();
    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
    }
    Object.keys(state.practiceAudioAssets).forEach(function (songId) {
      URL.revokeObjectURL(state.practiceAudioAssets[songId].url);
    });
  });

  window.__pitchAppTest = {
    detectPitch: detectPitch,
    frequencyToPitchInfo: frequencyToPitchInfo,
    noteNameFromMidi: noteNameFromMidi,
    formatPitchLabel: formatPitchLabel,
    practiceEngine: practiceEngine
  };

  renderSongOptions();
  renderSelectedSong();
  drawWaveform(null);
  drawPitchTimeline();
}());
