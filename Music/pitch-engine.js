(function (root, factory) {
  "use strict";

  var engine = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = engine;
  }
  root.HHCPitchEngine = engine;
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

  function detectPitch(buffer, sampleRate) {
    var rms = 0;
    var i;
    for (i = 0; i < buffer.length; i += 1) {
      rms += buffer[i] * buffer[i];
    }
    rms = Math.sqrt(rms / buffer.length);

    if (rms < 0.012) {
      return null;
    }

    var minFrequency = 65;
    var maxFrequency = 1400;
    var minTau = Math.max(2, Math.floor(sampleRate / maxFrequency));
    var maxTau = Math.min(Math.floor(sampleRate / minFrequency), Math.floor(buffer.length / 2) - 1);
    var windowSize = Math.floor(buffer.length / 2);
    var difference = new Float32Array(maxTau + 1);

    for (var tau = 1; tau <= maxTau; tau += 1) {
      var sum = 0;
      for (i = 0; i < windowSize; i += 1) {
        var delta = buffer[i] - buffer[i + tau];
        sum += delta * delta;
      }
      difference[tau] = sum;
    }

    difference[0] = 1;
    var runningSum = 0;
    for (tau = 1; tau <= maxTau; tau += 1) {
      runningSum += difference[tau];
      difference[tau] = runningSum === 0 ? 1 : (difference[tau] * tau) / runningSum;
    }

    var threshold = 0.13;
    var selectedTau = -1;
    for (tau = minTau; tau <= maxTau; tau += 1) {
      if (difference[tau] < threshold) {
        while (tau + 1 <= maxTau && difference[tau + 1] < difference[tau]) {
          tau += 1;
        }
        selectedTau = tau;
        break;
      }
    }

    if (selectedTau < 0) {
      var bestValue = 1;
      for (tau = minTau; tau <= maxTau; tau += 1) {
        if (difference[tau] < bestValue) {
          bestValue = difference[tau];
          selectedTau = tau;
        }
      }
      if (bestValue > 0.28) {
        return null;
      }
    }

    var previous = difference[Math.max(1, selectedTau - 1)];
    var current = difference[selectedTau];
    var next = difference[Math.min(maxTau, selectedTau + 1)];
    var denominator = 2 * (2 * current - previous - next);
    var refinedTau = selectedTau;
    if (Math.abs(denominator) > 1e-9) {
      refinedTau += (next - previous) / denominator;
    }

    var frequency = sampleRate / refinedTau;
    var confidence = Math.max(0, Math.min(1, 1 - current));

    if (!Number.isFinite(frequency) || frequency < minFrequency || frequency > maxFrequency || confidence < 0.62) {
      return null;
    }

    return { frequency: frequency, confidence: confidence, rms: rms };
  }

  function frequencyToPitchInfo(frequency, concertA) {
    var referenceA = Number.isFinite(concertA) ? concertA : 440;
    var midiFloat = 69 + 12 * Math.log2(frequency / referenceA);
    var midi = Math.round(midiFloat);
    var noteFrequency = referenceA * Math.pow(2, (midi - 69) / 12);
    var cents = 1200 * Math.log2(frequency / noteFrequency);

    return {
      midi: midi,
      midiFloat: midiFloat,
      note: noteNameFromMidi(midi),
      cents: cents
    };
  }

  function noteNameFromMidi(midi) {
    var index = ((midi % 12) + 12) % 12;
    var octave = Math.floor(midi / 12) - 1;
    return NOTE_NAMES[index] + octave;
  }

  return {
    detectPitch: detectPitch,
    frequencyToPitchInfo: frequencyToPitchInfo,
    noteNameFromMidi: noteNameFromMidi
  };
}));
