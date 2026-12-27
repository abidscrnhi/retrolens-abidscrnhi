import { HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

// KONFIGURASI
const WATERMARK = "github.com/abidscrnhi | TikTok @abidkatanya | IG @abidscrnhi";
const FILTERS = ["MONO", "DUAL-TONE", "PIXELATE", "INVERT", "SEPIA", "BLUR", "THERMAL", "SKETCH", "GLITCH", "NEON", "GALAXY", "VHS", "ASCII", "KALEIDOSKOP", "KARTUN", "GAMEBOY", "MONSTER-DEX"];

// State
let handLandmarker = null;
let video = null;
let canvas = null;
let ctx = null;
let cameraId = 0;
let isRecording = false;
let mediaRecorder = null;
let recordedChunks = [];
let currentMode = 'FILTER';
let currentFilter = 0;
let handsData = null;
let portalActive = false;
let portalFingers = 0;
let demoMode = false;

// Element
const $ = id => document.getElementById(id);
const c = $('c');
const statusEl = $('status');
const toastEl = $('toast');

// Inisialisasi
async function init() {
  try {
    canvas = c;
    ctx = canvas.getContext('2d');
    
    // Update loading text
    const loadingText = $('loading-t');
    loadingText.textContent = 'Memuat MediaPipe...';
    
    // Setup MediaPipe dengan timeout
    const vision = await Promise.race([
      FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout loading MediaPipe')), 30000))
    ]);
    
    loadingText.textContent = 'Memuat model tangan...';
    
    // Try GPU first, fallback to CPU
    try {
      handLandmarker = await Promise.race([
        HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/hand_landmarker.task',
            delegate: 'GPU'
          },
          runningMode: 'VIDEO',
          numHands: 2
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout loading hand model')), 30000))
      ]);
    } catch (gpuError) {
      console.warn('GPU failed, trying CPU:', gpuError);
      loadingText.textContent = 'Memuat model tangan (CPU)...';
      handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/hand_landmarker.task',
          delegate: 'CPU'
        },
        runningMode: 'VIDEO',
        numHands: 2
      });
    }
    
    loadingText.textContent = 'Mengakses kamera...';
    
    // Setup kamera
    await setupCamera();
    
    // Hide loading
    $('loading').classList.add('hidden');
    
    // Start loop
    requestAnimationFrame(loop);
    
  } catch (error) {
    console.error('Error init:', error);
    loadingText.textContent = 'Error: ' + error.message;
    loadingText.style.color = '#ff0000';
    
    // Add retry button
    const retryBtn = document.createElement('button');
    retryBtn.textContent = 'Coba Lagi';
    retryBtn.style.marginTop = '20px';
    retryBtn.style.padding = '10px 20px';
    retryBtn.style.fontSize = '16px';
    retryBtn.onclick = () => location.reload();
    $('loading').appendChild(retryBtn);
  }
}

async function setupCamera() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const videoDevices = devices.filter(device => device.kind === 'videoinput');
  
  const camSelect = $('cam');
  camSelect.innerHTML = '';
  videoDevices.forEach((device, index) => {
    const option = document.createElement('option');
    option.value = device.deviceId;
    option.text = device.label || `Kamera ${index + 1}`;
    camSelect.appendChild(option);
  });
  
  camSelect.addEventListener('change', async (e) => {
    cameraId = e.target.value;
    await startCamera();
  });
  
  await startCamera();
}

async function startCamera() {
  if (demoMode) {
    // Create demo video
    video = document.createElement('video');
    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.crossOrigin = 'anonymous';
    
    // Use a simple video or create canvas-based demo
    const demoCanvas = document.createElement('canvas');
    demoCanvas.width = 640;
    demoCanvas.height = 480;
    const demoCtx = demoCanvas.getContext('2d');
    
    // Animated demo
    function drawDemo() {
      demoCtx.fillStyle = '#1a1a2e';
      demoCtx.fillRect(0, 0, 640, 480);
      
      // Draw animated circles
      const time = Date.now() / 1000;
      for (let i = 0; i < 5; i++) {
        demoCtx.beginPath();
        demoCtx.arc(
          320 + Math.sin(time + i) * 100,
          240 + Math.cos(time + i * 0.5) * 100,
          30 + Math.sin(time * 2 + i) * 10,
          0, Math.PI * 2
        );
        demoCtx.fillStyle = `hsl(${(time * 50 + i * 72) % 360}, 70%, 50%)`;
        demoCtx.fill();
      }
      
      demoCtx.fillStyle = '#fff';
      demoCtx.font = '20px Arial';
      demoCtx.textAlign = 'center';
      demoCtx.fillText('DEMO MODE - Gunakan kamera untuk fitur lengkap', 320, 240);
      
      if (demoMode) {
        requestAnimationFrame(drawDemo);
      }
    }
    
    drawDemo();
    
    // Capture stream from canvas
    const stream = demoCanvas.captureStream(30);
    video.srcObject = stream;
    await video.play();
    
    canvas.width = 640;
    canvas.height = 480;
    return;
  }
  
  if (video) {
    video.srcObject.getTracks().forEach(track => track.stop());
  }
  
  try {
    video = document.createElement('video');
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: cameraId ? { exact: cameraId } : undefined }
    });
    
    await video.play();
    
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  } catch (error) {
    console.error('Camera error:', error);
    statusEl.textContent = 'Kamera tidak tersedia. Gunakan mode DEMO.';
    throw error;
  }
}

// Loop utama
async function loop() {
  if (video && handLandmarker) {
    // Deteksi tangan
    const results = await handLandmarker.detectForVideo(video, performance.now());
    handsData = results;
    
    // Proses gesture
    processGestures(results);
    
    // Render
    render(results);
  }
  
  requestAnimationFrame(loop);
}

// Proses gesture
function processGestures(results) {
  if (!results.landmarks || results.landmarks.length === 0) {
    portalActive = false;
    return;
  }
  
  const hand = results.landmarks[0];
  const fingers = countFingers(hand);
  
  // Portal gesture (cubit 2 jari)
  if (fingers === 2 && isPinching(hand)) {
    portalActive = true;
    portalFingers = fingers;
  } else if (portalActive && fingers === 0) {
    // Tutup portal
    portalActive = false;
    currentFilter = (currentFilter + 1) % FILTERS.length;
    showToast(`Filter: ${FILTERS[currentFilter]}`);
  }
}

// Hitung jari tegak
function countFingers(landmarks) {
  let count = 0;
  
  // Jempol
  if (landmarks[4].x < landmarks[3].x) count++;
  
  // 4 jari lainnya
  for (let i = 8; i <= 20; i += 4) {
    if (landmarks[i].y < landmarks[i - 2].y) count++;
  }
  
  return count;
}

// Cek cubitan
function isPinching(landmarks) {
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const distance = Math.sqrt(
    Math.pow(thumbTip.x - indexTip.x, 2) + 
    Math.pow(thumbTip.y - indexTip.y, 2)
  );
  return distance < 0.05;
}

// Render
function render(results) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // Gambar video dengan filter
  applyFilter();
  
  // Gambar tangan
  if (results.landmarks) {
    results.landmarks.forEach(landmarks => {
      drawHand(landmarks);
    });
  }
  
  // Gambar portal
  if (portalActive && results.landmarks) {
    drawPortal(results.landmarks[0]);
  }
  
  // Watermark
  drawWatermark();
}

// Apply filter
function applyFilter() {
  const filter = FILTERS[currentFilter];
  
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  
  switch (filter) {
    case 'MONO':
      for (let i = 0; i < data.length; i += 4) {
        const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
        data[i] = data[i + 1] = data[i + 2] = avg;
      }
      break;
      
    case 'INVERT':
      for (let i = 0; i < data.length; i += 4) {
        data[i] = 255 - data[i];
        data[i + 1] = 255 - data[i + 1];
        data[i + 2] = 255 - data[i + 2];
      }
      break;
      
    case 'SEPIA':
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        data[i] = Math.min(255, r * 0.393 + g * 0.769 + b * 0.189);
        data[i + 1] = Math.min(255, r * 0.349 + g * 0.686 + b * 0.168);
        data[i + 2] = Math.min(255, r * 0.272 + g * 0.534 + b * 0.131);
      }
      break;
      
    case 'NEON':
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, data[i] * 1.5);
        data[i + 1] = Math.min(255, data[i + 1] * 0.5);
        data[i + 2] = Math.min(255, data[i + 2] * 1.5);
      }
      break;
      
    // Filter lain bisa ditambahkan di sini
  }
  
  ctx.putImageData(imageData, 0, 0);
}

// Gambar tangan
function drawHand(landmarks) {
  ctx.strokeStyle = '#00ff00';
  ctx.lineWidth = 2;
  
  // Koneksi
  const connections = [
    [0, 1], [1, 2], [2, 3], [3, 4], // Jempol
    [0, 5], [5, 6], [6, 7], [7, 8], // Telunjuk
    [0, 9], [9, 10], [10, 11], [11, 12], // Tengah
    [0, 13], [13, 14], [14, 15], [15, 16], // Manis
    [0, 17], [17, 18], [18, 19], [19, 20], // Kelingking
    [5, 9], [9, 13], [13, 17] // Palm
  ];
  
  connections.forEach(([i, j]) => {
    const start = landmarks[i];
    const end = landmarks[j];
    ctx.beginPath();
    ctx.moveTo(start.x * canvas.width, start.y * canvas.height);
    ctx.lineTo(end.x * canvas.width, end.y * canvas.height);
    ctx.stroke();
  });
  
  // Titik
  landmarks.forEach(point => {
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    ctx.arc(point.x * canvas.width, point.y * canvas.height, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Gambar portal
function drawPortal(landmarks) {
  const thumb = landmarks[4];
  const index = landmarks[8];
  
  const centerX = (thumb.x + index.x) / 2 * canvas.width;
  const centerY = (thumb.y + index.y) / 2 * canvas.height;
  const radius = 50;
  
  ctx.strokeStyle = '#00ffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();
  
  // Nama filter
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(FILTERS[currentFilter], centerX, centerY);
}

// Watermark
function drawWatermark() {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.font = '12px Arial';
  ctx.textAlign = 'right';
  ctx.fillText(WATERMARK, canvas.width - 10, canvas.height - 10);
}

// Toast
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  setTimeout(() => toastEl.classList.add('hidden'), 2000);
}

// Mode buttons
const modes = ['FILTER', 'POKE', 'JARI', 'GITAR', 'KEKUATAN', 'EFEK', 'GAME'];
modes.forEach(mode => {
  const btn = $(`btn-${mode.toLowerCase()}`);
  if (btn) {
    btn.addEventListener('click', () => {
      currentMode = mode;
      document.querySelectorAll('#bar button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      showToast(`Mode: ${mode}`);
    });
  }
});

// Demo button
$('btn-demo').addEventListener('click', async () => {
  demoMode = !demoMode;
  $('btn-demo').classList.toggle('active', demoMode);
  showToast(demoMode ? 'Mode Demo Aktif' : 'Mode Demo Nonaktif');
  await startCamera();
});

// Foto
$('btn-foto').addEventListener('click', () => {
  const link = document.createElement('a');
  link.download = `retrolens_${Date.now()}.png`;
  link.href = canvas.toDataURL();
  link.click();
  showToast('Foto disimpan!');
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') {
    $('btn-foto').click();
  }
  if (e.key === 'd' || e.key === 'D') {
    $('btn-demo').click();
  }
  if (e.key === 'p' || e.key === 'P') {
    const currentIndex = modes.indexOf(currentMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    $(`btn-${modes[nextIndex].toLowerCase()}`).click();
  }
});

// Start
init();
