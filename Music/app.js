(function () {
  "use strict";

  var pitchEngine = window.HHCPitchEngine;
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
    emptyState: document.getElementById("emptyState")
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
    objectUrl: null
  };

  function setStatus(message, type) {
    elements.statusText.textContent = message;
    elements.statusPill.dataset.state = type || "idle";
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
  }

  async function startMicrophone() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("请通过 localhost 打开应用，并使用支持麦克风的现代浏览器");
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
        analyseCurrentBuffer(timestamp);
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
  }

  function getCurrentTime() {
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
    elements.noteName.textContent = info.note;
    elements.frequencyValue.textContent = info.frequency.toFixed(1);
    elements.tunerNeedle.style.left = (Math.max(-50, Math.min(50, cents)) + 50) + "%";
    elements.centsValue.textContent = cents === 0 ? "音准准确" : ((cents > 0 ? "+" : "") + cents + " 音分");
    elements.confidenceFill.style.width = confidencePercent + "%";
    elements.confidenceValue.textContent = confidencePercent + "%";
  }

  function resetPitchReadout() {
    elements.noteName.textContent = "--";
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
    var left = 52;
    var right = 52;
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

      context.strokeStyle = isC ? "rgba(163, 195, 219, 0.26)" : "rgba(145, 176, 201, 0.095)";
      context.lineWidth = isC ? 1.1 : 0.7;
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(width - right, y);
      context.stroke();

      if (isNatural) {
        context.fillStyle = isC ? "#b9cfdd" : "#6f899d";
        context.font = (isC ? "600 " : "400 ") + "10px Segoe UI, sans-serif";
        context.textBaseline = "middle";
        context.textAlign = "right";
        context.fillText(noteName, left - 9, y);
        context.textAlign = "left";
        context.fillText(noteName, width - right + 9, y);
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

    var rows = ["time_seconds,frequency_hz,note,midi,cents,confidence"];
    state.history.forEach(function (point) {
      rows.push([
        point.time.toFixed(3),
        point.frequency.toFixed(3),
        point.note,
        point.midi,
        point.cents.toFixed(2),
        point.confidence.toFixed(3)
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

  elements.startMicButton.addEventListener("click", startMicrophone);
  elements.stopButton.addEventListener("click", stopAll);
  elements.clearButton.addEventListener("click", clearHistory);
  elements.exportButton.addEventListener("click", exportCsv);
  elements.timeWindowSelect.addEventListener("change", drawPitchTimeline);
  elements.concertAInput.addEventListener("change", function () {
    elements.concertAInput.value = String(getConcertA());
    drawPitchTimeline();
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

  var resizeObserver = new ResizeObserver(function () {
    drawWaveform(state.sampleBuffer);
    drawPitchTimeline();
  });
  resizeObserver.observe(elements.waveformCanvas);
  resizeObserver.observe(elements.pitchCanvas);

  window.addEventListener("beforeunload", function () {
    disconnectMicrophone();
    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
    }
  });

  window.__pitchAppTest = {
    detectPitch: detectPitch,
    frequencyToPitchInfo: frequencyToPitchInfo,
    noteNameFromMidi: noteNameFromMidi
  };

  drawWaveform(null);
  drawPitchTimeline();
}());
