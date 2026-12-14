/**
 * 键击音效：纯 WebAudio 合成，不加载任何音频文件。
 * 默认关闭，可在设置里开启（会记进 localStorage）。
 */
const Sound = (() => {
  let ctx = null;
  let enabled = false;
  let noiseBuffer = null;

  // 键击用的噪声样本只生成一次，避免每次按键都新建 buffer
  function getNoise(ac) {
    if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer;
    const length = Math.floor(ac.sampleRate * 0.02);
    const buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    }
    noiseBuffer = buffer;
    return buffer;
  }

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  // 一声短促的机械键盘敲击
  function tick(kind) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume();

    const now = ac.currentTime;
    const deep = kind === 'blip';

    // 噪声成分（敲击的"咔"）
    const noise = ac.createBufferSource();
    noise.buffer = getNoise(ac);

    const bandpass = ac.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = deep ? 900 : 1600 + Math.random() * 900;
    bandpass.Q.value = 1.2;

    const noiseGain = ac.createGain();
    noiseGain.gain.value = deep ? 0.16 : 0.1;

    // 音调成分（一点"叮"的金属感）
    const osc = ac.createOscillator();
    osc.type = 'square';
    osc.frequency.value = deep ? 420 : 1400 + Math.random() * 400;

    const toneGain = ac.createGain();
    toneGain.gain.setValueAtTime(deep ? 0.05 : 0.028, now);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, now + (deep ? 0.16 : 0.05));

    noise.connect(bandpass).connect(noiseGain).connect(ac.destination);
    osc.connect(toneGain).connect(ac.destination);

    noise.start(now);
    noise.stop(now + 0.03);
    osc.start(now);
    osc.stop(now + (deep ? 0.18 : 0.06));
  }

  function setOn(value) {
    enabled = !!value;
    if (enabled) ensure();
  }

  return { setOn, tick };
})();
