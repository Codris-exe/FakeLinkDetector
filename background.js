// SafeLink Scanner - Background Script
class BackgroundScanner {
    constructor() {
        this.blockedDomains = new Set();
        this.scanHistory = [];
        this.threatCount = 0;
        
        this.init();
    }

    init() {
        this.setupEventListeners();
        this.loadBlockedDomains();
        this.setupAlarms();
    }

    setupEventListeners() {
        // Listen for messages from content scripts
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            this.handleMessage(message, sender, sendResponse);
            return true; // Keep message channel open for async response
        });

        // Monitor tab updates
        chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            this.handleTabUpdate(tabId, changeInfo, tab);
        });

        // Monitor navigation
        chrome.webNavigation.onBeforeNavigate.addListener((details) => {
            this.handleNavigation(details);
        });

        // Handle extension installation
        chrome.runtime.onInstalled.addListener((details) => {
            this.handleInstallation(details);
        });
    }

    async handleMessage(message, sender, sendResponse) {
        try {
            switch (message.action) {
                case 'threat_detected':
                    await this.handleThreatDetected(message.data, sender);
                    sendResponse({ success: true });
                    break;
                    
                case 'get_scan_history':
                    const history = await this.getScanHistory();
                    sendResponse({ success: true, data: history });
                    break;
                    
                case 'block_domain':
                    await this.blockDomain(message.data.domain);
                    sendResponse({ success: true });
                    break;
                    
                case 'unblock_domain':
                    await this.unblockDomain(message.data.domain);
                    sendResponse({ success: true });
                    break;
                    
                default:
                    sendResponse({ success: false, error: 'Unknown action' });
            }
        } catch (error) {
            console.error('Background script error:', error);
            sendResponse({ success: false, error: error.message });
        }
    }

    async handleThreatDetected(data, sender) {
        const { url, result } = data;
        
        // Update threat count
        this.threatCount++;
        await this.updateBadge();
        
        // Log the threat
        console.log('Threat detected:', { url, score: result.score, issues: result.issues });
        
        // Store in scan history
        await this.storeThreatData(url, result, sender.tab);
        
        // Show notification if enabled
        await this.showThreatNotification(url, result);
        
        // Auto-block high-risk domains if enabled
        if (result.score >= 75) {
            await this.considerDomainBlocking(url, result);
        }
    }

    async handleTabUpdate(tabId, changeInfo, tab) {
        // Update badge when tab becomes active
        if (changeInfo.status === 'complete' && tab.url) {
            try {
                const result = await this.quickScanURL(tab.url);
                if (result.threat === 'danger') {
                    this.setBadgeForTab(tabId, 'danger');
                } else if (result.threat === 'warning') {
                    this.setBadgeForTab(tabId, 'warning');
                } else {
                    this.setBadgeForTab(tabId, 'safe');
                }
            } catch (error) {
                console.error('Error updating badge for tab:', error);
            }
        }
    }

    async handleNavigation(details) {
        if (details.frameId === 0) { // Main frame only
            const domain = this.extractDomain(details.url);
            
            // Check if domain is blocked
            if (this.blockedDomains.has(domain)) {
                // Attempt to block navigation (limited in Manifest V3)
                try {
                    chrome.tabs.update(details.tabId, {
                        url: chrome.runtime.getURL('blocked.html') + '?url=' + encodeURIComponent(details.url)
                    });
                } catch (error) {
                    console.error('Could not redirect blocked URL:', error);
                }
            }
        }
    }

    handleInstallation(details) {
        if (details.reason === 'install') {
            // Set up default settings
            this.initializeSettings();
            
            // Show welcome notification
            this.showWelcomeNotification();
        }
    }

    async initializeSettings() {
        const defaultSettings = {
            enableNotifications: true,
            enableAutoBlock: false,
            scanDepth: 'medium',
            blockThreshold: 75
        };
        
        await chrome.storage.sync.set({ settings: defaultSettings });
    }

    async showWelcomeNotification() {
        chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon-48.png',
            title: 'SafeLink Scanner Installed',
            message: 'Your browser is now protected against malicious URLs. Click the extension icon to scan any URL.'
        });
    }

    async quickScanURL(url) {
        // Simplified scan for background processing
        const result = {
            url: url,
            threat: 'safe',
            score: 0,
            issues: []
        };

        try {
            const urlObj = new URL(url);
            
            // Quick checks for obvious threats
            const suspiciousPatterns = {
                ipAddress: /[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}/,
                suspiciousTLD: /\.(tk|ml|ga|cf|xyz|top|click|download)$/i,
                homographs: /[а-яё]/i
            };
            
            if (suspiciousPatterns.ipAddress.test(urlObj.hostname)) {
                result.score += 30;
                result.issues.push('IP address');
            }
            
            if (suspiciousPatterns.suspiciousTLD.test(urlObj.hostname)) {
                result.score += 25;
                result.issues.push('Suspicious TLD');
            }
            
            if (suspiciousPatterns.homographs.test(urlObj.hostname)) {
                result.score += 35;
                result.issues.push('Suspicious characters');
            }
            
            // Check blocked domains
            const domain = this.extractDomain(url);
            if (this.blockedDomains.has(domain)) {
                result.score += 100;
                result.threat = 'danger';
                result.issues.push('Blocked domain');
            } else if (result.score >= 50) {
                result.threat = 'danger';
            } else if (result.score >= 25) {
                result.threat = 'warning';
            }
            
        } catch (error) {
            result.score = 100;
            result.threat = 'danger';
            result.issues.push('Invalid URL');
        }
        
        return result;
    }

    async updateBadge() {
        const color = this.threatCount > 0 ? '#f44336' : '#4CAF50';
        const text = this.threatCount > 0 ? this.threatCount.toString() : '';
        
        chrome.action.setBadgeBackgroundColor({ color });
        chrome.action.setBadgeText({ text });
    }

    setBadgeForTab(tabId, status) {
        const colors = {
            safe: '#4CAF50',
            warning: '#ff9800',
            danger: '#f44336'
        };
        
        const texts = {
            safe: '',
            warning: '!',
            danger: '⚠'
        };
        
        chrome.action.setBadgeBackgroundColor({ 
            color: colors[status] || colors.safe,
            tabId 
        });
        
        chrome.action.setBadgeText({ 
            text: texts[status] || '',
            tabId 
        });
    }

    async storeThreatData(url, result, tab) {
        try {
            const data = await chrome.storage.local.get(['threatLog']) || {};
            const threatLog = data.threatLog || [];
            
            threatLog.unshift({
                url: url,
                result: result,
                tab: {
                    id: tab?.id,
                    title: tab?.title,
                    url: tab?.url
                },
                timestamp: Date.now()
            });
            
            // Keep only last 500 threats
            if (threatLog.length > 500) {
                threatLog.splice(500);
            }
            
            await chrome.storage.local.set({ threatLog });
        } catch (error) {
            console.error('Error storing threat data:', error);
        }
    }

    async showThreatNotification(url, result) {
        try {
            const settings = await this.getSettings();
            if (!settings.enableNotifications) return;
            
            const domain = this.extractDomain(url);
            
            chrome.notifications.create({
                type: 'basic',
                iconUrl: 'icons/icon-48.png',
                title: 'SafeLink Scanner Alert',
                message: `Dangerous website detected: ${domain}\nRisk Score: ${result.score}/100`,
                priority: 2
            });
        } catch (error) {
            console.error('Error showing notification:', error);
        }
    }

    async considerDomainBlocking(url, result) {
        try {
            const settings = await this.getSettings();
            if (!settings.enableAutoBlock) return;
            
            const domain = this.extractDomain(url);
            
            // Don't block major legitimate domains
            const whitelist = [
                'google.com', 'facebook.com', 'microsoft.com', 'amazon.com',
                'apple.com', 'netflix.com', 'youtube.com', 'github.com'
            ];
            
            const isWhitelisted = whitelist.some(d => domain.includes(d));
            if (isWhitelisted) return;
            
            if (result.score >= settings.blockThreshold) {
                await this.blockDomain(domain);
                
                chrome.notifications.create({
                    type: 'basic',
                    iconUrl: 'icons/icon-48.png',
                    title: 'Domain Auto-Blocked',
                    message: `${domain} has been automatically blocked due to high risk score (${result.score}/100)`
                });
            }
        } catch (error) {
            console.error('Error considering domain blocking:', error);
        }
    }

    async blockDomain(domain) {
        this.blockedDomains.add(domain);
        await this.saveBlockedDomains();
    }

    async unblockDomain(domain) {
        this.blockedDomains.delete(domain);
        await this.saveBlockedDomains();
    }

    async loadBlockedDomains() {
        try {
            const data = await chrome.storage.local.get(['blockedDomains']);
            if (data.blockedDomains) {
                this.blockedDomains = new Set(data.blockedDomains);
            }
        } catch (error) {
            console.error('Error loading blocked domains:', error);
        }
    }

    async saveBlockedDomains() {
        try {
            await chrome.storage.local.set({ 
                blockedDomains: Array.from(this.blockedDomains) 
            });
        } catch (error) {
            console.error('Error saving blocked domains:', error);
        }
    }

    async getScanHistory() {
        try {
            const data = await chrome.storage.local.get(['scanHistory']);
            return data.scanHistory || [];
        } catch (error) {
            console.error('Error getting scan history:', error);
            return [];
        }
    }

    async getSettings() {
        try {
            const data = await chrome.storage.sync.get(['settings']);
            return data.settings || {
                enableNotifications: true,
                enableAutoBlock: false,
                scanDepth: 'medium',
                blockThreshold: 75
            };
        } catch (error) {
            console.error('Error getting settings:', error);
            return {};
        }
    }

    setupAlarms() {
        // Clean up old data every day
        chrome.alarms.create('cleanup', { periodInMinutes: 24 * 60 });
        
        chrome.alarms.onAlarm.addListener((alarm) => {
            if (alarm.name === 'cleanup') {
                this.cleanupOldData();
            }
        });
    }

    async cleanupOldData() {
        try {
            const cutoff = Date.now() - (30 * 24 * 60 * 60 * 1000); // 30 days
            
            // Clean scan history
            const scanData = await chrome.storage.local.get(['scanHistory']);
            if (scanData.scanHistory) {
                const filtered = scanData.scanHistory.filter(item => 
                    item.timestamp > cutoff
                );
                await chrome.storage.local.set({ scanHistory: filtered });
            }
            
            // Clean threat log
            const threatData = await chrome.storage.local.get(['threatLog']);
            if (threatData.threatLog) {
                const filtered = threatData.threatLog.filter(item => 
                    item.timestamp > cutoff
                );
                await chrome.storage.local.set({ threatLog: filtered });
            }
            
            console.log('Cleanup completed');
        } catch (error) {
            console.error('Error during cleanup:', error);
        }
    }

    extractDomain(url) {
        try {
            return new URL(url).hostname;
        } catch {
            return url;
        }
    }
}

// Initialize background scanner
const backgroundScanner = new BackgroundScanner();