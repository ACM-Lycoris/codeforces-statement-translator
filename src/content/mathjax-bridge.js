/*
 * 运行在页面 MAIN 世界（manifest 里 "world": "MAIN"）。
 * content script 处于隔离世界，拿不到页面的 window.MathJax，故由本脚本代为排版。
 * 本脚本只做排版一件事，不接触 chrome.* API（MAIN 世界也用不了）。
 */
(function () {
  'use strict';
  document.addEventListener('cfzh:typeset', () => {
    const panel = document.getElementById('cfzh-panel');
    const finish = (ok) => document.dispatchEvent(new CustomEvent('cfzh:typeset-done', { detail: { ok } }));
    const MJ = window.MathJax;
    if (!panel || !MJ || !MJ.Hub || typeof MJ.Hub.Queue !== 'function') { finish(false); return; }
    try {
      MJ.Hub.Queue(['Typeset', MJ.Hub, panel], () => finish(true));
    } catch {
      finish(false);
    }
  });
})();
