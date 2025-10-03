// SafeLink Scanner - Content Script
class ContentScanner {
    constructor() {
        this.isScanning = false;
        this.lastScannedUrl = '';
        this.warningDisplayed = false;
        
        this.init();
    }

    init() {
        // Only run on main frame (not iframes)
        if (window !== window.top) return;
        
        this.scanCurrentPage();
        this.setupNavigationListener();
        this.setupLinkMonitoring();
    }

    async scanCurrentPage() {
        const currentUrl = window.location.href;
        
        // Skip if already scanned this URL
        if (currentUrl === this.lastScannedUrl || this.isScanning) return;
        
        this.isScanning = true;
        this.lastScannedUrl = currentUrl;
        
        try {
            const result = await this.analyzeURL(currentUrl);
            
            if (result.threat === 'danger') {
                this.showWarningBanner(result);
                this.notifyBackground('threat_detected', { url: currentUrl, result });
            } else if (result.threat === 'warning') {
                this.showCautionIndicator(result);
            }
            
            // Store scan result
            await this.storeScanResult(currentUrl, result);
            
        } catch (error) {
            console.error('SafeLink Scanner error:', error);
        } finally {
            this.isScanning = false;
        }
    }

    setupNavigationListener() {
        // Listen for URL changes (SPA navigation)
        let currentUrl = window.location.href;
        
        const observer = new MutationObserver(() => {
            if (window.location.href !== currentUrl) {
                currentUrl = window.location.href;
                this.warningDisplayed = false;
                setTimeout(() => this.scanCurrentPage(), 1000);
            }
        });
        
        observer.observe(document, { subtree: true, childList: true });
        
        // Listen for popstate events (back/forward navigation)
        window.addEventListener('popstate', () => {
            this.warningDisplayed = false;
            setTimeout(() => this.scanCurrentPage(), 1000);
        });
    }

    setupLinkMonitoring() {
        document.addEventListener('mouseover', (event) => {
            if (event.target.tagName === 'A' && event.target.href) {
                this.previewLink(event.target);
            }
        });
        
        document.addEventListener('click', (event) => {
            if (event.target.tagName === 'A' && event.target.href) {
                this.checkLinkBeforeNavigation(event);
            }
        }, true);
    }

    async previewLink(linkElement) {
        const href = linkElement.href;
        if (!href || href.startsWith('javascript:') || href.startsWith('#')) return;
        
        const result = await this.analyzeURL(href);
        
        if (result.threat === 'danger') {
            this.showLinkWarning(linkElement, result);
        }
    }

    async checkLinkBeforeNavigation(event) {
        const href = event.target.href;
        if (!href || href.startsWith('javascript:') || href.startsWith('#')) return;
        
        const result = await this.analyzeURL(href);
        
        if (result.threat === 'danger') {
            event.preventDefault();
            event.stopPropagation();
            
            const proceed = confirm(
                `⚠️ SafeLink Scanner Warning ⚠️\n\n` +
                `This link appears to be dangerous:\n${href}\n\n` +
                `Risk Score: ${result.score}/100\n` +
                `Issues: ${result.issues.join(', ')}\n\n` +
                `Do you want to proceed anyway?`
            );
            
            if (proceed) {
                window.location.href = href;
            }
        }
    }

    showWarningBanner(result) {
        if (this.warningDisplayed) return;
        
        this.warningDisplayed = true;
        
        const banner = document.createElement('div');
        banner.id = 'safelink-warning-banner';
        banner.innerHTML = `
            <div class="safelink-warning-content">
                <div class="safelink-warning-icon">⚠️</div>
                <div class="safelink-warning-text">
                    <strong>SafeLink Scanner Alert</strong>
                    <p>${result.details}</p>
                    <small>Risk Score: ${result.score}/100</small>
                </div>
                <button class="safelink-dismiss-btn" onclick="this.parentElement.parentElement.remove()">✕</button>
            </div>
        `;
        
        // Add styles
        const style = document.createElement('style');
        style.textContent = `
            #safelink-warning-banner {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                background: linear-gradient(135deg, #d32f2f 0%, #f44336 100%);
                color: white;
                z-index: 999999;
                padding: 12px;
                box-shadow: 0 2px 10px rgba(0,0,0,0.3);
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            }
            .safelink-warning-content {
                display: flex;
                align-items: center;
                max-width: 1200px;
                margin: 0 auto;
                gap: 12px;
            }
            .safelink-warning-icon {
                font-size: 24px;
            }
            .safelink-warning-text {
                flex: 1;
            }
            .safelink-warning-text strong {
                display: block;
                font-size: 16px;
                margin-bottom: 4px;
            }
            .safelink-warning-text p {
                margin: 0 0 4px 0;
                font-size: 14px;
            }
            .safelink-warning-text small {
                font-size: 12px;
                opacity: 0.9;
            }
            .safelink-dismiss-btn {
                background: rgba(255,255,255,0.2);
                border: none;
                color: white;
                width: 30px;
                height: 30px;
                border-radius: 50%;
                cursor: pointer;
                font-size: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            .safelink-dismiss-btn:hover {
                background: rgba(255,255,255,0.3);
            }
        `;
        
        document.head.appendChild(style);
        document.body.insertBefore(banner, document.body.firstChild);
        
        // Auto-dismiss after 30 seconds
        setTimeout(() => {
            if (banner.parentElement) {
                banner.remove();
            }
        }, 30000);
    }

    showCautionIndicator(result) {
        const indicator = document.createElement('div');
        indicator.id = 'safelink-caution-indicator';
        indicator.innerHTML = `
            <div class="safelink-caution-content">
                <span class="safelink-caution-icon">⚡</span>
                <span>Caution: ${result.score} risk score</span>
                <button onclick="this.parentElement.parentElement.remove()">✕</button>
            </div>
        `;
        
        const style = document.createElement('style');
        style.textContent = `
            #safelink-caution-indicator {
                position: fixed;
                top: 20px;
                right: 20px;
                background: linear-gradient(135deg, #ff9800 0%, #ffb74d 100%);
                color: white;
                padding: 8px 12px;
                border-radius: 6px;
                font-size: 12px;
                z-index: 999998;
                box-shadow: 0 2px 8px rgba(0,0,0,0.2);
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            }
            .safelink-caution-content {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .safelink-caution-content button {
                background: rgba(255,255,255,0.2);
                border: none;
                color: white;
                width: 20px;
                height: 20px;
                border-radius: 50%;
                cursor: pointer;
                font-size: 12px;
            }
        `;
        
        document.head.appendChild(style);
        document.body.appendChild(indicator);
        
        setTimeout(() => {
            if (indicator.parentElement) {
                indicator.remove();
            }
        }, 10000);
    }

    showLinkWarning(linkElement, result) {
        // Add visual indicator to dangerous links
        linkElement.style.border = '2px solid #f44336';
        linkElement.style.backgroundColor = 'rgba(244, 67, 54, 0.1)';
        linkElement.title = `⚠️ Dangerous Link - Risk Score: ${result.score}/100`;
    }

    async analyzeURL(url) {
        // Reuse the same analysis logic from popup.js
        const result = {
            url: url,
            threat: 'safe',
            score: 0,
            issues: [],
            details: '',
            timestamp: Date.now()
        };

        try {
            const urlObj = new URL(url);
            
            // Suspicious patterns and checks (simplified version)
            const suspiciousPatterns = {
                ipAddress: /[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}/,
                suspiciousTLD: /\.(tk|ml|ga|cf|xyz|top|click|download)$/i,
                spoofing: /[a-z]+(facebook|google|microsoft|amazon|apple|paypal|netflix|twitter)[a-z]*\./i,
                homographs: /[а-яё]/i
            };
            
            const suspiciousDomains = [
                'bit.ly', 'tinyurl.com', 'goo.gl', 't.co', 'ow.ly',
                'fb.me', 'amzn.to', 'buff.ly', 'dlvr.it'
            ];
            
            const phishingKeywords = [
                'login', 'signin', 'account', 'verify', 'secure', 'update',
                'confirm', 'suspended', 'limited', 'temporary', 'urgent'
            ];
            
            const legitimateDomains = [
                'facebook.com', 'google.com', 'microsoft.com', 'amazon.com',
                'apple.com', 'paypal.com', 'netflix.com', 'twitter.com'
            ];
            
            // Check for IP addresses
            if (suspiciousPatterns.ipAddress.test(urlObj.hostname)) {
                result.score += 30;
                result.issues.push('Uses IP address');
            }
            
            // Check suspicious TLDs
            if (suspiciousPatterns.suspiciousTLD.test(urlObj.hostname)) {
                result.score += 25;
                result.issues.push('Suspicious domain extension');
            }
            
            // Check URL shorteners
            if (suspiciousDomains.some(domain => urlObj.hostname.includes(domain))) {
                result.score += 20;
                result.issues.push('URL shortener');
            }
            
            // Check domain spoofing
            if (suspiciousPatterns.spoofing.test(urlObj.hostname)) {
                const isLegit = legitimateDomains.some(domain => urlObj.hostname.endsWith(domain));
                if (!isLegit) {
                    result.score += 40;
                    result.issues.push('Potential domain spoofing');
                }
            }
            
            // Check phishing keywords
            const foundKeywords = phishingKeywords.filter(keyword =>
                urlObj.pathname.toLowerCase().includes(keyword) ||
                urlObj.search.toLowerCase().includes(keyword)
            );
            if (foundKeywords.length > 0) {
                result.score += foundKeywords.length * 10;
                result.issues.push('Phishing keywords');
            }
            
            // Check homographs
            if (suspiciousPatterns.homographs.test(urlObj.hostname)) {
                result.score += 35;
                result.issues.push('Suspicious characters');
            }
            
            // Long URL check
            if (url.length > 200) {
                result.score += 10;
                result.issues.push('Very long URL');
            }
            
            // Determine threat level
            if (result.score >= 50) {
                result.threat = 'danger';
                result.details = 'HIGH RISK: Multiple fraud indicators detected';
            } else if (result.score >= 25) {
                result.threat = 'warning';
                result.details = 'MEDIUM RISK: Some suspicious characteristics';
            } else if (result.score >= 10) {
                result.threat = 'warning';
                result.details = 'LOW RISK: Minor concerns detected';
            } else {
                result.threat = 'safe';
                result.details = 'URL appears safe';
            }
            
        } catch (error) {
            result.score = 100;
            result.threat = 'danger';
            result.issues.push('Invalid URL');
            result.details = 'Malformed URL detected';
        }
        
        return result;
    }

    async storeScanResult(url, result) {
        try {
            const data = await chrome.storage.local.get(['scanHistory']) || {};
            const scanHistory = data.scanHistory || [];
            
            scanHistory.unshift({
                url: url,
                result: result,
                timestamp: Date.now()
            });
            
            // Keep only last 100 scans
            if (scanHistory.length > 100) {
                scanHistory.splice(100);
            }
            
            await chrome.storage.local.set({ scanHistory });
        } catch (error) {
            console.error('Error storing scan result:', error);
        }
    }

    async notifyBackground(action, data) {
        try {
            chrome.runtime.sendMessage({ action, data });
        } catch (error) {
            console.error('Error sending message to background:', error);
        }
    }
}

// Initialize content scanner
try {
    new ContentScanner();
} catch (error) {
    console.error('SafeLink Scanner initialization error:', error);
}