// background.js - Background service worker managing emotion logs

class EmotionLogger {
    constructor() {
        this.setupListeners();
        console.log('🎭 Emotion Logger background script started');
    }

    setupListeners() {
        // Listen to messages from content script
        chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
            switch (request.action) {
                case 'saveEmotion':
                    this.saveEmotionLog(request.data);
                    sendResponse({success: true});
                    break;
                    
                case 'getEmotionLogs':
                    this.getEmotionLogs(request.filter).then(logs => {
                        sendResponse({logs: logs});
                    });
                    return true; // For async response
                    
                case 'clearEmotionLogs':
                    this.clearEmotionLogs();
                    sendResponse({success: true});
                    break;
                    
                case 'getEmotionStats':
                    this.getEmotionStats().then(stats => {
                        sendResponse({stats: stats});
                    });
                    return true; // For async response
            }
        });

        // Set default settings when extension is loaded
        chrome.runtime.onInstalled.addListener(() => {
            chrome.storage.local.set({
                emotionDetectionEnabled: true,
                emotionLogs: [],
                targetWebsites: [
                    'youtube.com',
                    'netflix.com', 
                    'instagram.com',
                    'facebook.com',
                    'twitter.com',
                    'tiktok.com'
                ]
            });
            console.log('🎭 Extension installed and settings configured');
        });
    }

    async saveEmotionLog(emotionData) {
        try {
            // Get existing logs
            const result = await chrome.storage.local.get(['emotionLogs']);
            const logs = result.emotionLogs || [];
            
            // Add new log
            const logEntry = {
                id: Date.now(),
                ...emotionData,
                sessionId: this.getSessionId()
            };
            
            logs.push(logEntry);
            
            // Keep last 1000 logs (for performance)
            if (logs.length > 1000) {
                logs.splice(0, logs.length - 1000);
            }
            
            // Save
            await chrome.storage.local.set({emotionLogs: logs});
            
            console.log(`💾 Emotion saved: ${emotionData.emotion} (${emotionData.website})`);
            
            // Send notification to popup (if open)
            try {
                chrome.runtime.sendMessage({
                    action: 'emotionDetected',
                    data: logEntry
                });
            } catch (e) {
                // Normal error if popup is not open
            }
            
        } catch (error) {
            console.error('❌ Emotion saving error:', error);
        }
    }

    async getEmotionLogs(filter = {}) {
        try {
            const result = await chrome.storage.local.get(['emotionLogs']);
            let logs = result.emotionLogs || [];
            
            // Filtering
            if (filter.website) {
                logs = logs.filter(log => log.website.includes(filter.website));
            }
            
            if (filter.emotion) {
                logs = logs.filter(log => log.emotion === filter.emotion);
            }
            
            if (filter.date) {
                const today = new Date().toDateString();
                logs = logs.filter(log => {
                    const logDate = new Date(log.timestamp).toDateString();
                    return logDate === today;
                });
            }
            
            if (filter.limit) {
                logs = logs.slice(-filter.limit);
            }
            
            // Sort by date (newest first)
            logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
            
            return logs;
            
        } catch (error) {
            console.error('❌ Log reading error:', error);
            return [];
        }
    }

    async clearEmotionLogs() {
        try {
            await chrome.storage.local.set({emotionLogs: []});
            console.log('🗑️ All emotion logs cleared');
        } catch (error) {
            console.error('❌ Log clearing error:', error);
        }
    }

    async getEmotionStats() {
        try {
            const logs = await this.getEmotionLogs();
            
            // Today's logs
            const today = new Date().toDateString();
            const todayLogs = logs.filter(log => {
                const logDate = new Date(log.timestamp).toDateString();
                return logDate === today;
            });
            
            // Emotion distribution
            const emotionCounts = {};
            todayLogs.forEach(log => {
                emotionCounts[log.emotion] = (emotionCounts[log.emotion] || 0) + 1;
            });
            
            // Website distribution
            const websiteCounts = {};
            todayLogs.forEach(log => {
                websiteCounts[log.website] = (websiteCounts[log.website] || 0) + 1;
            });
            
            // Most common emotion
            const dominantEmotion = Object.entries(emotionCounts)
                .sort(([,a], [,b]) => b - a)[0];
            
            // Average confidence score
            const avgConfidence = todayLogs.length > 0 
                ? todayLogs.reduce((sum, log) => sum + log.confidence, 0) / todayLogs.length
                : 0;
            
            return {
                totalLogs: logs.length,
                todayLogs: todayLogs.length,
                emotionCounts,
                websiteCounts,
                dominantEmotion: dominantEmotion ? {
                    emotion: dominantEmotion[0],
                    count: dominantEmotion[1]
                } : null,
                avgConfidence: Math.round(avgConfidence * 100),
                lastUpdate: todayLogs.length > 0 ? todayLogs[0].timestamp : null
            };
            
        } catch (error) {
            console.error('❌ Statistics calculation error:', error);
            return {};
        }
    }

    getSessionId() {
        // Generate simple ID for browser session
        if (!this.sessionId) {
            this.sessionId = Date.now().toString(36) + Math.random().toString(36).substr(2);
        }
        return this.sessionId;
    }

    // Automatic log cleanup (delete logs older than 7 days)
    async cleanOldLogs() {
        try {
            const result = await chrome.storage.local.get(['emotionLogs']);
            const logs = result.emotionLogs || [];
            
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
            
            const filteredLogs = logs.filter(log => {
                return new Date(log.timestamp) > sevenDaysAgo;
            });
            
            if (filteredLogs.length !== logs.length) {
                await chrome.storage.local.set({emotionLogs: filteredLogs});
                console.log(`🧹 ${logs.length - filteredLogs.length} old logs cleaned`);
            }
            
        } catch (error) {
            console.error('❌ Old log cleanup error:', error);
        }
    }
}

// Start background script
const emotionLogger = new EmotionLogger();

// Clean old logs every 24 hours
setInterval(() => {
    emotionLogger.cleanOldLogs();
}, 24 * 60 * 60 * 1000); // 24 hours
