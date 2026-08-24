(function (root, factory) {
  "use strict";

  var pitchEngine = root.HHCPitchEngine;
  if (typeof module === "object" && module.exports) {
    pitchEngine = require("./pitch-engine.js");
  }

  var engine = factory(pitchEngine);
  if (typeof module === "object" && module.exports) {
    module.exports = engine;
  }
  root.HHCPracticeEngine = engine;
}(typeof globalThis !== "undefined" ? globalThis : this, function (pitchEngine) {
  "use strict";

  function noteToMidi(note) {
    if (typeof note !== "string") {
      return null;
    }

    var match = note.trim().match(/^([A-Ga-g])([#b]?)(-?\d+)$/);
    if (!match) {
      return null;
    }

    var semitones = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    var value = semitones[match[1].toUpperCase()];
    if (match[2] === "#") { value += 1; }
    if (match[2] === "b") { value -= 1; }
    return (Number(match[3]) + 1) * 12 + value;
  }

  function resolveTonicMidi(song) {
    if (song && Number.isFinite(Number(song.tonicMidi))) {
      return Math.round(Number(song.tonicMidi));
    }
    if (song) {
      var parsed = noteToMidi(song.tonic || song.keyNote);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
    return 60;
  }

  function midiToJianpu(midi, tonicMidi) {
    var roundedMidi = Math.round(Number(midi));
    var tonic = Number.isFinite(Number(tonicMidi)) ? Math.round(Number(tonicMidi)) : 60;
    if (!Number.isFinite(roundedMidi)) {
      return null;
    }

    var relative = roundedMidi - tonic;
    var octave = Math.floor(relative / 12);
    var pitchClass = ((relative % 12) + 12) % 12;
    var labels = [
      ["1", ""], ["1", "#"], ["2", ""], ["2", "#"],
      ["3", ""], ["4", ""], ["4", "#"], ["5", ""],
      ["5", "#"], ["6", ""], ["6", "#"], ["7", ""]
    ];
    var label = labels[pitchClass];
    var mark = octave > 0 ? "\u0307" : "\u0323";
    var degreeWithOctave = label[0] + (octave === 0 ? "" : mark.repeat(Math.abs(octave)));
    return {
      accidental: label[1],
      degree: Number(label[0]),
      octave: octave,
      text: label[1] + degreeWithOctave
    };
  }

  function formatPitch(midi, note, tonicMidi, mode) {
    var scientific = note || pitchEngine.noteNameFromMidi(Math.round(Number(midi)));
    var jianpu = midiToJianpu(midi, tonicMidi);
    var numeric = jianpu ? jianpu.text : "--";
    if (mode === "note") { return scientific; }
    if (mode === "both") { return numeric + " · " + scientific; }
    return numeric;
  }

  function normalizeSong(rawSong) {
    if (!rawSong || typeof rawSong !== "object") {
      throw new Error("标注文件必须是 JSON 对象");
    }

    var title = String(rawSong.title || "").trim();
    var artist = String(rawSong.artist || "未知演唱者").trim();
    if (!title) {
      throw new Error("标注文件缺少 title（歌曲名）");
    }
    if (!Array.isArray(rawSong.syllables) || !rawSong.syllables.length) {
      throw new Error("标注文件需要至少一个 syllables 逐字标注");
    }

    var syllables = rawSong.syllables.map(function (item, index) {
      var character = Array.from(String(item.char || item.text || "").trim())[0] || "·";
      var start = Number(item.start);
      var end = Number(item.end);
      var midi = Number.isFinite(Number(item.midi)) ? Number(item.midi) : noteToMidi(item.note);

      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw new Error("第 " + (index + 1) + " 个字的 start/end 无效");
      }
      if (!Number.isFinite(midi) || midi < 0 || midi > 127) {
        throw new Error("第 " + (index + 1) + " 个字缺少有效的 midi 或 note（例如 C4）");
      }

      return {
        char: character,
        start: start,
        end: end,
        midi: midi,
        note: pitchEngine.noteNameFromMidi(Math.round(midi)),
        line: Number.isFinite(Number(item.line)) ? Number(item.line) : Math.floor(index / 10)
      };
    }).sort(function (a, b) { return a.start - b.start; });

    var latestEnd = syllables.reduce(function (latest, item) { return Math.max(latest, item.end); }, 0);
    var requestedDuration = Number(rawSong.duration);
    var duration = Number.isFinite(requestedDuration) ? Math.max(requestedDuration, latestEnd) : latestEnd + 0.5;
    var id = String(rawSong.id || title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")).replace(/^-+|-+$/g, "");
    var tonicMidi = resolveTonicMidi(rawSong);

    return {
      id: id || "imported-song",
      title: title,
      artist: artist,
      description: String(rawSong.description || "用户导入的逐字音高标注"),
      duration: duration,
      source: "user-import",
      tonicMidi: tonicMidi,
      keyLabel: String(rawSong.keyLabel || ("1=" + pitchEngine.noteNameFromMidi(tonicMidi).replace(/-?\d+$/, ""))),
      syllables: syllables
    };
  }

  function prepareSong(rawSong) {
    if (!rawSong || !Array.isArray(rawSong.syllables)) {
      return rawSong;
    }

    var copy = Object.assign({}, rawSong);
    copy.syllables = rawSong.syllables.map(function (item) {
      var midi = Number.isFinite(Number(item.midi)) ? Number(item.midi) : noteToMidi(item.note);
      return Object.assign({}, item, {
        midi: midi,
        note: item.note || pitchEngine.noteNameFromMidi(Math.round(midi))
      });
    });
    return copy;
  }

  function findActiveSyllable(song, time) {
    if (!song || !song.syllables) { return -1; }
    for (var index = 0; index < song.syllables.length; index += 1) {
      var item = song.syllables[index];
      if (time >= item.start && time < item.end) {
        return index;
      }
      if (item.start > time) {
        break;
      }
    }
    return -1;
  }

  function targetCents(frequency, targetMidi, concertA) {
    var targetFrequency = (concertA || 440) * Math.pow(2, (targetMidi - 69) / 12);
    return 1200 * Math.log2(frequency / targetFrequency);
  }

  function scoreSyllable(stats, durationSeconds) {
    if (!stats || !stats.samples) {
      return 0;
    }

    var averageError = stats.absoluteCents / stats.samples;
    var pitchScore = Math.max(0, 100 - averageError * 1.18);
    var expectedSamples = Math.max(1, durationSeconds / 0.06);
    var coverage = Math.min(1, stats.samples / expectedSamples);
    return Math.round(pitchScore * (0.72 + coverage * 0.28));
  }

  function scoreTier(score) {
    if (score >= 85) { return "accurate"; }
    if (score >= 65) { return "near"; }
    return "off";
  }

  return {
    formatPitch: formatPitch,
    findActiveSyllable: findActiveSyllable,
    midiToJianpu: midiToJianpu,
    normalizeSong: normalizeSong,
    noteToMidi: noteToMidi,
    prepareSong: prepareSong,
    resolveTonicMidi: resolveTonicMidi,
    scoreSyllable: scoreSyllable,
    scoreTier: scoreTier,
    targetCents: targetCents
  };
}));
