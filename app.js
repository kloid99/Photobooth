/**
 * Photobooth — 아날로그 크리스마스 포토부스
 * 흐름:
 *  1) 입장 (붉은 벨벳 커튼 열림)
 *  2) 부스 내부 촬영 준비 -> 1장당 10초 카운트다운 8컷 촬영 -> 하단 1열 8칸 필름 나열
 *  3) 8장 중 4장 선택 -> 6종 크리스마스 배경지/테마/색감/메시지 꾸미기 -> 2×6인치(600×1800px) PNG 저장
 */

(() => {
  'use strict';

  const TOTAL_SHOTS = 8;
  const PICK_LIMIT = 4;
  const SECONDS_PER_SHOT = 10;

  // 8가지 크리스마스 포즈 가이드
  const POSES = [
    { en: 'tell me baby', ko: '"Tell me baby..." 입가에 손을 모아 비밀 속삭이기', icon: '❄' },
    { en: 'snowy heart', ko: '볼 옆에 작은 손하트 만들어 미소 짓기', icon: '♡' },
    { en: 'santa wink', ko: '산타처럼 윙크하며 브이 포즈', icon: '✦' },
    { en: 'warm cocoa', ko: '따뜻한 코코아를 두 손으로 감싸 쥔 듯한 포즈', icon: '☕' },
    { en: 'peace & joy', ko: '양손으로 반짝반짝 꽃받침 만들기', icon: '✧' },
    { en: 'winter magic', ko: '눈송이를 받아내는 듯한 설레는 표정', icon: '❅' },
    { en: 'ribbon smile', ko: '선물 리본처럼 머리 위로 귀엽게 포즈', icon: '🎀' },
    { en: 'merry noel', ko: '마지막 컷! 가장 환한 크리스마스 미소', icon: '🎄' },
  ];

  const FILTER_CSS = {
    'bw-soft': 'grayscale(1) contrast(1.12) brightness(1.06)',
    none: 'none',
    'frost-film': 'contrast(1.05) saturate(0.86) hue-rotate(8deg) brightness(1.06)',
    'warm-holiday': 'contrast(1.06) saturate(1.12) sepia(0.18) brightness(1.03)',
  };

  const TONE_CSS = {
    original: 'none',
    bw: 'grayscale(1) contrast(1.12) brightness(1.04)',
    frost: 'contrast(1.04) saturate(0.84) hue-rotate(10deg) brightness(1.06)',
  };

  const BEAUTY_LEVELS = [
    { key: 'off', label: '피부 보정 · 끄기', alpha: 0, blurScale: 0.4, toneLift: 1.0 },
    { key: 'soft', label: '피부 보정 · 약하게', alpha: 0.22, blurScale: 0.34, toneLift: 1.02 },
    { key: 'bright', label: '피부 보정 · 보통', alpha: 0.35, blurScale: 0.26, toneLift: 1.04 },
  ];

  // MediaPipe 468 얼굴 랜드마크 표준 폴리곤 (얼굴 피부만 인식하고 눈·눈썹·입술은 보호)
  const FACE_OVAL_IDX = [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
    397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
    172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  ];
  const EXCLUDE_REGIONS_IDX = [
    // 왼쪽 눈
    [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
    // 오른쪽 눈
    [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398],
    // 왼쪽 눈썹
    [70, 63, 105, 66, 107, 55, 65, 52, 53, 46],
    // 오른쪽 눈썹
    [300, 293, 334, 296, 336, 285, 295, 282, 283, 276],
    // 입술
    [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146],
  ];

  const state = {
    stage: 'entrance', // 'entrance' | 'studio' | 'paper'
    mode: 'webcam', // 'webcam' | 'demo' | 'upload'
    facingMode: 'user', // 'user' | 'environment'
    stream: null,
    demoAnimId: null,
    liveBeautyId: null,
    faceLandmarker: null,
    faceModelState: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
    lastFaceLandmarks: null,
    filter: 'none',
    beauty: 'soft', // 'off' | 'soft' | 'bright'
    mirrored: true,

    photos: [],
    isShooting: false,
    isPaused: false,
    countdown: SECONDS_PER_SHOT,
    timerId: null,
    nextTimeoutId: null,

    selectedIndices: [],
    theme: 'nordic-knit',
    tone: 'original',
    line1: 'Merry Christmas',
    line2: '따뜻하고 포근한 겨울 보내세요 · 2026.12.25',
  };

  const el = {
    snowCanvas: document.getElementById('snow-canvas'),

    // Stage 1
    stageEntrance: document.getElementById('stage-entrance'),
    curtainDoor: document.getElementById('curtain-door'),
    btnEnterBooth: document.getElementById('btn-enter-booth'),
    btnEnterDemo: document.getElementById('btn-enter-demo'),
    inputUploadPhotos: document.getElementById('input-upload-photos'),
    entranceStatusNote: document.getElementById('entrance-status-note'),

    // Stage 2
    stageStudio: document.getElementById('stage-studio'),
    poseEnTitle: document.getElementById('pose-en-title'),
    poseKoDesc: document.getElementById('pose-ko-desc'),
    studioShotNow: document.getElementById('studio-shot-now'),
    filterBtns: document.querySelectorAll('[data-filter]'),
    btnBeautyToggle: document.getElementById('btn-beauty-toggle'),
    btnMirrorToggle: document.getElementById('btn-mirror-toggle'),
    btnSwitchCamera: document.getElementById('btn-switch-camera'),
    monitorRecLed: document.getElementById('monitor-rec-led'),
    webcamVideo: document.getElementById('webcam-video'),
    beautyLiveCanvas: document.getElementById('beauty-live-canvas'),
    demoCanvas: document.getElementById('demo-canvas'),
    flashOverlay: document.getElementById('flash-overlay'),
    countdownOverlay: document.getElementById('countdown-overlay'),
    countdownBadge: document.querySelector('#countdown-overlay .countdown-badge'),
    countdownNum: document.getElementById('countdown-num'),
    countdownSub: document.getElementById('countdown-sub'),
    readyOverlay: document.getElementById('ready-overlay'),
    readyOverlayText: document.getElementById('ready-overlay-text'),
    btnStartShooting: document.getElementById('btn-start-shooting'),
    nextPoseIcon: document.getElementById('next-pose-icon'),
    nextPoseTitle: document.getElementById('next-pose-title'),
    nextPoseTip: document.getElementById('next-pose-tip'),
    btnSnapNow: document.getElementById('btn-snap-now'),
    btnPauseShoot: document.getElementById('btn-pause-shoot'),
    btnFinishToPick: document.getElementById('btn-finish-to-pick'),
    bottomFilmRow: document.getElementById('bottom-film-row'),
    btnExitBooth: document.getElementById('btn-exit-booth'),
    btnResetShots: document.getElementById('btn-reset-shots'),

    // Stage 3
    stagePaper: document.getElementById('stage-paper'),
    cardPreviewCanvas: document.getElementById('card-preview-canvas'),
    pickCountTag: document.getElementById('pick-count-tag'),
    pickStripGrid: document.getElementById('pick-strip-grid'),
    paperSwatches: document.querySelectorAll('.paper-swatch'),
    tonePills: document.querySelectorAll('.tone-pill'),
    inputCardLine1: document.getElementById('input-card-line1'),
    inputCardLine2: document.getElementById('input-card-line2'),
    btnDownloadCard: document.getElementById('btn-download-card'),
    btnShareCard: document.getElementById('btn-share-card'),
    btnRetake8Poses: document.getElementById('btn-retake-8poses'),

    workCanvas: document.getElementById('work-canvas'),
  };

  /* ========================================================================
     효과음 (카운트다운 비프 & 셔터음)
     ======================================================================== */
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTick(freq = 640) {
    try {
      ensureAudio();
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.08);
    } catch {
      // 무시
    }
  }

  function playShutter() {
    try {
      ensureAudio();
      if (!audioCtx) return;
      const len = audioCtx.sampleRate * 0.11;
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.16)) * 0.34;
      }
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1750;
      src.connect(filter);
      filter.connect(audioCtx.destination);
      src.start();
    } catch {
      // 무시
    }
  }

  /* ========================================================================
     은은한 눈송이 캔버스 (입장 화면에서 특히 서리 겨울 분위기 연출)
     ======================================================================== */
  function initSnow() {
    const canvas = el.snowCanvas;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let flakes = [];

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(64, Math.max(28, Math.floor(w / 24)));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1 + Math.random() * 2.4,
        vy: 0.35 + Math.random() * 0.8,
        vx: -0.25 + Math.random() * 0.5,
        alpha: 0.25 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      }));
    }

    function step() {
      ctx.clearRect(0, 0, w, h);
      // 3단계 크림 니트 테이블에서는 눈을 아주 약하게 처리
      const opacityScale = state.stage === 'paper' ? 0.25 : state.stage === 'studio' ? 0.45 : 1;
      for (const f of flakes) {
        if (!reduced) {
          f.y += f.vy;
          f.phase += 0.014;
          f.x += f.vx + Math.sin(f.phase) * 0.3;
          if (f.y > h + 6) {
            f.y = -6;
            f.x = Math.random() * w;
          }
          if (f.x > w + 6) f.x = -6;
          if (f.x < -6) f.x = w + 6;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha * opacityScale})`;
        ctx.fill();
      }
      if (!reduced) requestAnimationFrame(step);
    }

    resize();
    step();
    window.addEventListener('resize', resize);
  }

  /* ========================================================================
     스테이지 전환
     ======================================================================== */
  function setStage(next) {
    state.stage = next;

    el.stageEntrance.classList.toggle('is-active', next === 'entrance');
    el.stageStudio.classList.toggle('is-active', next === 'studio');
    el.stagePaper.classList.toggle('is-active', next === 'paper');

    document.body.classList.remove('bg-frost-knit', 'bg-holiday-knit', 'bg-cream-knit');
    if (next === 'entrance') {
      document.body.classList.add('bg-frost-knit');
      el.curtainDoor.classList.remove('is-opening');
      stopTimers();
      stopDemoAnim();
      stopLiveBeautyLoop();
      stopWebcam();
    } else if (next === 'studio') {
      document.body.classList.add('bg-holiday-knit');
      syncWebcamDisplayMode();
    } else if (next === 'paper') {
      document.body.classList.add('bg-cream-knit');
      stopTimers();
      stopDemoAnim();
      stopLiveBeautyLoop();
      if (state.selectedIndices.length === 0 && state.photos.length >= PICK_LIMIT) {
        state.selectedIndices = [0, 1, 2, 3];
      }
      renderPickGrid();
      renderCardPreview();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ========================================================================
     STAGE 1 -> 2: 커튼 열기 & 카메라 / 데모 부스 입장
     ======================================================================== */
  function openCurtainAndEnter(callback) {
    ensureAudio();
    el.curtainDoor.classList.add('is-opening');
    setTimeout(() => {
      callback();
    }, 680);
  }

  async function openCameraStream(facingMode) {
    stopWebcam();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
    state.stream = stream;
    state.facingMode = facingMode;
    el.webcamVideo.srcObject = stream;
    // 전면 카메라일 때만 기본 좌우 반전
    state.mirrored = facingMode === 'user';
    el.btnMirrorToggle.classList.toggle('is-active', state.mirrored);
    el.btnMirrorToggle.setAttribute('aria-pressed', String(state.mirrored));
    el.btnMirrorToggle.textContent = state.mirrored ? '좌우 반전 켜짐' : '좌우 반전 꺼짐';
    el.webcamVideo.classList.toggle('is-mirrored', state.mirrored);
  }

  async function updateCameraSwitchVisibility() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
      el.btnSwitchCamera.classList.toggle('hidden', state.mode !== 'webcam' || (videoInputs.length < 2 && !isTouchDevice));
    } catch {
      el.btnSwitchCamera.classList.add('hidden');
    }
  }

  async function enterWebcamBooth() {
    el.entranceStatusNote.textContent = '커튼을 열고 카메라를 준비하는 중입니다...';

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      el.entranceStatusNote.textContent =
        '이 브라우저에서는 웹캠을 사용할 수 없습니다. 아래 "웹캠 없이 체험 부스 들어가기"를 이용해 보세요.';
      return;
    }

    try {
      await openCameraStream('user');

      openCurtainAndEnter(() => {
        state.mode = 'webcam';
        el.webcamVideo.classList.remove('hidden');
        el.demoCanvas.classList.add('hidden');
        updateCameraSwitchVisibility();
        resetStudio();
        setStage('studio');
      });
    } catch {
      el.entranceStatusNote.textContent =
        '카메라 권한을 얻을 수 없어 웹캠에 연결하지 못했습니다. "웹캠 없이 체험 부스 들어가기" 또는 사진 올리기를 이용해 주세요.';
    }
  }

  function enterDemoBooth() {
    stopWebcam();
    openCurtainAndEnter(() => {
      state.mode = 'demo';
      el.webcamVideo.classList.add('hidden');
      el.demoCanvas.classList.remove('hidden');
      el.btnSwitchCamera.classList.add('hidden');
      resetStudio();
      setStage('studio');
      startDemoAnim();
    });
  }

  function stopWebcam() {
    stopLiveBeautyLoop();
    if (state.stream) {
      state.stream.getTracks().forEach((t) => t.stop());
      state.stream = null;
    }
    el.webcamVideo.srcObject = null;
  }

  // 실시간 뷰파인더에서도 잡티 보정 결과를 바로 확인할 수 있도록 캔버스 프리뷰 루프 운영
  function stopLiveBeautyLoop() {
    if (state.liveBeautyId) {
      cancelAnimationFrame(state.liveBeautyId);
      state.liveBeautyId = null;
    }
  }

  // MediaPipe Face Landmarker AI 모델 비동기 로드 (최대 4명 얼굴 피부 동시 인식)
  async function ensureFaceLandmarker() {
    if (state.faceLandmarker) return state.faceLandmarker;
    if (state.faceModelState === 'loading') return null;
    state.faceModelState = 'loading';
    try {
      const visionMod = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14');
      const fileset = await visionMod.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      const createOpts = (delegate) => ({
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          delegate,
        },
        runningMode: 'IMAGE',
        numFaces: 4,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
      });
      try {
        state.faceLandmarker = await visionMod.FaceLandmarker.createFromOptions(fileset, createOpts('GPU'));
      } catch {
        state.faceLandmarker = await visionMod.FaceLandmarker.createFromOptions(fileset, createOpts('CPU'));
      }
      state.faceModelState = 'ready';
      return state.faceLandmarker;
    } catch {
      state.faceModelState = 'error';
      return null;
    }
  }

  function syncWebcamDisplayMode() {
    if (state.mode !== 'webcam') {
      stopLiveBeautyLoop();
      el.beautyLiveCanvas.classList.add('hidden');
      return;
    }
    const useLiveBeauty = state.stage === 'studio' && state.beauty !== 'off';
    el.webcamVideo.classList.remove('hidden');
    if (useLiveBeauty) {
      ensureFaceLandmarker();
      el.beautyLiveCanvas.classList.remove('hidden');
      startLiveBeautyLoop();
    } else {
      stopLiveBeautyLoop();
      el.beautyLiveCanvas.classList.add('hidden');
    }
    applyFilterToPreview();
  }

  function startLiveBeautyLoop() {
    stopLiveBeautyLoop();
    const canvas = el.beautyLiveCanvas;
    const lw = 480;
    const lh = 360;
    canvas.width = lw;
    canvas.height = lh;
    const ctx = canvas.getContext('2d');
    let lastDraw = 0;
    let lastDetect = 0;

    function tick(now) {
      if (state.stage !== 'studio' || state.mode !== 'webcam' || state.beauty === 'off') {
        stopLiveBeautyLoop();
        return;
      }
      if (now - lastDraw >= 36 && el.webcamVideo.readyState >= 2) {
        lastDraw = now;
        const vw = el.webcamVideo.videoWidth || lw;
        const vh = el.webcamVideo.videoHeight || lh;
        const srcRatio = vw / vh;
        const dstRatio = lw / lh;
        let sx = 0;
        let sy = 0;
        let sw = vw;
        let sh = vh;
        if (srcRatio > dstRatio) {
          sw = vh * dstRatio;
          sx = (vw - sw) / 2;
        } else {
          sh = vw / dstRatio;
          sy = (vh - sh) / 2;
        }
        ctx.save();
        if (state.mirrored) {
          ctx.translate(lw, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(el.webcamVideo, sx, sy, sw, sh, 0, 0, lw, lh);
        ctx.restore();

        // AI 얼굴 랜드마크 추적 (약 120ms 간격으로 갱신해 부드럽고 쾌적한 프레임 유지)
        if (state.faceLandmarker && now - lastDetect >= 120) {
          lastDetect = now;
          try {
            const res = state.faceLandmarker.detect(canvas);
            state.lastFaceLandmarks = res && res.faceLandmarks && res.faceLandmarks.length ? res.faceLandmarks : null;
          } catch {
            // 무시
          }
        }

        if (state.lastFaceLandmarks) {
          applyFaceSkinMaskRetouch(ctx, lw, lh, state.lastFaceLandmarks, getBeautyPreset());
        }
      }
      state.liveBeautyId = requestAnimationFrame(tick);
    }

    state.liveBeautyId = requestAnimationFrame(tick);
  }

  /* ========================================================================
     데모 모드 가상 카메라 (크리스마스 포토씬 8종)
     ======================================================================== */
  const DEMO_SCENES = [
    { top: '#2b4760', bot: '#152738', label: 'tell me baby', sub: '겨울밤 포토부스 01' },
    { top: '#21483b', bot: '#122922', label: 'snowy heart', sub: '크리스마스 트리 02' },
    { top: '#73202b', bot: '#3d0e15', label: 'santa wink', sub: '홀리데이 리본 03' },
    { top: '#29405e', bot: '#152236', label: 'warm cocoa', sub: '서리 낀 창가 04' },
    { top: '#4a2b4f', bot: '#251429', label: 'peace & joy', sub: '별빛이 내리는 밤 05' },
    { top: '#254a54', bot: '#12282e', label: 'winter magic', sub: '첫눈 오는 날 06' },
    { top: '#6d2d34', bot: '#381318', label: 'ribbon smile', sub: '선물 같은 순간 07' },
    { top: '#1d3752', bot: '#0e1d2e', label: 'merry noel', sub: '메리 크리스마스 08' },
  ];

  function startDemoAnim() {
    stopDemoAnim();
    const canvas = el.demoCanvas;
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    let t = 0;

    function draw() {
      t += 0.028;
      const idx = Math.min(state.photos.length, DEMO_SCENES.length - 1);
      const s = DEMO_SCENES[idx];

      const g = ctx.createLinearGradient(0, 0, 800, 600);
      g.addColorStop(0, s.top);
      g.addColorStop(1, s.bot);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 800, 600);

      // 은은한 보케 빛
      for (let i = 0; i < 16; i++) {
        const bx = ((i * 89 + t * 14) % 860) - 30;
        const by = 60 + ((i * 67) % 480) + Math.sin(t + i) * 8;
        const br = 8 + (i % 4) * 9;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 250, 240, ${0.06 + (i % 3) * 0.04})`;
        ctx.fill();
      }

      // 빈티지 포토부스 인물 실루엣 & 산타모자 일러스트
      ctx.save();
      ctx.translate(400, 320 + Math.sin(t * 1.8) * 5);

      // 원형 스포트라이트
      ctx.beginPath();
      ctx.arc(0, -25, 130, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 250, 242, 0.12)';
      ctx.fill();

      // 산타 모자 + 눈사람 캐릭터 느낌의 깔끔한 겨울 아이콘
      ctx.fillStyle = 'rgba(255, 252, 247, 0.92)';
      ctx.beginPath();
      ctx.arc(0, -28, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 62, 72, Math.PI, Math.PI * 2);
      ctx.fill();

      // 표정
      ctx.fillStyle = '#241b18';
      ctx.beginPath();
      ctx.arc(-16, -34, 4.5, 0, Math.PI * 2);
      ctx.arc(16, -34, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -22, 12, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#241b18';
      ctx.stroke();

      // 산타 모자
      ctx.fillStyle = '#a8222f';
      ctx.beginPath();
      ctx.moveTo(-44, -56);
      ctx.lineTo(4, -124);
      ctx.lineTo(44, -56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-48, -64, 96, 16, 8);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(4, -124, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // 하단 씬 캡션
      ctx.fillStyle = '#f8f0e4';
      ctx.font = '600 34px "Cormorant Garamond", serif';
      ctx.textAlign = 'center';
      ctx.fillText(s.label, 400, 495);

      ctx.fillStyle = 'rgba(248, 240, 228, 0.78)';
      ctx.font = '500 18px "Gowun Batang", serif';
      ctx.fillText(s.sub, 400, 534);

      state.demoAnimId = requestAnimationFrame(draw);
    }

    draw();
  }

  function stopDemoAnim() {
    if (state.demoAnimId) {
      cancelAnimationFrame(state.demoAnimId);
      state.demoAnimId = null;
    }
  }

  /* ========================================================================
     STAGE 2: 촬영 준비 -> 1장당 10초 8컷 촬영 & 하단 1열 8칸 필름
     ======================================================================== */
  function resetStudio() {
    stopTimers();
    state.photos = [];
    state.selectedIndices = [];
    el.readyOverlay.classList.remove('hidden');
    el.readyOverlayText.innerHTML = '1장당 10초 동안 포즈를 취하며<br />총 8장의 사진을 촬영합니다.';
    el.btnStartShooting.textContent = '촬영 준비 완료 · 시작하기';
    el.monitorRecLed.classList.remove('is-live');
    updatePoseGuides();
    renderBottomFilmRow();
    updateStudioButtons();
  }

  function getBeautyPreset() {
    return BEAUTY_LEVELS.find((b) => b.key === state.beauty) || BEAUTY_LEVELS[0];
  }

  function applyFilterToPreview() {
    const baseFilter = FILTER_CSS[state.filter] && FILTER_CSS[state.filter] !== 'none' ? FILTER_CSS[state.filter] : 'none';
    [el.webcamVideo, el.demoCanvas, el.beautyLiveCanvas].forEach((node) => {
      node.classList.remove('filter-bw-soft', 'filter-frost-film', 'filter-warm-holiday');
      node.style.filter = baseFilter;
    });
  }

  function updatePoseGuides() {
    const currentIdx = Math.min(state.photos.length, TOTAL_SHOTS - 1);
    const currentPose = POSES[currentIdx];
    const nextPose = POSES[Math.min(currentIdx + 1, TOTAL_SHOTS - 1)];

    el.studioShotNow.textContent = String(Math.min(state.photos.length + 1, TOTAL_SHOTS));

    if (state.photos.length >= TOTAL_SHOTS) {
      el.poseEnTitle.textContent = 'all 8 poses done!';
      el.poseKoDesc.textContent = '8장 촬영이 모두 끝났어요. 이제 마음에 드는 4장을 골라 볼까요?';
    } else if (!state.isShooting && state.photos.length === 0) {
      el.poseEnTitle.textContent = currentPose.en;
      el.poseKoDesc.textContent = '준비가 되면 촬영을 시작해 주세요 (1장당 10초)';
    } else {
      el.poseEnTitle.textContent = currentPose.en;
      el.poseKoDesc.textContent = currentPose.ko;
    }

    el.nextPoseIcon.textContent = nextPose.icon;
    el.nextPoseTitle.textContent = '';
    el.nextPoseTip.textContent =
      state.photos.length >= TOTAL_SHOTS - 1
        ? '8장을 모두 찍으면 배경지와 색상을 고를 수 있어요'
        : nextPose.ko;
  }

  function renderBottomFilmRow() {
    el.bottomFilmRow.innerHTML = '';
    for (let i = 0; i < TOTAL_SHOTS; i++) {
      const slot = document.createElement('div');
      const isFilled = Boolean(state.photos[i]);
      const isCurrent = i === state.photos.length && state.photos.length < TOTAL_SHOTS;
      const isJustShot = isFilled && i === state.photos.length - 1;

      slot.className =
        'film-thumb-slot' +
        (isFilled ? ' is-filled' : '') +
        (isCurrent ? ' is-current' : '') +
        (isJustShot ? ' is-just-shot' : '');

      if (isFilled) {
        const img = document.createElement('img');
        img.src = state.photos[i];
        img.alt = `${i + 1}번째 촬영 사진`;
        slot.appendChild(img);

        const num = document.createElement('span');
        num.className = 'film-thumb-num';
        num.textContent = String(i + 1);
        slot.appendChild(num);
      } else {
        slot.textContent = String(i + 1);
      }

      el.bottomFilmRow.appendChild(slot);
    }
  }

  function updateStudioButtons() {
    const done = state.photos.length >= TOTAL_SHOTS;
    el.btnSnapNow.classList.toggle('hidden', !state.isShooting || done);
    el.btnPauseShoot.classList.toggle('hidden', !state.isShooting || done);
    el.btnPauseShoot.textContent = state.isPaused ? '카운트다운 재개' : '일시정지';
    el.btnFinishToPick.classList.toggle('hidden', state.photos.length < PICK_LIMIT);
  }

  function stopTimers() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    if (state.nextTimeoutId) {
      clearTimeout(state.nextTimeoutId);
      state.nextTimeoutId = null;
    }
    state.isShooting = false;
    state.isPaused = false;
    el.countdownOverlay.classList.add('hidden');
    if (el.countdownBadge) el.countdownBadge.classList.remove('is-urgent');
    el.countdownSub.classList.add('hidden');
    el.monitorRecLed.classList.remove('is-live');
  }

  function beginShotCountdown() {
    if (state.photos.length >= TOTAL_SHOTS) return;
    ensureAudio();
    stopTimers();

    el.readyOverlay.classList.add('hidden');
    state.isShooting = true;
    state.isPaused = false;
    state.countdown = SECONDS_PER_SHOT;

    el.monitorRecLed.classList.add('is-live');
    el.countdownOverlay.classList.remove('hidden');
    el.countdownSub.classList.remove('hidden');
    updatePoseGuides();
    updateCountdownUI();
    updateStudioButtons();

    state.timerId = setInterval(() => {
      if (state.isPaused) return;

      state.countdown -= 1;
      if (state.countdown <= 0) {
        clearInterval(state.timerId);
        state.timerId = null;
        takeShot();
      } else {
        updateCountdownUI();
        if (state.countdown <= 3) {
          playTick(state.countdown === 1 ? 880 : 660);
        }
      }
    }, 1000);
  }

  function updateCountdownUI() {
    el.countdownNum.textContent = String(state.countdown);
    if (el.countdownBadge) {
      el.countdownBadge.classList.toggle('is-urgent', state.countdown > 0 && state.countdown <= 3);
    }
    if (state.countdown > 6) {
      el.countdownSub.textContent = `${state.photos.length + 1}번째 사진 · 편하게 포즈를 잡아 주세요`;
    } else if (state.countdown > 3) {
      el.countdownSub.textContent = '표정을 준비해 주세요';
    } else {
      el.countdownSub.textContent = '카메라를 봐 주세요!';
    }
  }

  // iOS Safari 등에서 ctx.filter 미지원 시 픽셀 단위로 필터 적용
  function supportsCanvasFilter(ctx) {
    return typeof ctx.filter === 'string';
  }

  function applyPixelFilterFallback(ctx, x, y, w, h, mode) {
    if (!mode || mode === 'none' || mode === 'original') return;
    try {
      const imgData = ctx.getImageData(x, y, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i];
        let g = d[i + 1];
        let b = d[i + 2];
        if (mode === 'bw-soft' || mode === 'bw') {
          const gray = Math.min(255, (0.299 * r + 0.587 * g + 0.114 * b) * 1.05);
          const c = Math.min(255, Math.max(0, (gray - 128) * 1.12 + 128));
          d[i] = d[i + 1] = d[i + 2] = c;
        } else if (mode === 'frost-film' || mode === 'frost') {
          d[i] = Math.min(255, r * 0.96 + 6);
          d[i + 1] = Math.min(255, g * 1.01 + 6);
          d[i + 2] = Math.min(255, b * 1.08 + 10);
        } else if (mode === 'warm-holiday') {
          d[i] = Math.min(255, r * 1.08 + 8);
          d[i + 1] = Math.min(255, g * 1.02 + 3);
          d[i + 2] = Math.min(255, b * 0.92);
        }
      }
      ctx.putImageData(imgData, x, y);
    } catch {
      // 보안 제한 시 무시
    }
  }

  // 재사용 오프스크린 캔버스 (실시간 프레임 메모리 낭비 방지)
  const beautyCache = {
    mask: document.createElement('canvas'),
    feather: document.createElement('canvas'),
    smooth: document.createElement('canvas'),
    tmp1: document.createElement('canvas'),
    tmp2: document.createElement('canvas'),
  };

  function traceLandmarkPolygon(ctx, landmarks, indices, w, h) {
    if (!landmarks || !indices.length) return;
    ctx.beginPath();
    indices.forEach((idx, i) => {
      const pt = landmarks[idx];
      if (!pt) return;
      const x = pt.x * w;
      const y = pt.y * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  // AI 얼굴 랜드마크 기반 순수 얼굴 피부 마스크 보정
  // - 배경·옷·머리카락은 0% 건드리고, 오직 얼굴 윤곽 내부(눈·눈썹·입술 제외) 피부만 부드럽게 잡티 완화 & 톤업
  function applyFaceSkinMaskRetouch(ctx, w, h, faces, preset) {
    if (!preset || preset.key === 'off' || !faces || !faces.length) return;
    try {
      // 1) 얼굴 피부 마스크 생성 (얼굴 외곽 채우기 -> 눈·눈썹·입술 정교하게 파내기)
      const mask = beautyCache.mask;
      if (mask.width !== w || mask.height !== h) {
        mask.width = w;
        mask.height = h;
      }
      const mCtx = mask.getContext('2d');
      mCtx.clearRect(0, 0, w, h);

      faces.forEach((landmarks) => {
        mCtx.save();
        mCtx.globalCompositeOperation = 'source-over';
        mCtx.fillStyle = '#ffffff';
        traceLandmarkPolygon(mCtx, landmarks, FACE_OVAL_IDX, w, h);
        mCtx.fill();

        // 눈·눈썹·입술은 보호 영역으로 제외 (약간 여유 있게 파내어 속눈썹·입술선까지 또렷하게 유지)
        mCtx.globalCompositeOperation = 'destination-out';
        mCtx.fillStyle = '#000000';
        mCtx.strokeStyle = '#000000';
        mCtx.lineJoin = 'round';
        mCtx.lineWidth = Math.max(4, w * 0.011);
        EXCLUDE_REGIONS_IDX.forEach((region) => {
          traceLandmarkPolygon(mCtx, landmarks, region, w, h);
          mCtx.fill();
          mCtx.stroke();
        });
        mCtx.restore();
      });

      // 마스크 가장자리를 부드럽게 페더링 (경계선이 전혀 티 나지 않도록)
      const feather = beautyCache.feather;
      if (feather.width !== w || feather.height !== h) {
        feather.width = w;
        feather.height = h;
      }
      const fCtx = feather.getContext('2d');
      fCtx.clearRect(0, 0, w, h);
      const canFilter = supportsCanvasFilter(fCtx);
      if (canFilter) {
        fCtx.filter = `blur(${Math.max(6, Math.round(w * 0.02))}px)`;
        fCtx.drawImage(mask, 0, 0);
        fCtx.filter = 'none';
      } else {
        // iOS Safari 등에서 filter 미지원 시 축소-확대 페더링
        const fw = Math.max(8, Math.round(w * 0.12));
        const fh = Math.max(8, Math.round(h * 0.12));
        const ft = beautyCache.tmp1;
        ft.width = fw;
        ft.height = fh;
        const ftCtx = ft.getContext('2d');
        ftCtx.clearRect(0, 0, fw, fh);
        ftCtx.drawImage(mask, 0, 0, fw, fh);
        fCtx.imageSmoothingEnabled = true;
        fCtx.drawImage(ft, 0, 0, w, h);
      }

      // 2) 아주 은은한 소프트 스무딩 레이어 (피부 결을 살리면서 미세하게만 정돈)
      const s1 = preset.blurScale;
      const tmp1 = beautyCache.tmp1;
      tmp1.width = Math.max(12, Math.round(w * s1));
      tmp1.height = Math.max(12, Math.round(h * s1));
      const t1 = tmp1.getContext('2d');
      t1.imageSmoothingEnabled = true;
      t1.imageSmoothingQuality = 'high';
      t1.drawImage(ctx.canvas, 0, 0, tmp1.width, tmp1.height);

      const smooth = beautyCache.smooth;
      if (smooth.width !== w || smooth.height !== h) {
        smooth.width = w;
        smooth.height = h;
      }
      const sCtx = smooth.getContext('2d');
      sCtx.clearRect(0, 0, w, h);
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      if (supportsCanvasFilter(sCtx)) {
        sCtx.filter = `brightness(${preset.toneLift}) contrast(0.99) saturate(1.01)`;
      }
      sCtx.drawImage(tmp1, 0, 0, w, h);
      if (supportsCanvasFilter(sCtx)) {
        sCtx.filter = 'none';
      }

      // 3) 매끈한 피부 레이어를 AI 얼굴 피부 마스크로만 정확히 오려내기
      sCtx.save();
      sCtx.globalCompositeOperation = 'destination-in';
      sCtx.drawImage(feather, 0, 0);
      sCtx.restore();

      // 4) 원본 위에 얼굴 피부 영역만 자연스럽게 블렌딩!
      ctx.save();
      ctx.globalAlpha = preset.alpha;
      ctx.drawImage(smooth, 0, 0);
      ctx.restore();
    } catch {
      // 무시
    }
  }

  function takeShot() {
    playShutter();
    el.flashOverlay.classList.remove('is-flashing');
    void el.flashOverlay.offsetWidth;
    el.flashOverlay.classList.add('is-flashing');

    const work = el.workCanvas;
    const tw = 800;
    const th = 600;
    work.width = tw;
    work.height = th;
    const ctx = work.getContext('2d');
    const canFilter = supportsCanvasFilter(ctx);

    // 1) 원본 프레임 캡처
    ctx.save();
    if (state.mode === 'webcam' && el.webcamVideo.readyState >= 2) {
      const vw = el.webcamVideo.videoWidth || 800;
      const vh = el.webcamVideo.videoHeight || 600;
      const srcRatio = vw / vh;
      const dstRatio = tw / th;
      let sx = 0;
      let sy = 0;
      let sw = vw;
      let sh = vh;
      if (srcRatio > dstRatio) {
        sw = vh * dstRatio;
        sx = (vw - sw) / 2;
      } else {
        sh = vw / dstRatio;
        sy = (vh - sh) / 2;
      }
      if (state.mirrored) {
        ctx.translate(tw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(el.webcamVideo, sx, sy, sw, sh, 0, 0, tw, th);
    } else {
      ctx.drawImage(el.demoCanvas, 0, 0, tw, th);
    }
    ctx.restore();

    // 2) AI 얼굴 피부 영역만 정확히 감지해서 잡티 완화 & 톤업 적용
    if (state.beauty !== 'off' && state.faceLandmarker && state.mode === 'webcam') {
      try {
        const res = state.faceLandmarker.detect(work);
        const faces = res && res.faceLandmarks && res.faceLandmarks.length ? res.faceLandmarks : state.lastFaceLandmarks;
        if (faces && faces.length) {
          applyFaceSkinMaskRetouch(ctx, tw, th, faces, getBeautyPreset());
        }
      } catch {
        // 무시
      }
    }

    // 3) 선택한 컬러/흑백 필터 후처리 적용
    if (state.filter !== 'none') {
      if (canFilter) {
        const filtered = document.createElement('canvas');
        filtered.width = tw;
        filtered.height = th;
        const fCtx = filtered.getContext('2d');
        fCtx.filter = FILTER_CSS[state.filter] || 'none';
        fCtx.drawImage(work, 0, 0);
        ctx.clearRect(0, 0, tw, th);
        ctx.drawImage(filtered, 0, 0);
      } else {
        applyPixelFilterFallback(ctx, 0, 0, tw, th, state.filter);
      }
    }

    state.photos.push(work.toDataURL('image/jpeg', 0.92));
    el.countdownOverlay.classList.add('hidden');
    if (el.countdownBadge) el.countdownBadge.classList.remove('is-urgent');
    el.countdownSub.classList.add('hidden');
    renderBottomFilmRow();
    updatePoseGuides();

    if (state.photos.length >= TOTAL_SHOTS) {
      state.isShooting = false;
      el.monitorRecLed.classList.remove('is-live');
      updateStudioButtons();
      state.nextTimeoutId = setTimeout(() => {
        if (state.stage === 'studio' && state.photos.length >= TOTAL_SHOTS) {
          setStage('paper');
        }
      }, 1050);
    } else {
      updateStudioButtons();
      state.nextTimeoutId = setTimeout(() => {
        if (state.stage === 'studio' && state.photos.length < TOTAL_SHOTS) {
          beginShotCountdown();
        }
      }, 1000);
    }
  }

  /* ========================================================================
     로컬 사진 업로드 (4~8장)
     ======================================================================== */
  function handleUploadPhotos(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/')).slice(0, TOTAL_SHOTS);
    if (files.length < PICK_LIMIT) {
      el.entranceStatusNote.textContent = '최소 4장 이상의 이미지를 선택해 주세요. (최대 8장)';
      return;
    }

    Promise.all(
      files.map(
        (file) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          })
      )
    ).then((urls) => {
      const valid = urls.filter(Boolean);
      if (valid.length < PICK_LIMIT) return;
      state.mode = 'upload';
      state.photos = valid;
      state.selectedIndices = [0, 1, 2, 3];
      setStage('paper');
    });
  }

  /* ========================================================================
     STAGE 3: 4장 선택 & 6종 크리스마스 패턴 2×6인치(600×1800px) 카드 합성
     ======================================================================== */
  function renderPickGrid() {
    el.pickStripGrid.innerHTML = '';

    state.photos.forEach((src, idx) => {
      const order = state.selectedIndices.indexOf(idx);
      const picked = order !== -1;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pick-thumb-btn' + (picked ? ' is-picked' : '');
      btn.setAttribute('aria-pressed', String(picked));

      const img = document.createElement('img');
      img.src = src;
      img.alt = `${idx + 1}번째 사진`;
      btn.appendChild(img);

      if (picked) {
        const badge = document.createElement('span');
        badge.className = 'pick-badge';
        badge.textContent = String(order + 1);
        btn.appendChild(badge);
      }

      btn.addEventListener('click', () => {
        const pos = state.selectedIndices.indexOf(idx);
        if (pos !== -1) {
          state.selectedIndices.splice(pos, 1);
        } else if (state.selectedIndices.length < PICK_LIMIT) {
          state.selectedIndices.push(idx);
        } else {
          state.selectedIndices.shift();
          state.selectedIndices.push(idx);
        }
        renderPickGrid();
        renderCardPreview();
      });

      el.pickStripGrid.appendChild(btn);
    });

    el.pickCountTag.textContent = `${state.selectedIndices.length} / ${PICK_LIMIT} 선택됨`;
    el.btnDownloadCard.disabled = state.selectedIndices.length < PICK_LIMIT;
    el.btnShareCard.disabled = state.selectedIndices.length < PICK_LIMIT;
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // ── 신규 프레임용 벡터 드로잉 헬퍼 ─────────────────────────────────────
  // 1) 손그림 별 스티커 (흰 테두리 컷아웃 + 진한 잉크 라인)
  function drawDoodleStarSticker(ctx, cx, cy, r, rotation = 0) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);

    const pts = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI) / 5 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.42;
      pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }

    const traceStar = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    };

    // 스티커 흰 테두리
    traceStar();
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(14, r * 0.45);
    ctx.strokeStyle = '#faf7f0';
    ctx.stroke();
    ctx.fillStyle = '#faf7f0';
    ctx.fill();

    // 손그림 별 외곽선 (약간 거칠고 귀여운 아날로그 느낌)
    traceStar();
    ctx.lineWidth = Math.max(4, r * 0.13);
    ctx.strokeStyle = '#241a18';
    ctx.stroke();

    // 안쪽 별빛 포인트
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = '#d4a853';
    ctx.fill();
    ctx.restore();
  }

  // 2) 겨울 은빛·보라빛 스타버스트 플레어
  function drawStarburstFlare(ctx, cx, cy, radius) {
    ctx.save();
    ctx.translate(cx, cy);

    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    glow.addColorStop(0.28, 'rgba(176, 194, 242, 0.72)');
    glow.addColorStop(0.65, 'rgba(128, 146, 206, 0.22)');
    glow.addColorStop(1, 'rgba(128, 146, 206, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // 뾰족한 8방향 빛살
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      const len = i % 2 === 0 ? radius * 0.95 : radius * 0.62;
      const w = i % 2 === 0 ? radius * 0.08 : radius * 0.05;
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(w, 0);
      ctx.lineTo(0, len);
      ctx.lineTo(-w, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // 3) 클래식 티켓 바코드 그리기
  function drawClassicBarcode(ctx, cx, y, width, height, color) {
    ctx.save();
    ctx.fillStyle = color;
    const pattern = [3, 1, 2, 1, 4, 2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 2, 2, 4, 1, 3];
    const totalUnits = pattern.reduce((a, b) => a + b, 0) + pattern.length;
    const unit = width / totalUnits;
    let curX = cx - width / 2;
    pattern.forEach((bar) => {
      const bw = bar * unit;
      ctx.fillRect(curX, y, bw, height);
      curX += bw + unit * 1.05;
    });
    ctx.restore();
  }

  // 12종 배경지 패턴을 고해상도 600×1800 캔버스에 직접 그리기
  function paintCardPaperBackground(ctx, W, H, theme) {
    if (theme === 'silver-sparkle') {
      // 첨부 1번 재해석: 서리 은빛 그레이 + 미세 눈가루 + 사진 위 손그림 별 스티커 & 스타버스트 플레어
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#bfc4cb');
      grad.addColorStop(0.5, '#adb3bc');
      grad.addColorStop(1, '#b8bec7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 은은한 겨울 서리 반짝이 점
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      for (let i = 0; i < 60; i++) {
        const sx = (i * 97) % W;
        const sy = (i * 173) % H;
        ctx.beginPath();
        ctx.arc(sx, sy, (i % 3) + 1, 0, Math.PI * 2);
        ctx.fill();
      }

      return {
        photoMat: null,
        footerPlate: null,
        textPrimary: '#1a1b20',
        textSecondary: '#2f3542',
        layout: { padX: 40, topY: 48, slotH: 342, gapY: 22 },
        drawOverlay: (c) => {
          // 사진 모서리에 붙은 손그림 별 스티커 & 겨울 별빛 플레어
          drawDoodleStarSticker(c, 74, 72, 38, -0.18);
          drawStarburstFlare(c, W - 56, 66, 54);

          drawStarburstFlare(c, 52, 412, 66);
          drawDoodleStarSticker(c, W - 76, 408, 42, 0.14);
          drawDoodleStarSticker(c, W - 138, 396, 18, -0.22);

          drawStarburstFlare(c, W - 64, 774, 46);

          drawDoodleStarSticker(c, 68, 1138, 34, 0.2);
          drawStarburstFlare(c, W - 56, 1138, 68);

          drawStarburstFlare(c, 66, 1492, 74);
          drawDoodleStarSticker(c, W - 82, 1498, 44, -0.1);

          // 하단 작은 십자 반짝이
          c.fillStyle = '#202229';
          [
            [115, 1660],
            [495, 1620],
            [470, 1735],
            [140, 1742],
          ].forEach(([px, py]) => {
            c.fillRect(px - 6, py - 1.5, 12, 3);
            c.fillRect(px - 1.5, py - 6, 3, 12);
          });
        },
      };
    }

    if (theme === 'holiday-ticket') {
      // 첨부 2번 재해석: 딥 윈터 블루 외곽 + 우표 물결 펀칭 + 크림 티켓 헤더 (NOEL TICKETS)
      ctx.fillStyle = '#285680';
      ctx.fillRect(0, 0, W, H);

      // 양옆 우표 물결(scallop) 펀칭이 들어간 크림 티켓 본체
      const mX = 34;
      const mY = 30;
      const ticketW = W - mX * 2;
      const ticketH = H - mY * 2;

      ctx.fillStyle = '#faf4e8';
      ctx.fillRect(mX, mY, ticketW, ticketH);

      // 양쪽 세로 가장자리 반원 펀칭 (우표/티켓 절취선 느낌)
      ctx.fillStyle = '#285680';
      for (let sy = mY + 26; sy < H - mY - 14; sy += 34) {
        ctx.beginPath();
        ctx.arc(mX, sy, 10, -Math.PI / 2, Math.PI / 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(W - mX, sy, 10, Math.PI / 2, (Math.PI * 3) / 2);
        ctx.fill();
      }

      // 빨간 티켓 내곽 보더
      const bX = mX + 20;
      const bY = mY + 18;
      const bW = ticketW - 40;
      const bH = ticketH - 36;
      ctx.strokeStyle = '#9c222d';
      ctx.lineWidth = 3;
      ctx.strokeRect(bX, bY, bW, bH);

      // 상단 티켓 헤더: NOEL TICKETS + 날짜/ROW/SEAT 칸
      ctx.fillStyle = '#9c222d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 54px "Cormorant Garamond", serif';
      ctx.fillText('NOEL', W / 2, bY + 46);
      ctx.font = '700 20px "Noto Sans KR", sans-serif';
      ctx.fillText('T  I  C  K  E  T  S', W / 2, bY + 84);

      // 헤더 구분선
      const row1Y = bY + 108;
      const row2Y = bY + 182;
      ctx.strokeStyle = '#9c222d';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(bX, row1Y);
      ctx.lineTo(bX + bW, row1Y);
      ctx.moveTo(bX, row2Y);
      ctx.lineTo(bX + bW, row2Y);
      // 세로 분할선 (날짜 | ROW | SEAT)
      const col1X = bX + bW * 0.54;
      const col2X = bX + bW * 0.77;
      ctx.moveTo(col1X, row1Y);
      ctx.lineTo(col1X, row2Y);
      ctx.moveTo(col2X, row1Y);
      ctx.lineTo(col2X, row2Y);
      ctx.stroke();

      // 티켓 메타 텍스트
      ctx.fillStyle = '#9c222d';
      ctx.font = '600 18px "Cormorant Garamond", serif';
      ctx.fillText('December 25th', bX + (col1X - bX) / 2, row1Y + 22);
      ctx.font = '700 28px "Cormorant Garamond", serif';
      ctx.fillText('20:26', bX + (col1X - bX) / 2, row1Y + 52);

      ctx.font = '700 15px "Noto Sans KR", sans-serif';
      ctx.fillText('ROW', col1X + (col2X - col1X) / 2, row1Y + 22);
      ctx.fillText('SEAT', col2X + (bX + bW - col2X) / 2, row1Y + 22);
      ctx.font = '700 32px "Cormorant Garamond", serif';
      ctx.fillText('12', col1X + (col2X - col1X) / 2, row1Y + 52);
      ctx.fillText('25', col2X + (bX + bW - col2X) / 2, row1Y + 52);

      return {
        photoMat: null,
        footerPlate: null,
        textPrimary: '#9c222d',
        textSecondary: '#285680',
        photoStroke: '#9c222d',
        layout: { padX: 70, topY: 252, slotH: 314, gapY: 16 },
        drawOverlay: (c) => {
          // 하단 미니 티켓 구분 띠
          const stripY = 1582;
          c.strokeStyle = '#285680';
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(bX + 12, stripY);
          c.lineTo(bX + bW - 12, stripY);
          c.moveTo(bX + 12, stripY + 26);
          c.lineTo(bX + bW - 12, stripY + 26);
          c.stroke();

          c.fillStyle = '#285680';
          c.font = '700 13px "Noto Sans KR", sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('MERRY CHRISTMAS  ★  HAPPY HOLIDAYS  ★  WINTER 2026', W / 2, stripY + 13);
        },
        footerYOverride: 1618,
      };
    }

    if (theme === 'carol-ticket') {
      // 첨부 3번 재해석: 깊은 와인 버건디 + 네 모서리 안쪽 파임(notched) + 상단 Christmas Carol + 하단 골드 바코드
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(0, 0, W, H);

      // 노치 코너 티켓 실루엣 경로
      const pad = 18;
      const notch = 34;
      const traceNotchTicket = (inset = 0) => {
        const l = pad + inset;
        const r = W - pad - inset;
        const t = pad + inset;
        const b = H - pad - inset;
        const n = Math.max(18, notch - inset * 0.4);
        ctx.beginPath();
        ctx.moveTo(l + n, t);
        ctx.lineTo(r - n, t);
        ctx.arc(r, t, n, Math.PI, Math.PI / 2, true);
        ctx.lineTo(r, b - n);
        ctx.arc(r, b, n, -Math.PI / 2, Math.PI, true);
        ctx.lineTo(l + n, b);
        ctx.arc(l, b, n, 0, -Math.PI / 2, true);
        ctx.lineTo(l, t + n);
        ctx.arc(l, t, n, Math.PI / 2, 0, true);
        ctx.closePath();
      };

      const wineGrad = ctx.createLinearGradient(0, 0, 0, H);
      wineGrad.addColorStop(0, '#5a0912');
      wineGrad.addColorStop(1, '#360409');
      traceNotchTicket(0);
      ctx.fillStyle = wineGrad;
      ctx.fill();

      // 안쪽 골드 헤어라인 테두리
      traceNotchTicket(14);
      ctx.strokeStyle = 'rgba(234, 208, 162, 0.58)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 상단 클래식 캐롤 헤더
      ctx.fillStyle = '#f3dfc0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'italic 500 26px "Cormorant Garamond", serif';
      ctx.fillText('winter concert', W / 2, 76);
      ctx.font = '400 84px "Alex Brush", cursive';
      ctx.fillText('Christmas Carol', W / 2, 146);

      // 작은 골드 별 장식
      ctx.fillStyle = 'rgba(234, 208, 162, 0.75)';
      ctx.font = '20px serif';
      ctx.fillText('✦   ♪   ✦', W / 2, 198);

      return {
        photoMat: null,
        footerPlate: null,
        textPrimary: '#f5e4c8',
        textSecondary: '#d8ba8c',
        photoStroke: 'rgba(234, 208, 162, 0.55)',
        layout: { padX: 62, topY: 226, slotH: 306, gapY: 18 },
        drawOverlay: (c) => {
          drawClassicBarcode(c, W / 2, 1546, 250, 72, '#ead0a2');
        },
        footerYOverride: 1636,
      };
    }

    if (theme === 'santa-airmail') {
      // 크리스마스 북극 우체국 에어메일 테두리 + 빈티지 크림 엽서
      ctx.fillStyle = '#faf3e6';
      ctx.fillRect(0, 0, W, H);

      // 외곽 사선 레드/네이비 에어메일 프레임
      const borderW = 24;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.rect(borderW, borderW, W - borderW * 2, H - borderW * 2);
      ctx.clip('evenodd');

      const stripeStep = 36;
      for (let i = -H; i < W + H; i += stripeStep * 2) {
        ctx.fillStyle = '#a8222f';
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 18, 0);
        ctx.lineTo(i + 18 - H, H);
        ctx.lineTo(i - H, H);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#254b73';
        ctx.beginPath();
        ctx.moveTo(i + stripeStep, 0);
        ctx.lineTo(i + stripeStep + 18, 0);
        ctx.lineTo(i + stripeStep + 18 - H, H);
        ctx.lineTo(i + stripeStep - H, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 상단 NORTH POLE POST 헤더 + 원형 우체국 소인
      ctx.fillStyle = '#254b73';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '700 22px "Cormorant Garamond", serif';
      ctx.fillText('PAR AVION · NORTH POLE POST', 56, 78);
      ctx.strokeStyle = '#254b73';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(56, 102);
      ctx.lineTo(W - 56, 102);
      ctx.stroke();

      // 우측 원형 소인 스탬프
      ctx.save();
      ctx.translate(W - 102, 74);
      ctx.rotate(-0.14);
      ctx.strokeStyle = 'rgba(168, 34, 47, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(168, 34, 47, 0.85)';
      ctx.font = '700 11px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DEC 25', 0, 1);
      ctx.restore();

      return {
        photoMat: '#ffffff',
        footerPlate: null,
        textPrimary: '#8c1d28',
        textSecondary: '#254b73',
        layout: { padX: 54, topY: 132, slotH: 328, gapY: 18 },
      };
    }

    if (theme === 'pine-gold') {
      // 깊은 크리스마스 전나무 그린 + 금박 보더 & 반짝이는 별빛
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#1d4939');
      grad.addColorStop(1, '#102b21');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 이중 골드 프레임 라인
      ctx.strokeStyle = 'rgba(226, 192, 118, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(16, 16, W - 32, H - 32);
      ctx.strokeStyle = 'rgba(226, 192, 118, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(24, 24, W - 48, H - 48);

      // 은은한 금박 눈송이 점
      ctx.fillStyle = 'rgba(238, 208, 138, 0.55)';
      for (let i = 0; i < 42; i++) {
        const gx = 36 + ((i * 113) % (W - 72));
        const gy = 36 + ((i * 197) % (H - 72));
        ctx.beginPath();
        ctx.arc(gx, gy, (i % 2) + 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      return {
        photoMat: '#faf4e6',
        footerPlate: null,
        textPrimary: '#f2d99b',
        textSecondary: '#cfe0d7',
        drawOverlay: (c) => {
          // 상단·하단 중앙 금박 별 장식
          c.fillStyle = '#e6c374';
          c.font = '24px serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('✦', W / 2, 1524);
        },
      };
    }

    if (theme === 'vintage-film') {
      // 35mm 매트 블랙 홀리데이 필름 스트립 + 양옆 스프로킷 구멍 + 레드·골드 필름 각인
      ctx.fillStyle = '#181718';
      ctx.fillRect(0, 0, W, H);

      // 양옆 35mm 필름 스프로킷 구멍
      ctx.fillStyle = '#f3ece0';
      for (let y = 26; y < H - 20; y += 54) {
        ctx.beginPath();
        ctx.roundRect(14, y, 24, 30, 5);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(W - 38, y, 24, 30, 5);
        ctx.fill();
      }

      // 필름 테두리 오렌지/골드 코드 숫자
      ctx.fillStyle = '#d99b52';
      ctx.font = '600 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NOEL 400T  ·  WINTER EDITION  ·  26', W / 2, 26);

      return {
        photoMat: null,
        footerPlate: null,
        textPrimary: '#f7efe1',
        textSecondary: '#d99b52',
        photoStroke: '#383436',
        layout: { padX: 60, topY: 50, slotH: 342, gapY: 20 },
      };
    }

    if (theme === 'nordic-knit') {
      // 깊은 버건디 베이스 + 솔잎 그린 노르딕 밴드 + 크림 눈꽃 픽셀
      ctx.fillStyle = '#7b1922';
      ctx.fillRect(0, 0, W, H);

      // 미세한 니트 V자 결
      ctx.strokeStyle = 'rgba(42, 6, 10, 0.25)';
      ctx.lineWidth = 2;
      for (let y = 0; y < H; y += 16) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 16) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + 8, y + 8);
          ctx.lineTo(x + 16, y);
        }
        ctx.stroke();
      }

      // 솔잎 그린 가로 밴드들
      const bandYs = [12, 385, 765, 1145, 1515, 1745];
      ctx.fillStyle = '#1e4637';
      bandYs.forEach((by) => {
        ctx.fillRect(0, by, W, 24);
      });

      // 노르딕 크림 점선 & 눈꽃
      ctx.fillStyle = '#f5ede0';
      for (let x = 18; x < W; x += 48) {
        bandYs.forEach((by) => {
          ctx.fillRect(x, by + 9, 6, 6);
          ctx.fillRect(x + 24, by + 9, 6, 6);
        });
      }
      // 상단·하단 작은 별꽃
      const drawPixelStar = (cx, cy) => {
        ctx.fillStyle = '#f5ede0';
        const s = 5;
        ctx.fillRect(cx - s / 2, cy - s * 2.5, s, s * 5);
        ctx.fillRect(cx - s * 2.5, cy - s / 2, s * 5, s);
        ctx.fillRect(cx - s * 1.5, cy - s * 1.5, s, s);
        ctx.fillRect(cx + s * 0.5, cy - s * 1.5, s, s);
        ctx.fillRect(cx - s * 1.5, cy + s * 0.5, s, s);
        ctx.fillRect(cx + s * 0.5, cy + s * 0.5, s, s);
      };
      for (let x = 44; x < W; x += 86) {
        drawPixelStar(x, 1575);
        drawPixelStar(x, 1715);
      }
      return {
        photoMat: '#ffffff',
        footerPlate: 'rgba(248, 242, 232, 0.94)',
        textPrimary: '#52151c',
        textSecondary: '#745646',
      };
    }

    if (theme === 'frost-dot') {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#f7fbfe');
      grad.addColorStop(1, '#e6f2fa');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = 'rgba(42, 86, 122, 0.32)';
      for (let y = 18; y < H; y += 30) {
        for (let x = 18; x < W; x += 30) {
          ctx.beginPath();
          ctx.arc(x, y, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return {
        photoMat: '#ffffff',
        footerPlate: null,
        textPrimary: '#1a364d',
        textSecondary: '#4b6f8c',
      };
    }

    if (theme === 'deep-burgundy') {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#6c1420');
      grad.addColorStop(1, '#490c14');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(216, 178, 106, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(14, 14, W - 28, H - 28);

      return {
        photoMat: '#faf5ec',
        footerPlate: null,
        textPrimary: '#f9f0e2',
        textSecondary: '#e0c49a',
      };
    }

    if (theme === 'midnight-dot') {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#223658');
      grad.addColorStop(1, '#14223a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = 'rgba(235, 245, 255, 0.52)';
      for (let y = 20; y < H; y += 34) {
        for (let x = 20; x < W; x += 34) {
          ctx.beginPath();
          ctx.arc(x + ((y / 34) % 2 ? 12 : 0), y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return {
        photoMat: '#ffffff',
        footerPlate: null,
        textPrimary: '#f4f8fc',
        textSecondary: '#b6cde3',
      };
    }

    if (theme === 'candy-stripe') {
      ctx.fillStyle = '#f8f2e7';
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.strokeStyle = '#8b1b26';
      ctx.lineWidth = 22;
      for (let i = -H; i < W + H; i += 48) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + H, H);
        ctx.stroke();
      }
      ctx.restore();

      return {
        photoMat: '#ffffff',
        footerPlate: 'rgba(250, 245, 236, 0.95)',
        textPrimary: '#6e1620',
        textSecondary: '#735849',
      };
    }

    // linen-cream (기본)
    ctx.fillStyle = '#e7dfd0';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(130, 108, 86, 0.1)';
    ctx.lineWidth = 1;
    for (let y = 0; y < H; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    for (let x = 0; x < W; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    return {
      photoMat: '#ffffff',
      footerPlate: null,
      textPrimary: '#3e271b',
      textSecondary: '#735b49',
    };
  }

  // 2×6인치 (600×1800px, 1:3) 세로 4컷 크리스마스 카드 합성
  async function renderCardPreview() {
    const canvas = el.cardPreviewCanvas;
    const W = 600;
    const H = 1800;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const palette = paintCardPaperBackground(ctx, W, H, state.theme);

    // 4컷 사진 영역 (테마별 커스텀 레이아웃 지원)
    const layout = palette.layout || { padX: 36, topY: 46, slotH: 342, gapY: 20 };
    const padX = layout.padX;
    const topY = layout.topY;
    const slotW = W - padX * 2;
    const slotH = layout.slotH;
    const gapY = layout.gapY;

    // 4컷 전체를 감싸는 아날로그 흰 테두리 매트 (테마에 photoMat이 있을 때만 적용)
    const matPad = 10;
    const totalPhotosH = PICK_LIMIT * slotH + (PICK_LIMIT - 1) * gapY;
    if (palette.photoMat) {
      ctx.fillStyle = palette.photoMat;
      ctx.fillRect(padX - matPad, topY - matPad, slotW + matPad * 2, totalPhotosH + matPad * 2);
    }

    const images = await Promise.all(
      Array.from({ length: PICK_LIMIT }, (_, slotIdx) => {
        const photoIdx = state.selectedIndices[slotIdx];
        if (photoIdx === undefined || !state.photos[photoIdx]) return Promise.resolve(null);
        return loadImage(state.photos[photoIdx]);
      })
    );

    for (let i = 0; i < PICK_LIMIT; i++) {
      const x = padX;
      const y = topY + i * (slotH + gapY);
      const img = images[i];

      ctx.fillStyle = '#e8e2d8';
      ctx.fillRect(x, y, slotW, slotH);

      if (img) {
        const imgRatio = img.width / img.height;
        const slotRatio = slotW / slotH;
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;
        if (imgRatio > slotRatio) {
          sw = img.height * slotRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / slotRatio;
          sy = (img.height - sh) / 2;
        }

        const canFilter = supportsCanvasFilter(ctx);
        ctx.save();
        if (canFilter) {
          ctx.filter = TONE_CSS[state.tone] || 'none';
        }
        ctx.drawImage(img, sx, sy, sw, sh, x, y, slotW, slotH);
        ctx.restore();
        if (!canFilter && state.tone !== 'original') {
          applyPixelFilterFallback(ctx, x, y, slotW, slotH, state.tone);
        }
      } else {
        ctx.fillStyle = '#786658';
        ctx.font = '500 22px "Gowun Batang", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${i + 1}번째 사진을 선택해 주세요`, x + slotW / 2, y + slotH / 2);
      }

      if (palette.photoStroke) {
        ctx.strokeStyle = palette.photoStroke;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(x, y, slotW, slotH);
      }
    }

    // 하단 크리스마스 메시지 & 카드 푸터
    const footerY = palette.footerYOverride || topY + totalPhotosH + 34;
    const footerH = Math.max(110, H - footerY - 34);

    if (palette.footerPlate) {
      ctx.fillStyle = palette.footerPlate;
      ctx.beginPath();
      ctx.roundRect(padX - matPad, footerY, slotW + matPad * 2, footerH, 10);
      ctx.fill();
    }

    const centerY = footerY + footerH / 2;
    const line1 = (state.line1 || '').trim() || 'Merry Christmas';
    const line2 = (state.line2 || '').trim();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 1번 줄: 영문이면 필기체/세리프, 한글이면 고운바탕
    const isAsciiOnly = /^[\x20-\x7E]+$/.test(line1);
    ctx.fillStyle = palette.textPrimary;
    const compactFooter = footerH < 155;
    ctx.font = isAsciiOnly
      ? `400 ${compactFooter ? 48 : 62}px "Alex Brush", "Cormorant Garamond", serif`
      : `700 ${compactFooter ? 28 : 34}px "Gowun Batang", serif`;
    ctx.fillText(line1, W / 2, line2 ? centerY - (compactFooter ? 16 : 24) : centerY);

    if (line2) {
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `400 ${compactFooter ? 18 : 22}px "Gowun Batang", serif`;
      ctx.fillText(line2, W / 2, centerY + (compactFooter ? 26 : 36));
    }

    // 사진 위에 겹쳐지는 스티커·플레어·바코드 등 테마 오버레이 렌더링
    if (typeof palette.drawOverlay === 'function') {
      palette.drawOverlay(ctx, W, H);
    }
  }

  function getCardFileName() {
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}`;
    return `christmas-photobooth-2x6-${stamp}.png`;
  }

  function downloadCard() {
    if (state.selectedIndices.length < PICK_LIMIT) return;
    renderCardPreview().then(() => {
      const a = document.createElement('a');
      a.download = getCardFileName();
      a.href = el.cardPreviewCanvas.toDataURL('image/png');
      a.click();
    });
  }

  async function shareCardMobile() {
    if (state.selectedIndices.length < PICK_LIMIT) return;
    await renderCardPreview();
    const blob = await new Promise((resolve) => el.cardPreviewCanvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      downloadCard();
      return;
    }
    const file = new File([blob], getCardFileName(), { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: '크리스마스 포토카드',
          text: state.line1 || 'Merry Christmas',
        });
      } catch {
        // 사용자가 공유 시트를 닫은 경우 무시
      }
    } else {
      downloadCard();
    }
  }

  /* ========================================================================
     이벤트 바인딩
     ======================================================================== */
  function bindEvents() {
    // Stage 1: 입장
    el.btnEnterBooth.addEventListener('click', enterWebcamBooth);
    el.curtainDoor.addEventListener('click', (e) => {
      if (e.target === el.btnEnterBooth) return;
      enterWebcamBooth();
    });
    el.btnEnterDemo.addEventListener('click', enterDemoBooth);
    el.inputUploadPhotos.addEventListener('change', (e) => {
      handleUploadPhotos(e.target.files);
      e.target.value = '';
    });

    // Stage 2: 필터, 거울모드, 촬영 시작/즉시찍기/일시정지/리셋/나가기
    el.filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter;
        el.filterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        applyFilterToPreview();
      });
    });

    el.btnBeautyToggle.addEventListener('click', () => {
      const curIdx = BEAUTY_LEVELS.findIndex((b) => b.key === state.beauty);
      const next = BEAUTY_LEVELS[(curIdx + 1) % BEAUTY_LEVELS.length];
      state.beauty = next.key;
      el.btnBeautyToggle.textContent = next.label;
      el.btnBeautyToggle.dataset.beauty = next.key;
      const isOn = next.key !== 'off';
      el.btnBeautyToggle.classList.toggle('is-active', isOn);
      el.btnBeautyToggle.setAttribute('aria-pressed', String(isOn));
      syncWebcamDisplayMode();
    });

    el.btnMirrorToggle.addEventListener('click', () => {
      state.mirrored = !state.mirrored;
      el.btnMirrorToggle.classList.toggle('is-active', state.mirrored);
      el.btnMirrorToggle.setAttribute('aria-pressed', String(state.mirrored));
      el.btnMirrorToggle.textContent = state.mirrored ? '좌우 반전 켜짐' : '좌우 반전 꺼짐';
      el.webcamVideo.classList.toggle('is-mirrored', state.mirrored);
    });

    el.btnSwitchCamera.addEventListener('click', async () => {
      if (state.mode !== 'webcam') return;
      const nextFacing = state.facingMode === 'user' ? 'environment' : 'user';
      try {
        await openCameraStream(nextFacing);
      } catch {
        // 전환 실패 시 기존 카메라 유지
      }
    });

    el.btnStartShooting.addEventListener('click', beginShotCountdown);

    el.btnSnapNow.addEventListener('click', () => {
      if (state.photos.length >= TOTAL_SHOTS) return;
      if (state.timerId) {
        clearInterval(state.timerId);
        state.timerId = null;
      }
      if (state.nextTimeoutId) {
        clearTimeout(state.nextTimeoutId);
        state.nextTimeoutId = null;
      }
      takeShot();
    });

    el.btnPauseShoot.addEventListener('click', () => {
      if (!state.isShooting) return;
      state.isPaused = !state.isPaused;
      updateStudioButtons();
    });

    el.btnFinishToPick.addEventListener('click', () => {
      setStage('paper');
    });

    el.btnExitBooth.addEventListener('click', () => {
      setStage('entrance');
    });

    el.btnResetShots.addEventListener('click', () => {
      resetStudio();
    });

    // Stage 3: 배경지 테마, 사진 톤, 메시지, 저장, 다시 찍기
    el.paperSwatches.forEach((swatch) => {
      swatch.addEventListener('click', () => {
        state.theme = swatch.dataset.theme;
        el.paperSwatches.forEach((s) => {
          const active = s === swatch;
          s.classList.toggle('is-selected', active);
          s.setAttribute('aria-checked', String(active));
        });
        renderCardPreview();
      });
    });

    el.tonePills.forEach((pill) => {
      pill.addEventListener('click', () => {
        state.tone = pill.dataset.tone;
        el.tonePills.forEach((p) => p.classList.toggle('is-selected', p === pill));
        renderCardPreview();
      });
    });

    el.inputCardLine1.addEventListener('input', (e) => {
      state.line1 = e.target.value;
      renderCardPreview();
    });

    el.inputCardLine2.addEventListener('input', (e) => {
      state.line2 = e.target.value;
      renderCardPreview();
    });

    el.btnDownloadCard.addEventListener('click', downloadCard);
    el.btnShareCard.addEventListener('click', shareCardMobile);

    el.btnRetake8Poses.addEventListener('click', () => {
      if (state.mode === 'webcam') {
        enterWebcamBooth();
      } else {
        enterDemoBooth();
      }
    });

    // 모바일 Stage 3 고정 미리보기 크게 보기 / 작게 고정 토글
    const previewCol = document.getElementById('paper-preview-column');
    const btnMobilePreviewToggle = document.getElementById('btn-mobile-preview-toggle');
    if (previewCol && btnMobilePreviewToggle) {
      const toggleMobilePreview = () => {
        const expanded = previewCol.classList.toggle('is-expanded');
        btnMobilePreviewToggle.textContent = expanded ? '작게 고정' : '크게 보기';
        btnMobilePreviewToggle.setAttribute('aria-expanded', String(expanded));
      };
      btnMobilePreviewToggle.addEventListener('click', toggleMobilePreview);
      if (el.cardPreviewCanvas) {
        el.cardPreviewCanvas.addEventListener('click', () => {
          if (window.matchMedia('(max-width: 820px)').matches) {
            toggleMobilePreview();
          }
        });
      }
    }
  }

  /* ========================================================================
     초기화
     ======================================================================== */
  function init() {
    initSnow();
    renderBottomFilmRow();
    applyFilterToPreview();
    bindEvents();

    // 모바일/아이패드에서 Web Share 파일 공유 지원 시 앨범 저장/공유 버튼 표시
    if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
      try {
        const probe = new File([''], 'probe.png', { type: 'image/png' });
        if (navigator.canShare({ files: [probe] })) {
          el.btnShareCard.classList.remove('hidden');
        }
      } catch {
        // 미지원 환경
      }
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (state.stage === 'paper') renderCardPreview();
      });
    }

    initDesignEditor();
  }

  /* ========================================================================
     디자인 편집 모드 (PC · 모바일 분리 커스터마이저 + 390px 실시간 미리보기)
     ======================================================================== */
  const DESIGN_STORAGE_KEY = 'christmas_photobooth_design_v2';
  const DEFAULT_DESIGN = {
    common: {
      accent: '#7e1924',
      wood: '#9e5d27',
      gold: '#d8b26a',
      cream: '#f3ece0',
      bg: '#4c7ba0',
      solidBg: false,
      title: 'Photobooth',
      enterText: 'Hello',
      snow: 100,
      font: 'classic', // 'classic' | 'clean' | 'script'
      texts: {}, // 화면 위 직접 수정한 모든 텍스트 { key: value }
    },
    pc: {
      layout: 'right', // 'right' | 'left' | 'top'
      scale: 100,
      radius: 24,
      timerSize: 68,
      timerShape: 'circle', // 'circle' | 'rounded' | 'square' | 'pill'
      btnShape: 'pill', // 'pill' | 'rounded' | 'square'
      offsets: {}, // { timer: {x,y}, status: {x,y}, ... }
    },
    mobile: {
      layout: 'side', // 'side' | 'center' | 'actions-first'
      scale: 100,
      radius: 20,
      timerSize: 58,
      timerShape: 'circle',
      btnShape: 'pill',
      offsets: {},
    },
  };

  const MOVABLE_TARGETS = {
    // 2. 촬영 화면 (모든 영역)
    poseHeader: '.pose-header',
    monitor: '.cream-monitor-bezel',
    timer: '#countdown-overlay',
    status: '#countdown-sub',
    nextPose: '.next-pose-card',
    actions: '.studio-action-stack',
    filters: '.studio-tool-stack',
    filmBar: '.bottom-film-bar',
    // 1. 입장 화면
    topCamera: '.booth-top-camera',
    signPlate: '.booth-sign-plate',
    sampleStrip: '.booth-sample-column',
    enterBtn: '#curtain-cta-wrap',
    entranceLinks: '.entrance-footer-links',
    entranceNote: '#entrance-status-note',
    // 3. 꾸미기 화면
    cardPreview: '.paper-preview-column',
    paperControls: '.paper-controls-column',
  };

  const EDITABLE_TEXT_TARGETS = {
    boothTitle: '#booth-sign-title',
    enterBtn: '#btn-enter-booth',
    sampleFoot: '.sample-strip-foot',
    samplePoses: '.sample-caption strong',
    sampleSub: '.sample-caption span',
    demoBtn: '#btn-enter-demo',
    entranceNote: '#entrance-status-note',
    poseEnTitle: '#pose-en-title',
    poseKoDesc: '#pose-ko-desc',
    poseCounterLabel: '.pose-counter-label',
    countdownSub: '#countdown-sub',
    nextPoseKicker: '.next-pose-kicker',
    nextPoseTitle: '#next-pose-title',
    nextPoseTip: '#next-pose-tip',
    snapBtn: '#btn-snap-now',
    pauseBtn: '#btn-pause-shoot',
    exitBtn: '#btn-exit-booth',
    resetBtn: '#btn-reset-shots',
    readyText: '#ready-overlay-text',
    startShootBtn: '#btn-start-shooting',
    pickKicker: '#stage-paper .paper-section:nth-of-type(1) .script-kicker',
    pickHeading: '#pick-photos-heading',
    pickDesc: '#stage-paper .paper-section:nth-of-type(1) .paper-desc',
    paperKicker: '#stage-paper .paper-section:nth-of-type(2) .script-kicker',
    paperHeading: '#pick-paper-heading',
    paperDesc: '#stage-paper .paper-section:nth-of-type(2) .paper-desc',
    memoHeading: '#card-memo-heading',
    saveBtn: '#btn-download-card',
    retakeBtn: '#btn-retake-8poses',
  };

  const ORIGINAL_TEXTS = {};
  Object.entries(EDITABLE_TEXT_TARGETS).forEach(([key, selector]) => {
    const node = document.querySelector(selector);
    if (node) ORIGINAL_TEXTS[key] = node.textContent;
  });

  function cloneDefaultDesign() {
    return {
      common: { ...DEFAULT_DESIGN.common, texts: {} },
      pc: { ...DEFAULT_DESIGN.pc, offsets: {} },
      mobile: { ...DEFAULT_DESIGN.mobile, offsets: {} },
    };
  }

  function shiftHex(hex, amount) {
    const clean = String(hex || '#000000').replace('#', '');
    if (clean.length !== 6) return hex;
    const clamp = (v) => Math.max(0, Math.min(255, v));
    const r = clamp(parseInt(clean.slice(0, 2), 16) + amount);
    const g = clamp(parseInt(clean.slice(2, 4), 16) + amount);
    const b = clamp(parseInt(clean.slice(4, 6), 16) + amount);
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }

  function applyDesignToDocument(design, targetDevice) {
    const c = design.common || DEFAULT_DESIGN.common;
    const isMobileViewport = targetDevice ? targetDevice === 'mobile' : window.innerWidth <= 640;
    const d = isMobileViewport ? design.mobile || DEFAULT_DESIGN.mobile : design.pc || DEFAULT_DESIGN.pc;
    const root = document.documentElement;

    root.style.setProperty('--burgundy', c.accent);
    root.style.setProperty('--burgundy-deep', shiftHex(c.accent, -34));
    root.style.setProperty('--wood-light', shiftHex(c.wood, 28));
    root.style.setProperty('--wood-mid', c.wood);
    root.style.setProperty('--wood-dark', shiftHex(c.wood, -42));
    root.style.setProperty('--gold-trim', c.gold);
    root.style.setProperty('--cream-bezel', c.cream);
    root.style.setProperty('--cream-paper', shiftHex(c.cream, 6));
    root.style.setProperty('--editor-snow-opacity', String((c.snow ?? 100) / 100));

    root.style.setProperty('--editor-radius', `${d.radius}px`);
    root.style.setProperty('--editor-timer-size', `${d.timerSize}px`);
    root.style.fontSize = `${d.scale}%`;

    // 초 시계 도형 모양 적용
    const tShape = d.timerShape || 'circle';
    if (tShape === 'rounded') {
      root.style.setProperty('--editor-timer-radius', '16px');
      root.style.setProperty('--editor-timer-width', `${d.timerSize}px`);
    } else if (tShape === 'square') {
      root.style.setProperty('--editor-timer-radius', '4px');
      root.style.setProperty('--editor-timer-width', `${d.timerSize}px`);
    } else if (tShape === 'pill') {
      root.style.setProperty('--editor-timer-radius', '999px');
      root.style.setProperty('--editor-timer-width', `${Math.round(d.timerSize * 1.55)}px`);
    } else {
      root.style.setProperty('--editor-timer-radius', '50%');
      root.style.setProperty('--editor-timer-width', `${d.timerSize}px`);
    }

    // 버튼·배지 도형 모양 적용
    const bShape = d.btnShape || 'pill';
    root.style.setProperty(
      '--editor-btn-radius',
      bShape === 'square' ? '4px' : bShape === 'rounded' ? '12px' : '999px'
    );

    // 요소별 위치 오프셋(X/Y) 적용
    const offsets = d.offsets || {};
    Object.entries(MOVABLE_TARGETS).forEach(([key, selector]) => {
      const node = document.querySelector(selector);
      if (!node) return;
      node.setAttribute('data-de-movable', key);
      const pos = offsets[key];
      if (pos && (pos.x || pos.y)) {
        node.style.translate = `${pos.x || 0}px ${pos.y || 0}px`;
      } else {
        node.style.translate = '';
      }
    });

    if (c.font === 'clean') {
      root.style.setProperty('--font-serif-en', "'Noto Sans KR', -apple-system, sans-serif");
      root.style.setProperty('--font-serif-ko', "'Noto Sans KR', -apple-system, sans-serif");
    } else if (c.font === 'script') {
      root.style.setProperty('--font-serif-en', "'Alex Brush', 'Cormorant Garamond', serif");
      root.style.setProperty('--font-serif-ko', "'Gowun Batang', Georgia, serif");
    } else {
      root.style.setProperty('--font-serif-en', "'Cormorant Garamond', Georgia, serif");
      root.style.setProperty('--font-serif-ko', "'Gowun Batang', Georgia, serif");
    }

    if (c.solidBg) {
      document.body.classList.add('de-solid-bg');
      document.body.style.backgroundColor = c.bg;
    } else {
      document.body.classList.remove('de-solid-bg');
      document.body.style.backgroundColor = '';
    }

    // PC · 모바일 전용 배치 클래스 반영
    document.body.classList.remove('de-pc-left', 'de-pc-top', 'de-mobile-center', 'de-mobile-actions-first');
    const pcLayout = (design.pc && design.pc.layout) || 'right';
    const mobLayout = (design.mobile && design.mobile.layout) || 'side';
    if (pcLayout === 'left') document.body.classList.add('de-pc-left');
    if (pcLayout === 'top') document.body.classList.add('de-pc-top');
    if (mobLayout === 'center') document.body.classList.add('de-mobile-center');
    if (mobLayout === 'actions-first') document.body.classList.add('de-mobile-actions-first');

    const boothTitleEl = document.getElementById('booth-sign-title');
    if (boothTitleEl && document.activeElement !== boothTitleEl) {
      boothTitleEl.textContent = (c.title || '').trim() || 'Photobooth';
    }
    if (el.btnEnterBooth && document.activeElement !== el.btnEnterBooth) {
      el.btnEnterBooth.textContent = (c.enterText || '').trim() || 'Hello';
    }

    // 화면 위 직접 수정한 모든 텍스트 반영 (현재 입력 중인 요소는 커서 보호)
    const customTexts = c.texts || {};
    Object.entries(EDITABLE_TEXT_TARGETS).forEach(([key, selector]) => {
      const node = document.querySelector(selector);
      if (!node) return;
      node.setAttribute('data-de-editable', key);
      if (key === 'boothTitle' || key === 'enterBtn') return;
      if (document.activeElement === node) return;
      if (Object.prototype.hasOwnProperty.call(customTexts, key)) {
        node.textContent = customTexts[key];
      } else if (Object.prototype.hasOwnProperty.call(ORIGINAL_TEXTS, key)) {
        // 포즈 동적 텍스트가 아닌 경우 기본값 복원
        if (key !== 'poseEnTitle' && key !== 'poseKoDesc' && key !== 'nextPoseTitle' && key !== 'nextPoseTip' && key !== 'countdownSub') {
          node.textContent = ORIGINAL_TEXTS[key];
        }
      }
    });
  }

  function switchPreviewStage(target, showCountdownSample = false) {
    if (target === 'studio') {
      state.mode = state.stream ? 'webcam' : 'demo';
      el.webcamVideo.classList.toggle('hidden', state.mode !== 'webcam');
      el.demoCanvas.classList.toggle('hidden', state.mode === 'webcam');
      setStage('studio');
      if (state.mode === 'demo') startDemoAnim();
      if (showCountdownSample && !state.isShooting) {
        // 배치 확인이 쉽도록 촬영 중 카운트다운·안내문구·버튼을 미리보기 표시
        el.readyOverlay.classList.add('hidden');
        el.countdownOverlay.classList.remove('hidden');
        el.countdownSub.classList.remove('hidden');
        el.countdownNum.textContent = '10';
        el.countdownSub.textContent = '1번째 사진 · 편하게 포즈를 잡아 주세요';
        el.btnSnapNow.classList.remove('hidden');
        el.btnPauseShoot.classList.remove('hidden');
      }
    } else if (target === 'paper') {
      if (state.photos.length < PICK_LIMIT) {
        const tmp = el.workCanvas;
        tmp.width = 400;
        tmp.height = 300;
        const c = tmp.getContext('2d');
        for (let i = state.photos.length; i < PICK_LIMIT; i++) {
          const s = DEMO_SCENES[i % DEMO_SCENES.length];
          const g = c.createLinearGradient(0, 0, 400, 300);
          g.addColorStop(0, s.top);
          g.addColorStop(1, s.bot);
          c.fillStyle = g;
          c.fillRect(0, 0, 400, 300);
          c.fillStyle = '#fff8ee';
          c.font = '600 26px "Cormorant Garamond", serif';
          c.textAlign = 'center';
          c.fillText(s.label, 200, 155);
          state.photos.push(tmp.toDataURL('image/jpeg', 0.85));
        }
        state.selectedIndices = [0, 1, 2, 3];
      }
      setStage('paper');
    } else {
      setStage('entrance');
    }
  }

  function initDesignEditor() {
    const fab = document.getElementById('btn-design-editor');
    const drawer = document.getElementById('design-editor-drawer');
    const btnClose = document.getElementById('btn-de-close');
    const btnReset = document.getElementById('btn-de-reset');
    const btnCopy = document.getElementById('btn-de-copy');
    const toast = document.getElementById('de-toast');
    const mobileWrap = document.getElementById('de-mobile-preview-wrap');
    const mobileIframe = document.getElementById('de-mobile-iframe');
    const btnExitMobile = document.getElementById('btn-de-exit-mobile');
    if (!fab || !drawer) return;

    const params = new URLSearchParams(window.location.search);
    const isEditMode = params.get('edit') === '1';
    const isPreviewFrame = params.get('editPreview') === '1';

    // 직접 드래그 이동 헬퍼 (PC 본창 및 모바일 390px iframe 모두 지원)
    function bindDragHandlers(getOffsetsObj, onDragCommit) {
      let dragState = null;
      document.addEventListener('pointerdown', (e) => {
        if (!document.body.classList.contains('de-drag-active')) return;
        const target = e.target.closest('[data-de-movable]');
        if (!target) return;
        e.preventDefault();
        e.stopPropagation();
        const key = target.getAttribute('data-de-movable');
        const cur = (getOffsetsObj()[key]) || { x: 0, y: 0 };
        dragState = {
          target,
          key,
          startX: e.clientX,
          startY: e.clientY,
          origX: cur.x || 0,
          origY: cur.y || 0,
        };
        target.classList.add('is-dragging');
        if (target.setPointerCapture) {
          try { target.setPointerCapture(e.pointerId); } catch {}
        }
      }, true);

      document.addEventListener('pointermove', (e) => {
        if (!dragState) return;
        e.preventDefault();
        const nx = Math.max(-240, Math.min(240, Math.round((dragState.origX + (e.clientX - dragState.startX)) / 2) * 2));
        const ny = Math.max(-240, Math.min(240, Math.round((dragState.origY + (e.clientY - dragState.startY)) / 2) * 2));
        dragState.curX = nx;
        dragState.curY = ny;
        dragState.target.style.translate = `${nx}px ${ny}px`;
      });

      const endDrag = () => {
        if (!dragState) return;
        dragState.target.classList.remove('is-dragging');
        if (typeof dragState.curX === 'number') {
          onDragCommit(dragState.key, dragState.curX, dragState.curY);
        }
        dragState = null;
      };
      document.addEventListener('pointerup', endDrag);
      document.addEventListener('pointercancel', endDrag);
    }

    // 화면 위 글자 직접 수정 모드 헬퍼 (PC 본창 & 모바일 390px iframe 공통)
    function bindInlineTextHandlers(onTextEdit) {
      document.addEventListener(
        'click',
        (e) => {
          if (!document.body.classList.contains('de-text-edit-active')) return;
          const editable = e.target.closest('[data-de-editable]');
          if (!editable) return;
          // 글자 수정 중에는 버튼의 원래 동작(촬영/페이지 이동 등)을 막고 커서만 진입
          e.preventDefault();
          e.stopPropagation();
          editable.focus();
        },
        true
      );

      document.addEventListener('input', (e) => {
        if (!document.body.classList.contains('de-text-edit-active')) return;
        const editable = e.target.closest('[data-de-editable]');
        if (!editable) return;
        const key = editable.getAttribute('data-de-editable');
        const val = editable.textContent;
        // 현재 포즈 타이틀/설명을 고치면 POSES 배열에도 반영
        const curIdx = Math.min(state.photos.length, TOTAL_SHOTS - 1);
        if (key === 'poseEnTitle' && POSES[curIdx]) POSES[curIdx].en = val;
        if (key === 'poseKoDesc' && POSES[curIdx]) POSES[curIdx].ko = val;
        onTextEdit(key, val);
      });
    }

    function applyTextEditModeToDOM(enabled) {
      document.body.classList.toggle('de-text-edit-active', enabled);
      Object.entries(EDITABLE_TEXT_TARGETS).forEach(([key, selector]) => {
        const node = document.querySelector(selector);
        if (!node) return;
        node.setAttribute('data-de-editable', key);
        if (enabled) {
          node.setAttribute('contenteditable', 'true');
          node.setAttribute('spellcheck', 'false');
        } else {
          node.removeAttribute('contenteditable');
          node.removeAttribute('spellcheck');
        }
      });
    }

    // 모바일 390px 프리뷰 iframe 내부 동작: 부모 창에서 보내는 설정/단계/드래그/글수정 모드를 실시간 수신
    if (isPreviewFrame) {
      fab.classList.add('hidden');
      drawer.classList.add('hidden');
      let frameDesign = cloneDefaultDesign();
      window.addEventListener('message', (e) => {
        if (e.origin !== window.location.origin || !e.data) return;
        if (e.data.type === 'DE_SYNC_DESIGN' && e.data.design) {
          frameDesign = e.data.design;
          applyDesignToDocument(frameDesign, 'mobile');
        } else if (e.data.type === 'DE_SYNC_STAGE' && e.data.stage) {
          switchPreviewStage(e.data.stage, true);
          applyDesignToDocument(frameDesign, 'mobile');
        } else if (e.data.type === 'DE_SYNC_DRAG_MODE') {
          document.body.classList.toggle('de-drag-active', Boolean(e.data.enabled));
        } else if (e.data.type === 'DE_SYNC_TEXT_EDIT') {
          applyTextEditModeToDOM(Boolean(e.data.enabled));
        }
      });
      bindDragHandlers(
        () => (frameDesign.mobile && frameDesign.mobile.offsets) || {},
        (key, x, y) => {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: 'DE_DRAG_UPDATE', device: 'mobile', key, x, y }, window.location.origin);
          }
        }
      );
      bindInlineTextHandlers((key, value) => {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'DE_TEXT_UPDATE', key, value }, window.location.origin);
        }
      });
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'DE_IFRAME_READY' }, window.location.origin);
      }
      return;
    }

    // ?edit=1 전용 주소로 접속한 경우에만 디자인 편집 모드 활성화 (일반 방문자 화면에는 숨김)
    if (!isEditMode) {
      fab.classList.add('hidden');
      drawer.classList.add('hidden');
      return;
    }
    fab.classList.remove('hidden');

    const inputs = {
      accent: document.getElementById('de-color-accent'),
      wood: document.getElementById('de-color-wood'),
      gold: document.getElementById('de-color-gold'),
      cream: document.getElementById('de-color-cream'),
      bg: document.getElementById('de-color-bg'),
      solidBg: document.getElementById('de-bg-custom'),
      title: document.getElementById('de-text-title'),
      enterText: document.getElementById('de-text-enter'),
      scale: document.getElementById('de-range-scale'),
      radius: document.getElementById('de-range-radius'),
      timerSize: document.getElementById('de-range-timer'),
      snow: document.getElementById('de-range-snow'),
    };
    const outputs = {
      scale: document.getElementById('de-val-scale'),
      radius: document.getElementById('de-val-radius'),
      timerSize: document.getElementById('de-val-timer'),
      snow: document.getElementById('de-val-snow'),
    };
    const deviceBtns = drawer.querySelectorAll('[data-de-device]');
    const stageBtns = drawer.querySelectorAll('[data-de-stage]');
    const pcLayoutBtns = drawer.querySelectorAll('[data-de-pc-layout]');
    const mobileLayoutBtns = drawer.querySelectorAll('[data-de-mobile-layout]');
    const pcLayoutRow = document.getElementById('de-layout-pc-row');
    const mobileLayoutRow = document.getElementById('de-layout-mobile-row');
    const deviceSectionLabel = document.getElementById('de-device-section-label');
    const timerShapeBtns = drawer.querySelectorAll('[data-de-timer-shape]');
    const btnShapeBtns = drawer.querySelectorAll('[data-de-btn-shape]');
    const posTargetSel = document.getElementById('de-pos-target');
    const posXInput = document.getElementById('de-range-pos-x');
    const posYInput = document.getElementById('de-range-pos-y');
    const posXOut = document.getElementById('de-val-pos-x');
    const posYOut = document.getElementById('de-val-pos-y');
    const btnPosReset = document.getElementById('btn-de-pos-reset');
    const textEditModeCheck = document.getElementById('de-text-edit-mode');
    const dragModeCheck = document.getElementById('de-drag-mode');
    const fontBtns = drawer.querySelectorAll('[data-de-font]');

    let activeDevice = window.innerWidth <= 640 ? 'mobile' : 'pc';
    let design = cloneDefaultDesign();
    try {
      const saved = localStorage.getItem(DESIGN_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        design = {
          common: { ...DEFAULT_DESIGN.common, ...(parsed.common || {}), texts: { ...((parsed.common && parsed.common.texts) || {}) } },
          pc: { ...DEFAULT_DESIGN.pc, ...(parsed.pc || {}), offsets: { ...((parsed.pc && parsed.pc.offsets) || {}) } },
          mobile: { ...DEFAULT_DESIGN.mobile, ...(parsed.mobile || {}), offsets: { ...((parsed.mobile && parsed.mobile.offsets) || {}) } },
        };
      }
    } catch {
      // 무시
    }

    let toastTimer = null;
    function showToast(msg) {
      if (!toast) return;
      toast.textContent = msg;
      toast.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('hidden'), 2200);
    }

    function syncStageButtons() {
      stageBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.deStage === state.stage));
    }

    function postToMobileFrame(msg) {
      if (mobileIframe && mobileIframe.contentWindow && !mobileWrap.classList.contains('hidden')) {
        mobileIframe.contentWindow.postMessage(msg, window.location.origin);
      }
    }

    function syncMobilePreviewVisibility() {
      const showOverlay = activeDevice === 'mobile' && window.innerWidth > 640 && !drawer.classList.contains('hidden');
      mobileWrap.classList.toggle('hidden', !showOverlay);
      if (showOverlay) {
        if (!mobileIframe.getAttribute('src')) {
          mobileIframe.setAttribute('src', `${window.location.pathname}?editPreview=1`);
        } else {
          postToMobileFrame({ type: 'DE_SYNC_DESIGN', design });
          postToMobileFrame({ type: 'DE_SYNC_STAGE', stage: state.stage });
        }
      }
    }

    window.addEventListener('message', (e) => {
      if (e.origin !== window.location.origin || !e.data) return;
      if (e.data.type === 'DE_IFRAME_READY') {
        postToMobileFrame({ type: 'DE_SYNC_DESIGN', design });
        postToMobileFrame({ type: 'DE_SYNC_STAGE', stage: state.stage });
        postToMobileFrame({ type: 'DE_SYNC_DRAG_MODE', enabled: dragModeCheck && dragModeCheck.checked });
        postToMobileFrame({ type: 'DE_SYNC_TEXT_EDIT', enabled: textEditModeCheck && textEditModeCheck.checked });
      } else if (e.data.type === 'DE_DRAG_UPDATE' && e.data.key) {
        const dev = e.data.device === 'mobile' ? 'mobile' : 'pc';
        design[dev].offsets = design[dev].offsets || {};
        design[dev].offsets[e.data.key] = { x: e.data.x, y: e.data.y };
        if (posTargetSel) posTargetSel.value = e.data.key;
        applyDesign(true);
      } else if (e.data.type === 'DE_TEXT_UPDATE' && e.data.key) {
        commitInlineText(e.data.key, e.data.value);
      }
    });

    function commitInlineText(key, value) {
      design.common.texts = design.common.texts || {};
      if (key === 'boothTitle') {
        design.common.title = value;
      } else if (key === 'enterBtn') {
        design.common.enterText = value;
      } else {
        design.common.texts[key] = value;
      }
      applyDesign(true);
    }

    bindInlineTextHandlers((key, value) => {
      commitInlineText(key, value);
    });

    function syncPosSliders() {
      if (!posTargetSel) return;
      const key = posTargetSel.value;
      const pos = (design[activeDevice].offsets && design[activeDevice].offsets[key]) || { x: 0, y: 0 };
      posXInput.value = String(pos.x || 0);
      posYInput.value = String(pos.y || 0);
      posXOut.textContent = `${pos.x || 0}px`;
      posYOut.textContent = `${pos.y || 0}px`;
    }

    bindDragHandlers(
      () => (design[activeDevice] && design[activeDevice].offsets) || {},
      (key, x, y) => {
        design[activeDevice].offsets = design[activeDevice].offsets || {};
        design[activeDevice].offsets[key] = { x, y };
        if (posTargetSel) posTargetSel.value = key;
        applyDesign(true);
      }
    );

    function applyDesign(save = true) {
      applyDesignToDocument(design);
      postToMobileFrame({ type: 'DE_SYNC_DESIGN', design });

      const c = design.common;
      const d = design[activeDevice];

      deviceBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.deDevice === activeDevice));
      deviceSectionLabel.textContent =
        activeDevice === 'mobile' ? '📱 모바일(390px) 전용 배치 · 크기' : '💻 PC 전용 배치 · 크기';
      pcLayoutRow.classList.toggle('hidden', activeDevice !== 'pc');
      mobileLayoutRow.classList.toggle('hidden', activeDevice !== 'mobile');

      pcLayoutBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.dePcLayout === design.pc.layout));
      mobileLayoutBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.deMobileLayout === design.mobile.layout));
      timerShapeBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.deTimerShape === (d.timerShape || 'circle')));
      btnShapeBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.deBtnShape === (d.btnShape || 'pill')));
      syncPosSliders();

      inputs.accent.value = c.accent;
      inputs.wood.value = c.wood;
      inputs.gold.value = c.gold;
      inputs.cream.value = c.cream;
      inputs.bg.value = c.bg;
      inputs.solidBg.checked = Boolean(c.solidBg);
      inputs.title.value = c.title;
      inputs.enterText.value = c.enterText;
      inputs.snow.value = String(c.snow);

      inputs.scale.value = String(d.scale);
      inputs.radius.value = String(d.radius);
      inputs.timerSize.value = String(d.timerSize);

      outputs.scale.textContent = `${d.scale}%`;
      outputs.radius.textContent = `${d.radius}px`;
      outputs.timerSize.textContent = `${d.timerSize}px`;
      outputs.snow.textContent = `${c.snow}%`;

      fontBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.deFont === c.font));
      syncStageButtons();
      syncMobilePreviewVisibility();

      if (save) {
        try {
          localStorage.setItem(DESIGN_STORAGE_KEY, JSON.stringify(design));
        } catch {
          // 무시
        }
      }
    }

    function toggleDrawer(open) {
      const next = typeof open === 'boolean' ? open : drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden', !next);
      fab.setAttribute('aria-expanded', String(next));
      syncStageButtons();
      syncMobilePreviewVisibility();
    }

    fab.addEventListener('click', () => toggleDrawer());
    btnClose.addEventListener('click', () => toggleDrawer(false));

    if (btnExitMobile) {
      btnExitMobile.addEventListener('click', () => {
        activeDevice = 'pc';
        applyDesign(false);
      });
    }

    // PC / 모바일 기기 전환
    deviceBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDevice = btn.dataset.deDevice;
        applyDesign(false);
      });
    });

    // 화면 미리보기 전환 (PC & 모바일 iframe 동시 전환)
    stageBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.deStage;
        switchPreviewStage(target, true);
        applyDesignToDocument(design);
        postToMobileFrame({ type: 'DE_SYNC_STAGE', stage: target });
        syncStageButtons();
      });
    });

    // PC 전용 / 모바일 전용 배치 버튼
    pcLayoutBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        design.pc.layout = btn.dataset.dePcLayout;
        if (state.stage !== 'studio') switchPreviewStage('studio', true);
        applyDesign(true);
      });
    });

    mobileLayoutBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        design.mobile.layout = btn.dataset.deMobileLayout;
        if (state.stage !== 'studio') {
          switchPreviewStage('studio', true);
          postToMobileFrame({ type: 'DE_SYNC_STAGE', stage: 'studio' });
        }
        applyDesign(true);
      });
    });

    // 공통 색상·배경·문구·눈송이
    ['accent', 'wood', 'gold', 'cream', 'bg'].forEach((key) => {
      inputs[key].addEventListener('input', (e) => {
        design.common[key] = e.target.value;
        if (key === 'bg' && !design.common.solidBg) {
          design.common.solidBg = true;
        }
        applyDesign(true);
      });
    });

    inputs.solidBg.addEventListener('change', (e) => {
      design.common.solidBg = e.target.checked;
      applyDesign(true);
    });

    inputs.title.addEventListener('input', (e) => {
      design.common.title = e.target.value;
      applyDesign(true);
    });

    inputs.enterText.addEventListener('input', (e) => {
      design.common.enterText = e.target.value;
      applyDesign(true);
    });

    inputs.snow.addEventListener('input', (e) => {
      design.common.snow = Number(e.target.value);
      applyDesign(true);
    });

    // 기기별 크기·둥글기·초 시계 슬라이더 (현재 선택된 PC 또는 모바일에만 저장)
    ['scale', 'radius', 'timerSize'].forEach((key) => {
      inputs[key].addEventListener('input', (e) => {
        design[activeDevice][key] = Number(e.target.value);
        applyDesign(true);
      });
    });

    // 초 시계 & 버튼 도형 모양 선택
    timerShapeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        design[activeDevice].timerShape = btn.dataset.deTimerShape;
        applyDesign(true);
      });
    });

    btnShapeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        design[activeDevice].btnShape = btn.dataset.deBtnShape;
        applyDesign(true);
      });
    });

    // 요소 위치 X/Y 이동 & 직접 드래그 모드 토글
    if (posTargetSel) {
      posTargetSel.addEventListener('change', syncPosSliders);
      const updatePos = () => {
        const key = posTargetSel.value;
        design[activeDevice].offsets = design[activeDevice].offsets || {};
        design[activeDevice].offsets[key] = {
          x: Number(posXInput.value),
          y: Number(posYInput.value),
        };
        applyDesign(true);
      };
      posXInput.addEventListener('input', updatePos);
      posYInput.addEventListener('input', updatePos);
      btnPosReset.addEventListener('click', () => {
        const key = posTargetSel.value;
        if (design[activeDevice].offsets) delete design[activeDevice].offsets[key];
        applyDesign(true);
      });
    }

    if (textEditModeCheck) {
      textEditModeCheck.addEventListener('change', (e) => {
        const on = e.target.checked;
        if (on && dragModeCheck && dragModeCheck.checked) {
          dragModeCheck.checked = false;
          document.body.classList.remove('de-drag-active');
          postToMobileFrame({ type: 'DE_SYNC_DRAG_MODE', enabled: false });
        }
        applyTextEditModeToDOM(on);
        postToMobileFrame({ type: 'DE_SYNC_TEXT_EDIT', enabled: on });
        if (on) showToast('화면 위 아무 글자나 클릭해서 직접 쓰고 지워 보세요!');
      });
    }

    if (dragModeCheck) {
      dragModeCheck.addEventListener('change', (e) => {
        const on = e.target.checked;
        if (on && textEditModeCheck && textEditModeCheck.checked) {
          textEditModeCheck.checked = false;
          applyTextEditModeToDOM(false);
          postToMobileFrame({ type: 'DE_SYNC_TEXT_EDIT', enabled: false });
        }
        document.body.classList.toggle('de-drag-active', on);
        postToMobileFrame({ type: 'DE_SYNC_DRAG_MODE', enabled: on });
        if (on) showToast('점선 테두리 요소를 직접 끌어다 놓으세요!');
      });
    }

    fontBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        design.common.font = btn.dataset.deFont;
        applyDesign(true);
      });
    });

    btnReset.addEventListener('click', () => {
      design = cloneDefaultDesign();
      try {
        localStorage.removeItem(DESIGN_STORAGE_KEY);
      } catch {
        // 무시
      }
      applyDesign(false);
      showToast('PC · 모바일 기본 디자인으로 복원했습니다.');
    });

    btnCopy.addEventListener('click', async () => {
      const payload = JSON.stringify(design, null, 2);
      try {
        await navigator.clipboard.writeText(payload);
        showToast('PC + 모바일 설정값을 복사했어요! 채팅에 붙여넣어 주세요.');
      } catch {
        showToast('복사에 실패했습니다. 브라우저 권한을 확인해 주세요.');
      }
    });

    window.addEventListener('resize', () => {
      applyDesignToDocument(design);
      syncMobilePreviewVisibility();
    });

    applyDesign(false);
  }

  init();
})();
