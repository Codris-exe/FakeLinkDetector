// SafeLink Scanner - Popup Script
class URLScanner {
    constructor() {
        this.suspiciousDomains = [
            'bit.ly', 'tinyurl.com', 'goo.gl', 't.co', 'ow.ly',
            'fb.me', 'amzn.to', 'buff.ly', 'dlvr.it'
        ];
        
        this.phishingKeywords = [
            'login', 'signin', 'account', 'verify', 'secure', 'update',
            'confirm', 'suspended', 'limited', 'temporary', 'urgent',
            'immediate', 'click', 'winner', 'congratulations', 'prize'
        ];
        
        this.suspiciousPatterns = [
            /[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}/, // IP addresses
            /[a-z0-9]+-[a-z0-9]+-[a-z0-9]+\.(tk|ml|ga|cf)/, // Suspicious TLDs
            /[a-z]+(facebook|google|microsoft|amazon|apple|paypal)[a-z]*\./i,
            /\w+\.(tk|ml|ga|cf|xyz|top|click|download)$/i,
            /[0-9]{10,}/, // Long number sequences
            /-+\./g, // Multiple hyphens before domain
            /\w{30,}/, // Very long subdomains
        ];
        
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadCurrentTab();
        this.loadStats();
    }

    bindEvents() {
        document.getElementById('scanCurrentBtn').addEventListener('click', () => {
            this.scanCurrentTab();
        });
        
        document.getElementById('scanManualBtn').addEventListener('click', () => {
            this.scanManualURL();
        });
        
        document.getElementById('manualUrl').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.scanManualURL();
            }
        });
    }

    async loadCurrentTab() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab && tab.url) {
                const urlElement = document.querySelector('.url-text');
                urlElement.textContent = this.truncateUrl(tab.url);
                urlElement.title = tab.url;
                this.currentTabUrl = tab.url;
            }
        } catch (error) {
            console.error('Error loading current tab:', error);
            document.querySelector('.url-text').textContent = 'Unable to access current tab';
        }
    }

    truncateUrl(url, maxLength = 40) {
        if (url.length <= maxLength) return url;
        return url.substring(0, maxLength - 3) + '...';
    }

    async scanCurrentTab() {
        if (!this.currentTabUrl) {
            this.showStatus('No URL to scan', 'warning');
            return;
        }
        
        await this.performScan(this.currentTabUrl, 'currentResult');
    }

    async scanManualURL() {
        const urlInput = document.getElementById('manualUrl');
        const url = urlInput.value.trim();
        
        if (!url) {
            this.showStatus('Please enter a URL', 'warning');
            return;
        }
        
        if (!this.isValidURL(url)) {
            this.showStatus('Please enter a valid URL', 'warning');
            return;
        }
        
        await this.performScan(url, 'manualResult');
    }

    isValidURL(string) {
        try {
            new URL(string.startsWith('http') ? string : 'https://' + string);
            return true;
        } catch (_) {
            return false;
        }
    }

    async performScan(url, resultElementId) {
        this.showLoading(true);
        this.showStatus('Scanning URL...', 'info');
        
        try {
            const result = await this.analyzeURL(url);
            this.displayResult(result, resultElementId);
            this.updateStats(result);
            
            const statusText = result.threat === 'safe' ? 'Scan complete - URL is safe' :
                              result.threat === 'warning' ? 'Scan complete - Potential risks found' :
                              'Scan complete - High risk detected';
            this.showStatus(statusText, result.threat === 'safe' ? 'info' : 'warning');
            
        } catch (error) {
            console.error('Scan error:', error);
            this.showStatus('Scan failed', 'warning');
        } finally {
            this.showLoading(false);
        }
    }

    async analyzeURL(url) {
        const result = {
            url: url,
            threat: 'safe',
            score: 0,
            issues: [],
            details: '',
            timestamp: Date.now()
        };

        try {
            const urlObj = new URL(url.startsWith('http') ? url : 'https://' + url);
            
            // Check for IP addresses
            if (this.suspiciousPatterns[0].test(urlObj.hostname)) {
                result.score += 30;
                result.issues.push('Uses IP address instead of domain name');
            }
            
            // Check for suspicious TLDs
            const suspiciousTLD = /\.(tk|ml|ga|cf|xyz|top|click|download)$/i;
            if (suspiciousTLD.test(urlObj.hostname)) {
                result.score += 25;
                result.issues.push('Uses suspicious top-level domain');
            }
            
            // Check for URL shorteners
            const isShortener = this.suspiciousDomains.some(domain => 
                urlObj.hostname.includes(domain)
            );
            if (isShortener) {
                result.score += 20;
                result.issues.push('URL shortener detected');
            }
            
            // Check for domain spoofing
            const spoofingPattern = /[a-z]+(facebook|google|microsoft|amazon|apple|paypal|netflix|twitter)[a-z]*\./i;
            if (spoofingPattern.test(urlObj.hostname) && 
                !this.isLegitimateCompanyDomain(urlObj.hostname)) {
                result.score += 40;
                result.issues.push('Potential domain spoofing detected');
            }
            
            // Check for suspicious subdomain patterns
            const subdomains = urlObj.hostname.split('.').slice(0, -2);
            if (subdomains.length > 3) {
                result.score += 15;
                result.issues.push('Unusual subdomain structure');
            }
            
            // Check for long random strings
            if (/[a-z0-9]{20,}/i.test(urlObj.hostname)) {
                result.score += 20;
                result.issues.push('Contains suspicious long random strings');
            }
            
            // Check for phishing keywords in path
            const pathKeywords = this.phishingKeywords.filter(keyword =>
                urlObj.pathname.toLowerCase().includes(keyword) ||
                urlObj.search.toLowerCase().includes(keyword)
            );
            if (pathKeywords.length > 0) {
                result.score += pathKeywords.length * 10;
                result.issues.push(`Contains phishing keywords: ${pathKeywords.join(', ')}`);
            }
            
            // Check for excessive hyphens
            if ((urlObj.hostname.match(/-/g) || []).length > 3) {
                result.score += 15;
                result.issues.push('Excessive hyphens in domain name');
            }
            
            // Check for homograph attacks
            if (this.containsHomographs(urlObj.hostname)) {
                result.score += 35;
                result.issues.push('Potential homograph attack detected');
            }
            
            // Check URL length
            if (url.length > 200) {
                result.score += 10;
                result.issues.push('Unusually long URL');
            }
            
            // Determine threat level
            if (result.score >= 50) {
                result.threat = 'danger';
                result.details = 'HIGH RISK: This URL shows multiple indicators of being malicious or fraudulent.';
            } else if (result.score >= 25) {
                result.threat = 'warning';
                result.details = 'MEDIUM RISK: This URL has some suspicious characteristics that warrant caution.';
            } else if (result.score >= 10) {
                result.threat = 'warning';
                result.details = 'LOW RISK: Minor suspicious indicators detected. Exercise normal caution.';
            } else {
                result.threat = 'safe';
                result.details = 'This URL appears to be safe based on our analysis.';
            }
            
        } catch (error) {
            result.score = 100;
            result.threat = 'danger';
            result.issues.push('Invalid or malformed URL');
            result.details = 'Unable to parse URL properly - treat as high risk.';
        }
        
        return result;
    }

    isLegitimateCompanyDomain(hostname) {
        const legitimateDomains = [
            'facebook.com', 'google.com', 'microsoft.com', 'amazon.com',
            'apple.com', 'paypal.com', 'netflix.com', 'twitter.com',
            'fb.com', 'googlevideo.com', 'microsoftonline.com',
            'amazonaws.com', 'icloud.com'
        ];
        
        return legitimateDomains.some(domain => hostname.endsWith(domain));
    }

    containsHomographs(text) {
        // Basic homograph detection for common characters
        const homographs = /[а-яё]/i; // Cyrillic characters that look like Latin
        return homographs.test(text);
    }

    displayResult(result, elementId) {
        const resultElement = document.getElementById(elementId);
        resultElement.className = `result ${result.threat} show`;
        
        const threatLevel = result.threat === 'danger' ? 'high' :
                          result.threat === 'warning' ? 'medium' :
                          result.threat === 'safe' ? 'safe' : 'low';
        
        let html = `
            <div class="threat-level ${threatLevel}">${threatLevel.toUpperCase()}</div>
            <div class="result-details">${result.details}</div>
        `;
        
        if (result.issues.length > 0) {
            html += `
                <div class="issues-list">
                    <strong>Issues detected:</strong>
                    <ul>
                        ${result.issues.map(issue => `<li>${issue}</li>`).join('')}
                    </ul>
                </div>
            `;
        }
        
        html += `<div class="risk-score">Risk Score: ${result.score}/100</div>`;
        
        resultElement.innerHTML = html;
    }

    showLoading(show) {
        const spinner = document.getElementById('loadingSpinner');
        if (show) {
            spinner.classList.add('show');
        } else {
            spinner.classList.remove('show');
        }
    }

    showStatus(message, type = 'info') {
        document.getElementById('statusText').textContent = message;
    }

    async updateStats(result) {
        try {
            const stats = await this.getStats();
            stats.urlsScanned = (stats.urlsScanned || 0) + 1;
            
            if (result.threat === 'danger') {
                stats.threatsBlocked = (stats.threatsBlocked || 0) + 1;
            }
            
            await this.saveStats(stats);
            this.displayStats(stats);
        } catch (error) {
            console.error('Error updating stats:', error);
        }
    }

    async getStats() {
        try {
            const result = await chrome.storage.local.get(['stats']);
            return result.stats || { urlsScanned: 0, threatsBlocked: 0 };
        } catch (error) {
            return { urlsScanned: 0, threatsBlocked: 0 };
        }
    }

    async saveStats(stats) {
        try {
            await chrome.storage.local.set({ stats });
        } catch (error) {
            console.error('Error saving stats:', error);
        }
    }

    async loadStats() {
        const stats = await this.getStats();
        this.displayStats(stats);
    }

    displayStats(stats) {
        document.getElementById('urlsScanned').textContent = stats.urlsScanned || 0;
        document.getElementById('threatsBlocked').textContent = stats.threatsBlocked || 0;
    }
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new URLScanner();
});

// Add some CSS for the issues list
const style = document.createElement('style');
style.textContent = `
    .issues-list {
        margin-top: 8px;
        font-size: 11px;
    }
    .issues-list ul {
        margin: 4px 0 0 16px;
        padding: 0;
    }
    .issues-list li {
        margin: 2px 0;
    }
    .risk-score {
        margin-top: 8px;
        font-weight: 600;
        font-size: 11px;
    }
`;
document.head.appendChild(style);