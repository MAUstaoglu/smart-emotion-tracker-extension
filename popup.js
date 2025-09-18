// popup.js - Smart Emotion Tracker popup interface

class PopupController {
    constructor() {
        this.isEnabled = false;
        this.currentTab = 'dashboard';
        this.emotionData = null;
        this.init();
    }

    async init() {
        console.log('🎭 Loading popup...');
        
        // Add event listeners
        this.setupEventListeners();
        
        // Load initial state
        await this.loadCurrentState();
        await this.loadData();
        
        console.log('✅ Popup ready');
    }

    setupEventListeners() {
        // Toggle switch
        const toggleSwitch = document.getElementById('toggleSwitch');
        toggleSwitch.addEventListener('click', () => {
            this.toggleEmotionDetection();
        });

        // Tab navigation
        document.querySelectorAll('.tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                const tabName = e.target.dataset.tab;
                this.switchTab(tabName);
            });
        });

        // Action buttons
        document.getElementById('refreshLogs')?.addEventListener('click', () => {
            this.loadEmotionLogs();
        });

        document.getElementById('clearLogs')?.addEventListener('click', () => {
            this.clearAllLogs();
        });

        document.getElementById('requestCamera')?.addEventListener('click', () => {
            this.requestCameraPermission();
        });

        // Background messages listener
        chrome.runtime.onMessage.addListener((message) => {
            if (message.action === 'emotionDetected') {
                this.onEmotionDetected(message.data);
            }
        });
    }

    async loadCurrentState() {
        try {
            const result = await chrome.storage.local.get(['emotionDetectionEnabled']);
            this.isEnabled = result.emotionDetectionEnabled !== false;
            this.updateToggleState();
        } catch (error) {
            console.error('❌ State loading error:', error);
        }
    }

    async loadData() {
        await Promise.all([
            this.loadStats(),
            this.loadEmotionLogs(),
            this.loadSettings()
        ]);
    }

    async loadStats() {
        try {
            const response = await chrome.runtime.sendMessage({
                action: 'getEmotionStats'
            });
            
            if (response?.stats) {
                this.updateDashboard(response.stats);
            }
        } catch (error) {
            console.error('❌ Statistics loading error:', error);
        }
    }

    async loadEmotionLogs() {
        try {
            const response = await chrome.runtime.sendMessage({
                action: 'getEmotionLogs',
                filter: { limit: 20 }
            });
            
            if (response?.logs) {
                this.updateEmotionList(response.logs);
            }
        } catch (error) {
            console.error('❌ Log loading error:', error);
        }
    }

    async loadSettings() {
        try {
            const result = await chrome.storage.local.get(['targetWebsites']);
            const websites = result.targetWebsites || [];
            this.updateWebsiteList(websites);
        } catch (error) {
            console.error('❌ Settings loading error:', error);
        }
    }

    updateToggleState() {
        const toggleSwitch = document.getElementById('toggleSwitch');
        const statusText = document.getElementById('statusText');
        
        if (this.isEnabled) {
            toggleSwitch.classList.add('active');
            statusText.textContent = 'Emotion detection active';
        } else {
            toggleSwitch.classList.remove('active');
            statusText.textContent = 'Emotion detection disabled';
        }
    }

    async toggleEmotionDetection() {
        this.isEnabled = !this.isEnabled;
        
        try {
            // Update storage
            await chrome.storage.local.set({
                emotionDetectionEnabled: this.isEnabled
            });
            
            // Send notification to content script
            const tabs = await chrome.tabs.query({active: true, currentWindow: true});
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, {
                    action: 'toggleEmotionDetection',
                    enabled: this.isEnabled
                });
            }
            
            this.updateToggleState();
            
            if (this.isEnabled) {
                this.showNotification('Emotion detection started');
            } else {
                this.showNotification('Emotion detection stopped');
            }
            
        } catch (error) {
            console.error('❌ Toggle error:', error);
        }
    }

    switchTab(tabName) {
        // Update tab activity
        document.querySelectorAll('.tab').forEach(tab => {
            tab.classList.remove('active');
        });
        document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
        
        // Show/hide content
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });
        document.getElementById(tabName).classList.add('active');
        
        this.currentTab = tabName;
        
        // Tab specific loading
        if (tabName === 'logs') {
            this.loadEmotionLogs();
        } else if (tabName === 'dashboard') {
            this.loadStats();
        }
    }

    updateDashboard(stats) {
        // Update numbers
        document.getElementById('todayCount').textContent = stats.todayLogs || 0;
        document.getElementById('totalCount').textContent = stats.totalLogs || 0;
        
        // Update emotion chart
        this.updateEmotionChart(stats.emotionCounts || {});
        
        // Show last emotion
        this.updateLastEmotion(stats);
    }

    updateEmotionChart(emotionCounts) {
        const chartContainer = document.getElementById('emotionChart');
        
        if (Object.keys(emotionCounts).length === 0) {
            chartContainer.innerHTML = '<div class="no-data">No data yet</div>';
            return;
        }
        
        const maxCount = Math.max(...Object.values(emotionCounts));
        const emotionEmojis = {
            'Happy': '😊',
            'Sad': '😢',
            'Angry': '😠',
            'Fearful': '😨',
            'Disgusted': '🤢',
            'Surprised': '😲',
            'Neutral': '😐'
        };
        
        let chartHTML = '';
        for (const [emotion, count] of Object.entries(emotionCounts)) {
            const height = (count / maxCount) * 80;
            chartHTML += `
                <div class="chart-bar" style="height: ${height}px">
                    <div class="chart-label">${emotionEmojis[emotion] || '🎭'}<br>${count}</div>
                </div>
            `;
        }
        
        chartContainer.innerHTML = chartHTML;
    }

    updateLastEmotion(stats) {
        const lastEmotionDiv = document.getElementById('lastEmotion');
        
        if (stats.dominantEmotion) {
            const emotionEmojis = {
                'Happy': '😊',
                'Sad': '😢',
                'Angry': '😠',
                'Fearful': '😨',
                'Disgusted': '🤢',
                'Surprised': '😲',
                'Neutral': '😐'
            };
            
            lastEmotionDiv.innerHTML = `
                <div class="emotion-item">
                    <div class="emotion-emoji">${emotionEmojis[stats.dominantEmotion.emotion] || '🎭'}</div>
                    <div class="emotion-details">
                        <div class="emotion-name">${stats.dominantEmotion.emotion}</div>
                        <div class="emotion-meta">Most common emotion (${stats.dominantEmotion.count} times)</div>
                    </div>
                    <div class="emotion-confidence">${stats.avgConfidence}%</div>
                </div>
            `;
        } else {
            lastEmotionDiv.innerHTML = '<div class="no-data">Not detected yet</div>';
        }
    }

    updateEmotionList(logs) {
        const emotionList = document.getElementById('emotionList');
        
        if (logs.length === 0) {
            emotionList.innerHTML = '<div class="no-data">No logs found yet</div>';
            return;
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
        
        let listHTML = '';
        logs.forEach(log => {
            const date = new Date(log.timestamp);
            const timeString = date.toLocaleTimeString('tr-TR', {
                hour: '2-digit',
                minute: '2-digit'
            });
            
            listHTML += `
                <div class="emotion-item">
                    <div class="emotion-emoji">${emotionEmojis[log.emotion] || '🎭'}</div>
                    <div class="emotion-details">
                        <div class="emotion-name">${log.emotion}</div>
                        <div class="emotion-meta">${log.website} • ${timeString}</div>
                    </div>
                    <div class="emotion-confidence">${Math.round(log.confidence * 100)}%</div>
                </div>
            `;
        });
        
        emotionList.innerHTML = listHTML;
    }

    updateWebsiteList(websites) {
        const websiteList = document.getElementById('websiteList');
        
        if (websites.length === 0) {
            websiteList.innerHTML = '<div class="no-data">Website list is empty</div>';
            return;
        }
        
        let listHTML = '';
        websites.forEach(website => {
            listHTML += `<div class="website-tag">${website}</div>`;
        });
        
        websiteList.innerHTML = listHTML;
    }

    async clearAllLogs() {
        if (confirm('All emotion logs will be deleted. Are you sure?')) {
            try {
                await chrome.runtime.sendMessage({
                    action: 'clearEmotionLogs'
                });
                
                this.showNotification('All logs cleared');
                await this.loadData();
                
            } catch (error) {
                console.error('❌ Log clearing error:', error);
            }
        }
    }

    async requestCameraPermission() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({video: true});
            stream.getTracks().forEach(track => track.stop());
            this.showNotification('Camera permission granted');
        } catch (error) {
            this.showNotification('Camera permission denied');
        }
    }

    onEmotionDetected(emotionData) {
        // Real-time update
        this.loadStats();
        if (this.currentTab === 'logs') {
            this.loadEmotionLogs();
        }
    }

    showNotification(message) {
        // Simple notification system
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 10px;
            right: 10px;
            background: #667eea;
            color: white;
            padding: 10px 15px;
            border-radius: 5px;
            font-size: 12px;
            z-index: 1000;
            animation: slideIn 0.3s ease;
        `;
        notification.textContent = message;
        document.body.appendChild(notification);
        
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 3000);
    }
}

// Start when popup loads
document.addEventListener('DOMContentLoaded', () => {
    new PopupController();
});
