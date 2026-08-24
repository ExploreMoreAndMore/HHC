(function (root, factory) {
  "use strict";

  var songs = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = songs;
  }
  root.HHCSongLibrary = songs;
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var JIANPU_OFFSETS = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };

  function parseJianpuToken(token, tonicMidi) {
    var match = String(token).match(/^([1-7])([+-]?)$/);
    if (!match) {
      throw new Error("无效简谱音符：" + token);
    }
    var degree = Number(match[1]);
    var octave = match[2] === "+" ? 1 : (match[2] === "-" ? -1 : 0);
    return {
      degree: degree,
      octave: octave,
      midi: tonicMidi + JIANPU_OFFSETS[degree] + octave * 12
    };
  }

  function buildJianpuChart(lines, tonicMidi) {
    var cursor = 0.8;
    var step = 0.72;
    var noteLength = 0.62;
    var lineGap = 0.58;
    var syllables = [];

    lines.forEach(function (line, lineIndex) {
      var characters = Array.from(line.text.replace(/\s+/g, ""));
      var tokens = line.notes.trim().split(/\s+/);
      if (characters.length !== tokens.length) {
        throw new Error("《泪桥》第 " + (lineIndex + 1) + " 行歌词与简谱数量不一致");
      }

      characters.forEach(function (character, index) {
        var parsed = parseJianpuToken(tokens[index], tonicMidi);
        var isLast = index === characters.length - 1;
        syllables.push({
          char: character,
          start: Number(cursor.toFixed(2)),
          end: Number((cursor + noteLength + (isLast ? 0.28 : 0)).toFixed(2)),
          midi: parsed.midi,
          jianpuDegree: parsed.degree,
          jianpuOctave: parsed.octave,
          line: lineIndex
        });
        cursor += step;
      });
      cursor += lineGap;
    });

    return {
      syllables: syllables,
      duration: Number((cursor + 0.5).toFixed(2))
    };
  }

  var tearBridgeTonicMidi = 55; // 1=G，中央练习音区中的 G3。
  var tearBridgeChart = buildJianpuChart([
    {
      text: "无心过问你的心里我的吻厌倦我的亏欠代替",
      notes: "5- 3- 2- 1- 2- 1- 2- 3- 5- 6- 3- 6- 1 1 6 5 1 1 6"
    },
    { text: "你所爱的人", notes: "1 3 5 3 2" },
    { text: "这个时候我心落", notes: "3 3 2 3 3 7 1+" },
    { text: "花一样飘落下来", notes: "1+ 7 6 5 6 3 1" },
    { text: "顿时我的视线失去了色彩", notes: "5 1 1 6 5 1 1 1 6 2 1" },
    { text: "寂寞的人", notes: "7 7 3 3" },
    { text: "总是习惯寂寞的安稳", notes: "6 6 6 3 3 3 3 2 1" },
    { text: "至少我们直线曾经交叉过", notes: "6 5 5 2 6 5 5 3 5 7 5" },
    { text: "就像站在烈日骄阳", notes: "1+ 7 6 5 6 5 3 2" },
    { text: "大桥上", notes: "1 2 3" },
    { text: "眼泪狂奔滴落在我", notes: "1+ 7 6 5 6 5 3 2" },
    { text: "的脸庞", notes: "1 2 1" }
  ], tearBridgeTonicMidi);

  return [
    {
      id: "starlight-steps",
      title: "星光阶梯",
      artist: "HHC 原创练习",
      description: "开箱即用的逐字音准示范。没有伴奏也可以直接跟随音高轨道练唱。",
      duration: 17.2,
      source: "original",
      tonicMidi: 60,
      keyLabel: "1=C",
      syllables: [
        { char: "星", start: 0.8, end: 1.5, note: "C4", line: 0 },
        { char: "光", start: 1.6, end: 2.3, note: "D4", line: 0 },
        { char: "慢", start: 2.4, end: 3.1, note: "E4", line: 0 },
        { char: "慢", start: 3.2, end: 3.9, note: "G4", line: 0 },
        { char: "落", start: 4.0, end: 4.7, note: "E4", line: 0 },
        { char: "进", start: 4.8, end: 5.5, note: "D4", line: 0 },
        { char: "我", start: 5.6, end: 6.3, note: "C4", line: 0 },
        { char: "心", start: 6.4, end: 7.1, note: "D4", line: 0 },
        { char: "上", start: 7.2, end: 8.1, note: "E4", line: 0 },
        { char: "今", start: 9.0, end: 9.7, note: "G4", line: 1 },
        { char: "夜", start: 9.8, end: 10.5, note: "A4", line: 1 },
        { char: "跟", start: 10.6, end: 11.3, note: "G4", line: 1 },
        { char: "着", start: 11.4, end: 12.1, note: "E4", line: 1 },
        { char: "音", start: 12.2, end: 12.9, note: "D4", line: 1 },
        { char: "符", start: 13.0, end: 13.7, note: "E4", line: 1 },
        { char: "轻", start: 13.8, end: 14.5, note: "G4", line: 1 },
        { char: "轻", start: 14.6, end: 15.3, note: "D4", line: 1 },
        { char: "唱", start: 15.4, end: 16.5, note: "C4", line: 1 }
      ]
    },
    {
      id: "tear-bridge",
      title: "泪桥",
      artist: "伍佰",
      description: "根据你提供的 1=G 简谱内置主歌与副歌练习段。每字采用主音，时间为无伴奏练习节拍；导入自己的音频后可继续校准时间。",
      duration: tearBridgeChart.duration,
      source: "user-provided-score",
      tonicMidi: tearBridgeTonicMidi,
      keyLabel: "1=G",
      chartNotice: "用户提供简谱 · 主音近似对齐",
      syllables: tearBridgeChart.syllables
    }
  ];
}));
