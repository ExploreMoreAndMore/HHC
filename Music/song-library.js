(function (root, factory) {
  "use strict";

  var songs = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = songs;
  }
  root.HHCSongLibrary = songs;
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  return [
    {
      id: "starlight-steps",
      title: "星光阶梯",
      artist: "HHC 原创练习",
      description: "开箱即用的逐字音准示范。没有伴奏也可以直接跟随音高轨道练唱。",
      duration: 17.2,
      source: "original",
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
      description: "歌曲入口已准备好。请导入你合法拥有的音频和逐字音高标注 JSON 后开始练唱。",
      duration: 0,
      source: "user-import-required",
      requiresChart: true,
      syllables: []
    }
  ];
}));
