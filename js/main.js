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
    
    // Setup MediaPipe
    const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm');
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/hand_landmarker.task',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      numHands: 2
    });
    
    // Setup kamera
    await setupCamera();
    
    // Hide loading
    $('loading').classList.add('hidden');
    
    // Start loop
    requestAnimationFrame(loop);
    
  } catch (error) {
    console.error('Error init:', error);
    statusEl.textContent = 'Error: ' + error.message;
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
  if (video) {
    video.srcObject.getTracks().forEach(track => track.stop());
  }
  
  video = document.createElement('video');
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    video: { deviceId: cameraId ? { exact: cameraId } : undefined }
  });
  
  await video.play();
  
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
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
  if (e.key === 'p' || e.key === 'P') {
    const currentIndex = modes.indexOf(currentMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    $(`btn-${modes[nextIndex].toLowerCase()}`).click();
  }
});

// Start
init();
