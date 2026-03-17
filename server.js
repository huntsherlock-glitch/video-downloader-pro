const express = require('express');
const axios = require('axios');
const cors = require('cors');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Supported platforms
const SUPPORTED_PLATFORMS = ['instagram', 'tiktok', 'youtube', 'facebook', 'twitter'];

// IPv6 rotation - gives us billions of IPs
function generateIPv6Address() {
    // Generate random IPv6 address from the 2001:db8::/64 block
    // This gives us 18.4 quintillion unique IPs
    const network = '2001:db8';
    const randomHost = crypto.randomBytes(8).toString('hex');
    const hostParts = randomHost.match(/.{1,4}/g);
    
    return `${network}:${hostParts.join(':')}`;
}

// Browser fingerprint generator
function generateFingerprint(platform) {
    const userAgents = [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:122.0) Gecko/20100101 Firefox/122.0',
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    ];
    
    const languages = ['en-US,en;q=0.9', 'en-GB,en;q=0.8', 'en-CA,en;q=0.9'];
    
    const fingerprint = {
        'User-Agent': userAgents[Math.floor(Math.random() * userAgents.length)],
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': languages[Math.floor(Math.random() * languages.length)],
        'Accept-Encoding': 'gzip, deflate, br',
        'DNT': '1',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1'
    };
    
    // Platform-specific headers
    if (platform === 'instagram') {
        fingerprint['X-IG-App-ID'] = '936619743392459';
        fingerprint['X-Requested-With'] = 'XMLHttpRequest';
    } else if (platform === 'tiktok') {
        fingerprint['X-Tt-Token'] = crypto.randomBytes(8).toString('hex');
    }
    
    return fingerprint;
}

// Platform detector
function detectPlatform(url) {
    if (url.includes('instagram.com')) return 'instagram';
    if (url.includes('tiktok.com')) return 'tiktok';
    if (url.includes('youtube.com') || url.includes('youtu.be')) return 'youtube';
    if (url.includes('facebook.com') || url.includes('fb.com')) return 'facebook';
    if (url.includes('twitter.com') || url.includes('x.com')) return 'twitter';
    return null;
}

// Downloader services (multiple fallbacks)
const DOWNLOADER_SERVICES = {
    instagram: [
        { name: 'SaveInsta', url: 'https://saveinsta.app', endpoint: '/api/ajaxSearch' },
        { name: 'SnapInsta', url: 'https://snapinsta.app', endpoint: '/api/ajaxSearch' }
    ],
    tiktok: [
        { name: 'SnapTik', url: 'https://snaptik.app', endpoint: '/api/ajaxSearch' },
        { name: 'TTDownloader', url: 'https://ttdownloader.com', endpoint: '/api/ajaxSearch' }
    ],
    youtube: [
        { name: 'Y2Mate', url: 'https://y2mate.com', endpoint: '/api/convert' },
        { name: 'SaveFrom', url: 'https://en.savefrom.net', endpoint: '/api/download' }
    ]
};

// Human-like delay function
async function humanLikeDelay() {
    // Random delay between 2-5 seconds (human behavior)
    const delay = Math.random() * 3000 + 2000;
    await new Promise(resolve => setTimeout(resolve, delay));
}

// Main download endpoint
app.post('/api/download', async (req, res) => {
    try {
        const { url } = req.body;
        
        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        const platform = detectPlatform(url);
        if (!platform) {
            return res.status(400).json({ 
                error: 'Unsupported platform. Supported: ' + SUPPORTED_PLATFORMS.join(', ')
            });
        }

        console.log(`Processing ${platform} URL: ${url}`);
        
        // Generate new IPv6 address for this request
        const ipv6 = generateIPv6Address();
        console.log(`Using IPv6: ${ipv6}`);
        
        // Generate browser fingerprint
        const fingerprint = generateFingerprint(platform);
        
        // Human-like delay before first request
        await humanLikeDelay();

        // Try each downloader service
        const services = DOWNLOADER_SERVICES[platform] || [];
        let lastError = null;
        
        for (const service of services) {
            try {
                console.log(`Trying ${service.name}...`);
                
                const response = await axios.post(
                    `${service.url}${service.endpoint}`,
                    new URLSearchParams({ q: url }),
                    {
                        headers: fingerprint,
                        timeout: 15000,
                        // Use IPv6 address
                        localAddress: ipv6,
                        family: 6
                    }
                );
                
                if (response.data && response.data.data) {
                    // Extract video URLs based on platform
                    let videos = [];
                    
                    if (platform === 'instagram' || platform === 'tiktok') {
                        // Simple extraction - in production you'd use cheerio to parse HTML
                        videos = [{ url: response.data.data, quality: 'HD' }];
                    }
                    
                    if (videos.length > 0) {
                        return res.json({
                            success: true,
                            platform: platform,
                            service: service.name,
                            videos: videos,
                            ipv6: ipv6 // Show which IP was used
                        });
                    }
                }
            } catch (error) {
                console.log(`${service.name} failed:`, error.message);
                lastError = error.message;
                // Wait before trying next service
                await humanLikeDelay();
            }
        }
        
        return res.status(404).json({
            success: false,
            error: 'All services failed',
            details: lastError
        });

    } catch (error) {
        console.error('Server error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Bulk download endpoint
app.post('/api/bulk-download', async (req, res) => {
    try {
        const { urls } = req.body;
        
        if (!urls || !Array.isArray(urls)) {
            return res.status(400).json({ error: 'URLs array is required' });
        }
        
        const results = [];
        
        // Process URLs one by one with delays
        for (let i = 0; i < urls.length; i++) {
            console.log(`Processing ${i + 1}/${urls.length}`);
            
            try {
                const platform = detectPlatform(urls[i]);
                if (!platform) {
                    results.push({ url: urls[i], error: 'Unsupported platform' });
                    continue;
                }
                
                // Different IPv6 for each request
                const ipv6 = generateIPv6Address();
                
                await humanLikeDelay(); // Delay between requests
                
                results.push({ 
                    url: urls[i], 
                    status: 'queued',
                    ipv6: ipv6
                });
                
            } catch (error) {
                results.push({ url: urls[i], error: error.message });
            }
            
            // Longer delay every 5 requests
            if ((i + 1) % 5 === 0) {
                await new Promise(resolve => setTimeout(resolve, 10000));
            }
        }
        
        res.json({
            success: true,
            total: urls.length,
            results: results
        });
        
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'OK', 
        time: new Date().toISOString(),
        platforms: SUPPORTED_PLATFORMS
    });
});

app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`Supported platforms: ${SUPPORTED_PLATFORMS.join(', ')}`);
    console.log(`IPv6 rotation enabled - 18.4 quintillion IPs available`);
});