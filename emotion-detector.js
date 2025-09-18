// emotion-detector.js - AI-powered facial emotion detection
class EmotionDetector {
    constructor() {
        this.isDetecting = false;
        this.detectionInterval = null;
        this.videoElement = null;
        this.canvas = null;
        this.emotions = [];
        this.modelsLoaded = false;
        this.lastEmotionTime = 0;
        this.lastHintTime = 0;
        this.emotionHistory = [];
        
        // Debug information
        console.log('🔧 EmotionDetector Debug Info:', {
            faceAPIAvailable: typeof faceapi !== 'undefined',
            chromeRuntime: !!chrome.runtime,
            documentReady: document.readyState,
            extensionURL: chrome.runtime ? chrome.runtime.getURL('face-api.min.js') : 'N/A'
        });
        
        this.init();
    }

    async init() {
        console.log('🎭 Emotion Tracker starting...');
        
        // Check debug mode
        const urlParams = new URLSearchParams(window.location.search);
        this.debugMode = urlParams.has('debug') || window.location.hostname === 'localhost';
        
        // Check if extension is active
        const isEnabled = await this.getStorageData('emotionDetectionEnabled');
        if (!isEnabled) {
            console.log('❌ Emotion detection disabled');
            return;
        }

        try {
            // Face-api.js should be loaded with content script
            await this.waitForFaceAPI();
            console.log('✅ Face-api.js ready');
            
            // Load AI models
            await this.loadModels();
            console.log('✅ AI models ready');
            
            // Setup camera
            await this.setupCamera();
            console.log('✅ Camera ready');
            
            // Start detection
            this.startDetection();
            
        } catch (error) {
            console.error('❌ Initialization error:', error);
            this.showNotification('Emotion detection could not be started: ' + error.message);
        }
    }

    async waitForFaceAPI() {
        return new Promise((resolve, reject) => {
            if (typeof faceapi !== 'undefined' && faceapi.nets) {
                console.log('✅ Face-api.js already available');
                resolve();
                return;
            }

            console.log('⏳ Waiting for Face-api.js...');
            let attempts = 0;
            const maxAttempts = 30; // 3 seconds
            
            const checkFaceAPI = () => {
                attempts++;
                
                if (typeof faceapi !== 'undefined' && faceapi.nets) {
                    console.log('✅ Face-api.js ready');
                    resolve();
                } else if (attempts >= maxAttempts) {
                    console.error('❌ Face-api.js not ready in 3 seconds');
                    console.log('🔧 Debug:', {
                        faceapi: typeof faceapi,
                        window_faceapi: typeof window.faceapi,
                        global_faceapi: typeof globalThis.faceapi
                    });
                    reject(new Error('Face-api.js could not be loaded with content script'));
                } else {
                    setTimeout(checkFaceAPI, 100);
                }
            };
            
            setTimeout(checkFaceAPI, 100);
        });
    }

    async loadModels() {
        try {
            console.log('📦 Loading AI models...');
            
            // Check if Face-api is available
            if (typeof faceapi === 'undefined') {
                console.error('❌ faceapi global variable not found');
                throw new Error('Face-api.js not loaded');
            }
            
            if (!faceapi.nets) {
                console.error('❌ faceapi.nets not found');
                throw new Error('Face-api.js nets module missing');
            }
            
            console.log('✅ Face-api.js validated, nets available');
            
            // Load Face-api.js models from CDN
            const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@latest/model';
            
            console.log('📥 Loading SSD MobileNet model...');
            await faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL);
            
            console.log('📥 Loading Face Expression model...');
            await faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL);
            
            console.log('📥 Loading Face Landmark model...');
            await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
            
            this.modelsLoaded = true;
            console.log('✅ All AI models loaded successfully');
            
        } catch (error) {
            console.error('❌ AI model loading error:', error);
            console.log('🔄 Fallback: Trying TinyFaceDetector...');
            
            // Try TinyFaceDetector as fallback
            try {
                // Check if Face-api is still available
                if (typeof faceapi === 'undefined' || !faceapi.nets) {
                    throw new Error('Face-api.js not available for fallback either');
                }
                
                const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@latest/model';
                console.log('📥 Loading TinyFaceDetector model...');
                await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
                
                console.log('📥 Face Expression model (fallback) loading...');
                await faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL);
                
                this.modelsLoaded = true;
                console.log('✅ Fallback AI models loaded');
            } catch (fallbackError) {
                console.error('❌ Fallback model loading error:', fallbackError);
                throw new Error('AI models could not be loaded: ' + fallbackError.message);
            }
        }
    }

    async setupCamera() {
        try {
            console.log('📹 Starting camera setup...');
            
            // Create camera video element
            this.videoElement = document.createElement('video');
            
            if (this.debugMode) {
                // Show camera in debug mode
                this.videoElement.style.cssText = `
                    position: fixed;
                    top: 20px;
                    left: 20px;
                    width: 320px;
                    height: 240px;
                    z-index: 9999;
                    border: 2px solid #4CAF50;
                    border-radius: 10px;
                `;
                console.log('🐛 Debug mode: Camera feed visible');
            } else {
                // Hidden in normal mode
                this.videoElement.style.cssText = `
                    position: fixed;
                    top: -1000px;
                    left: -1000px;
                    width: 640px;
                    height: 480px;
                    z-index: -1;
                `;
            }
            this.videoElement.autoplay = true;
            this.videoElement.muted = true;
            this.videoElement.playsInline = true;
            document.body.appendChild(this.videoElement);

            // Create canvas
            this.canvas = document.createElement('canvas');
            this.canvas.style.display = 'none';
            this.canvas.width = 640;
            this.canvas.height = 480;
            document.body.appendChild(this.canvas);

            // Request camera access - higher resolution
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { 
                    width: { ideal: 640 },
                    height: { ideal: 480 },
                    facingMode: 'user',
                    frameRate: { ideal: 30 }
                }
            });
            
            this.videoElement.srcObject = stream;
            
            // Wait until video is fully loaded
            await new Promise((resolve) => {
                this.videoElement.onloadedmetadata = () => {
                    this.videoElement.play();
                    resolve();
                };
            });
            
            console.log('✅ Camera started - Resolution:', this.videoElement.videoWidth, 'x', this.videoElement.videoHeight);
            
        } catch (error) {
            console.error('❌ Camera access error:', error);
            this.showNotification('Camera access denied. Emotion detection disabled.');
        }
    }

    startDetection() {
        console.log('🔍 Emotion detection startup check...');
        console.log('📊 Status report:', {
            modelsLoaded: this.modelsLoaded,
            videoElement: !!this.videoElement,
            videoReady: this.videoElement ? this.videoElement.readyState : 'N/A',
            videoWidth: this.videoElement ? this.videoElement.videoWidth : 'N/A',
            faceAPIAvailable: typeof faceapi !== 'undefined'
        });
        
        if (!this.modelsLoaded) {
            console.log('❌ AI models not loaded');
            this.showNotification('AI models could not be loaded. Please refresh the page.');
            return;
        }
        
        if (!this.videoElement) {
            console.log('❌ Video element could not be created');
            this.showNotification('Camera could not be started. Check camera permission.');
            return;
        }
        
        if (this.videoElement.videoWidth === 0) {
            console.log('⏳ Video not ready yet, waiting 2 seconds...');
            setTimeout(() => {
                this.startDetection();
            }, 2000);
            return;
        }

        console.log('🎯 ✅ Emotion detection started');
        this.isDetecting = true;

        // Detect emotion every 10 seconds
        this.detectionInterval = setInterval(() => {
            this.detectEmotion();
        }, 10000); // 10 seconds

        // First detection (after 5 seconds)
        setTimeout(() => {
            this.detectEmotion();
        }, 5000);
        
        // Notify user
        this.showNotification('🎭 Emotion detection started! Look at the camera.');
    }

    async detectEmotion() {
        if (!this.isDetecting || !this.videoElement || this.videoElement.videoWidth === 0) {
            console.log('🔍 Video not ready, skipping detection');
            return;
        }

        try {
            console.log('🔍 Trying face detection...', 'Video size:', this.videoElement.videoWidth, 'x', this.videoElement.videoHeight);
            
            // First try SSD MobileNet (more accurate)
            let detections;
            try {
                detections = await faceapi
                    .detectAllFaces(this.videoElement, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.3 }))
                    .withFaceExpressions();
                
                console.log('🎯 SSD MobileNet detection result:', detections ? detections.length : 0, 'faces');
            } catch (ssdError) {
                console.log('⚠️ SSD MobileNet failed, trying TinyFaceDetector...');
                // Fallback: TinyFaceDetector
                detections = await faceapi
                    .detectAllFaces(this.videoElement, new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.3 }))
                    .withFaceExpressions();
                
                console.log('🎯 TinyFaceDetector detection result:', detections ? detections.length : 0, 'faces');
            }

            if (detections && detections.length > 0) {
                const expressions = detections[0].expressions;
                const dominantEmotion = this.getDominantEmotion(expressions);
                
                const emotionData = {
                    emotion: dominantEmotion.emotion,
                    confidence: dominantEmotion.confidence,
                    timestamp: new Date().toISOString(),
                    website: window.location.hostname,
                    url: window.location.href,
                    expressions: expressions
                };

                console.log(`😊 ✅ Detected emotion: ${dominantEmotion.emotion} (${Math.round(dominantEmotion.confidence * 100)}%)`);
                
                // Save emotion
                await this.saveEmotion(emotionData);
                this.emotionHistory.push(emotionData);
                
                
                this.updateEmotionIndicator(dominantEmotion);
                
            } else {
                console.log('🔍 ❌ No face detected - Please look at the camera at the right angle');
                
                // Add debug information
                console.log('🔧 Debug info:', {
                    videoReady: this.videoElement.readyState === 4,
                    videoWidth: this.videoElement.videoWidth,
                    videoHeight: this.videoElement.videoHeight,
                    modelsLoaded: this.modelsLoaded
                });
                
                // Show hint to user when no face is detected
                this.showDetectionHint();
            }
        } catch (error) {
            console.error('❌ Emotion detection error:', error);
            console.log('🔧 Error details:', {
                message: error.message,
                videoElement: !!this.videoElement,
                modelsLoaded: this.modelsLoaded
            });
        }
    }

    getDominantEmotion(expressions) {
        const emotions = Object.entries(expressions);
        const dominant = emotions.reduce((max, current) => 
            current[1] > max[1] ? current : max
        );
        
        return {
            emotion: this.translateEmotion(dominant[0]),
            confidence: dominant[1]
        };
    }

    translateEmotion(emotion) {
        const translations = {
            'happy': 'Happy',
            'sad': 'Sad',
            'angry': 'Angry',
            'fearful': 'Fearful',
            'disgusted': 'Disgusted',
            'surprised': 'Surprised',
            'neutral': 'Neutral'
        };
        return translations[emotion] || emotion;
    }

    async saveEmotion(emotionData) {
        try {
            // Send to background script
            await chrome.runtime.sendMessage({
                action: 'saveEmotion',
                data: emotionData
            });
        } catch (error) {
            console.error('❌ Emotion saving error:', error);
        }
    }

    updateEmotionIndicator(emotion) {
        // Create a small emotion indicator on the page
        let indicator = document.getElementById('emotion-indicator');
        
        if (!indicator) {
            indicator = document.createElement('div');
            indicator.id = 'emotion-indicator';
            indicator.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                z-index: 10000;
                background: rgba(0,0,0,0.8);
                color: white;
                padding: 10px 15px;
                border-radius: 25px;
                font-family: Arial, sans-serif;
                font-size: 14px;
                box-shadow: 0 2px 10px rgba(0,0,0,0.3);
                transition: all 0.3s ease;
            `;
            document.body.appendChild(indicator);
        }

        const emotionEmojis = {
            'Happy': '😊',
            'Sad': '😢',
            'Angry': '😠',
            'Fearful': '😨',
            'Disgusted': '🤢',
            'Surprised': '😲',
            'Neutral': '😐'
        };

        indicator.innerHTML = `
            ${emotionEmojis[emotion.emotion] || '🎭'} 
            ${emotion.emotion} 
            <span style="opacity: 0.7;">(${Math.round(emotion.confidence * 100)}%)</span>
        `;

        // Hide after 5 seconds
        setTimeout(() => {
            if (indicator) {
                indicator.style.opacity = '0.3';
            }
        }, 5000);
    }

    showDetectionHint() {
        // Only show hint every 30 seconds (avoid spam)
        const now = Date.now();
        if (now - this.lastHintTime < 30000) return;
        this.lastHintTime = now;
        
        const hints = [
            '💡 Look straight at the camera and center your face',
            '💡 Make sure there is enough light',
            '💡 Stay 50-100 cm away from the camera',
            '💡 Don\'t bring your face too close'
        ];
        
        const randomHint = hints[Math.floor(Math.random() * hints.length)];
        this.showNotification(randomHint);
    }

    showNotification(message) {
        // Show simple notification
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 10001;
            background: #ff5722;
            color: white;
            padding: 15px 25px;
            border-radius: 5px;
            font-family: Arial, sans-serif;
            font-size: 14px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.3);
        `;
        notification.textContent = message;
        document.body.appendChild(notification);

        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 5000);
    }

    async getStorageData(key) {
        return new Promise((resolve) => {
            chrome.storage.local.get([key], (result) => {
                resolve(result[key] || false);
            });
        });
    }

    stop() {
        this.isDetecting = false;
        if (this.detectionInterval) {
            clearInterval(this.detectionInterval);
        }
        
        if (this.videoElement && this.videoElement.srcObject) {
            this.videoElement.srcObject.getTracks().forEach(track => track.stop());
        }
        
        console.log('⏹️ Emotion detection stopped');
    }
}

// Start when extension loads
console.log('🎭 Emotion Tracker content script loaded');

let emotionDetectorInstance = null;

async function initializeEmotionDetector() {
    try {
        console.log('🚀 EmotionDetector starting...');
        
        // Check settings from storage
        const result = await chrome.storage.local.get(['emotionDetectionEnabled']);
        const isEnabled = result.emotionDetectionEnabled !== false; // Default is true
        
        console.log('📋 Emotion detection status:', isEnabled);
        
        if (isEnabled) {
            if (emotionDetectorInstance) {
                console.log('⚠️ EmotionDetector already running');
                return;
            }
            
            emotionDetectorInstance = new EmotionDetector();
            console.log('✅ EmotionDetector started');
        } else {
            console.log('❌ Emotion detection disabled in settings');
        }
        
    } catch (error) {
        console.error('❌ EmotionDetector start error:', error);
    }
}

// Start based on page state
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeEmotionDetector);
} else if (document.readyState === 'interactive') {
    setTimeout(initializeEmotionDetector, 1000);
} else {
    // complete
    initializeEmotionDetector();
}

// Listen to messages from extension
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'toggleEmotionDetection') {
        if (request.enabled) {
            console.log('🔄 Emotion detection manually activated...');
            if (!emotionDetectorInstance) {
                emotionDetectorInstance = new EmotionDetector();
            }
        } else {
            console.log('⏹️ Emotion detection manually stopped...');
            if (emotionDetectorInstance) {
                emotionDetectorInstance.stop();
                emotionDetectorInstance = null;
            }
            // Remove UI elements
            const indicator = document.getElementById('emotion-indicator');
            if (indicator) {
                indicator.remove();
            }
        }
        sendResponse({success: true});
    }
});
