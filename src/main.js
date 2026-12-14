import './style.css';

const app = document.getElementById('app');

function home() {
  app.innerHTML = `
    <h1>LED設置ARビューア Phase 0（技術検証）</h1>
    <p class="sub">2つの方式を同じ条件で試して、どちらが現場に合うか比べるためのページです。</p>
    <button class="btn big" id="go-a">方式A：AR Quick Look
      <small>iPhoneのカメラ越しに、原寸のLEDを床や壁に置く</small></button>
    <button class="btn big" id="go-b">方式B：付箋2枚で合わせる写真
      <small>壁に貼った付箋2枚と実測距離から縮尺を決め、写真にLEDを原寸で重ねて記録写真にする</small></button>
    <p class="sub">写真・カメラ映像・入力した文字は、この端末の中だけで処理し、どこにも送信しません。</p>`;
  app.querySelector('#go-a').addEventListener('click', () => open('A'));
  app.querySelector('#go-b').addEventListener('click', () => open('B'));
}

let unmount = null;

async function open(kind) {
  app.innerHTML = `<button class="btn back" id="back">← 方式の選択へ</button><div id="mode"></div>`;
  app.querySelector('#back').addEventListener('click', () => {
    unmount?.();
    unmount = null;
    home();
  });
  const mode = app.querySelector('#mode');
  mode.innerHTML = '<p class="sub">読み込み中…</p>';
  if (kind === 'A') {
    const { mountModeA } = await import('./modeA.js');
    mode.innerHTML = '';
    unmount = mountModeA(mode);
  } else {
    const { mountModeB } = await import('./modeB.js');
    mode.innerHTML = '';
    unmount = mountModeB(mode);
  }
}

home();
