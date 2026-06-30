const express = require('express');
const cors = require('cors');
const axios = require('axios');
const archiver = require('archiver');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve frontend files individually from the root directory safely
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/styles.css', (req, res) => {
    res.sendFile(path.join(__dirname, 'styles.css'));
});
app.get('/app.js', (req, res) => {
    res.sendFile(path.join(__dirname, 'app.js'));
});

// Helper to extract clean Shortcode / Media ID from Instagram URL
function parseInstagramUrl(urlStr) {
    try {
        if (!urlStr) return null;
        let cleanUrl = urlStr.trim();
        const regex = /(?:instagram\.com\/(?:p|reel|reels)\/([A-Za-z0-9_-]+))/i;
        const match = cleanUrl.match(regex);
        if (match && match[1]) {
            return match[1];
        }
        return null;
    } catch (e) {
        return null;
    }
}

// Extraction logic for single reel media
async function extractInstagramMedia(targetUrl) {
    const shortcode = parseInstagramUrl(targetUrl);
    
    const headersList = [
        {
            'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Sec-Fetch-Mode': 'navigate'
        },
        {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
        },
        {
            'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
            'Accept': '*/*'
        }
    ];

    for (const headers of headersList) {
        try {
            const cleanUrl = shortcode ? `https://www.instagram.com/reel/${shortcode}/` : targetUrl;
            const response = await axios.get(cleanUrl, {
                headers,
                timeout: 8000,
                maxRedirects: 5
            });

            const html = response.data;
            if (typeof html === 'string') {
                const videoMatch = html.match(/<meta\s+property="og:video"\s+content="([^"]+)"/i) || 
                                   html.match(/<meta\s+property="og:video:secure_url"\s+content="([^"]+)"/i) ||
                                   html.match(/"video_url"\s*:\s*"([^"]+)"/i);
                
                const thumbMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) ||
                                   html.match(/"thumbnail_src"\s*:\s*"([^"]+)"/i);
                
                const titleMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
                                   html.match(/<title>([^<]+)<\/title>/i);

                if (videoMatch && videoMatch[1]) {
                    let videoUrl = videoMatch[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
                    let thumbnailUrl = thumbMatch ? thumbMatch[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&') : '';
                    let title = titleMatch ? titleMatch[1].replace(/&quot;/g, '"').replace(/&#039;/g, "'") : 'Instagram Reel';

                    return {
                        success: true,
                        shortcode: shortcode || 'reel',
                        videoUrl,
                        thumbnailUrl,
                        title: title.split('|')[0].trim(),
                        sourceUrl: targetUrl
                    };
                }
            }
        } catch (err) {}
    }

    if (shortcode) {
        try {
            const embedUrl = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;
            const res = await axios.get(embedUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                },
                timeout: 8000
            });
            const html = res.data;
            const videoMatch = html.match(/"video_url"\s*:\s*"([^"]+)"/i) || html.match(/video_url\\":\\"([^\\"]+)\\"/i);
            const thumbMatch = html.match(/"display_url"\s*:\s*"([^"]+)"/i) || html.match(/display_url\\":\\"([^\\"]+)\\"/i);

            if (videoMatch && videoMatch[1]) {
                let videoUrl = videoMatch[1].replace(/\\u0026/g, '&').replace(/\\/g, '');
                let thumbnailUrl = thumbMatch ? thumbMatch[1].replace(/\\u0026/g, '&').replace(/\\/g, '') : '';
                return {
                    success: true,
                    shortcode,
                    videoUrl,
                    thumbnailUrl,
                    title: `Instagram Reel (${shortcode})`,
                    sourceUrl: targetUrl
                };
            }
        } catch (e) {}
    }

    try {
        const fallbackRes = await axios.post('https://saveig.app/api/ajaxSearch', 
            new URLSearchParams({ q: targetUrl, t: 'media', lang: 'en' }).toString(),
            {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                timeout: 10000
            }
        );
        if (fallbackRes.data && fallbackRes.data.data) {
            const htmlData = fallbackRes.data.data;
            const vMatch = htmlData.match(/href="([^"]+)"[^>]*download/i) || htmlData.match(/href="([^"]+)"[^>]*class="[^"]*btn/i);
            const imgMatch = htmlData.match(/src="([^"]+)"/i);
            if (vMatch && vMatch[1]) {
                return {
                    success: true,
                    shortcode: shortcode || 'reel',
                    videoUrl: vMatch[1],
                    thumbnailUrl: imgMatch ? imgMatch[1] : '',
                    title: `Instagram Reel (${shortcode || 'video'})`,
                    sourceUrl: targetUrl
                };
            }
        }
    } catch (e) {}

    return {
        success: false,
        sourceUrl: targetUrl,
        error: 'Could not extract video. Ensure the reel is from a public account.'
    };
}

// Extraction logic for Profile Reels
async function extractProfileReels(username) {
    const cleanUser = username.trim().replace(/^@/, '');
    const profileUrl = `https://www.instagram.com/${cleanUser}/`;
    
    // Method 1: Query web_profile_info API endpoint
    try {
        const res = await axios.get(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${cleanUser}`, {
            headers: {
                'User-Agent': 'Instagram 219.0.0.12.117 Android',
                'X-IG-App-ID': '936619743392459',
                'Accept': '*/*'
            },
            timeout: 8000
        });
        if (res.data && res.data.data && res.data.data.user) {
            const user = res.data.data.user;
            const media = user.edge_felix_video_timeline || user.edge_owner_to_timeline_media;
            if (media && media.edges) {
                const reels = media.edges
                    .map(e => e.node)
                    .filter(n => n.is_video)
                    .map(n => ({
                        success: true,
                        shortcode: n.shortcode,
                        url: `https://www.instagram.com/reel/${n.shortcode}/`,
                        videoUrl: n.video_url || '',
                        thumbnailUrl: n.display_url || '',
                        title: n.edge_media_to_caption?.edges[0]?.node?.text ? n.edge_media_to_caption.edges[0].node.text.slice(0, 80) : `Reel by @${cleanUser}`
                    }))
                    .filter(r => r.videoUrl.length > 0);

                if (reels.length > 0) {
                    return { success: true, username: cleanUser, reels };
                }
            }
        }
    } catch (e) {}

    // Method 2: Fallback querying saveig third-party profile resolver
    try {
        const fallbackRes = await axios.post('https://saveig.app/api/ajaxSearch',
            new URLSearchParams({ q: profileUrl, t: 'media', lang: 'en' }).toString(),
            {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                timeout: 10000
            }
        );
        if (fallbackRes.data && fallbackRes.data.data) {
            const htmlData = fallbackRes.data.data;
            const reels = [];
            const regex = /href="([^"]+)"[^>]*download/gi;
            let match;
            let count = 0;
            while ((match = regex.exec(htmlData)) !== null && count < 15) {
                reels.push({
                    success: true,
                    shortcode: `reel_${count + 1}`,
                    url: profileUrl,
                    videoUrl: match[1],
                    thumbnailUrl: '',
                    title: `Reel #${count + 1} by @${cleanUser}`
                });
                count++;
            }
            if (reels.length > 0) {
                return { success: true, username: cleanUser, reels };
            }
        }
    } catch (e) {}

    return {
        success: false,
        error: `Could not fetch reels for @${cleanUser}. Make sure the account is PUBLIC and has published Reels.`
    };
}

// Single Reel extraction endpoint
app.post('/api/extract', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'URL is required' });
    const result = await extractInstagramMedia(url);
    res.json(result);
});

// Bulk Reel extraction endpoint
app.post('/api/extract-bulk', async (req, res) => {
    const { urls } = req.body;
    if (!urls || !Array.isArray(urls) || urls.length === 0) {
        return res.status(400).json({ error: 'Valid URLs array required' });
    }
    const cleanedUrls = urls.map(u => u.trim()).filter(u => u.length > 0).slice(0, 20);
    const results = [];
    for (const u of cleanedUrls) {
        const resObj = await extractInstagramMedia(u);
        results.push(resObj);
    }
    res.json({ results });
});

// Profile Reels extraction endpoint
app.post('/api/extract-profile', async (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: 'Username is required' });
    const result = await extractProfileReels(username);
    res.json(result);
});

// Stream single video file directly
app.get('/api/proxy-download', async (req, res) => {
    const { videoUrl, filename } = req.query;
    if (!videoUrl) return res.status(400).send('Video URL required');
    try {
        const streamRes = await axios({
            method: 'get',
            url: videoUrl,
            responseType: 'stream',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
        });
        const saveName = filename ? `${filename.replace(/[^a-z0-9_-]/gi, '_')}.mp4` : 'instagram_reel.mp4';
        res.setHeader('Content-Disposition', `attachment; filename="${saveName}"`);
        res.setHeader('Content-Type', 'video/mp4');
        streamRes.data.pipe(res);
    } catch (err) {
        res.status(500).send('Error streaming video content');
    }
});

// Stream bulk ZIP file creation
app.post('/api/download-zip', async (req, res) => {
    const { items } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).send('No items specified');
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="instagram_reels_bulk_${Date.now()}.zip"`);

    const archive = archiver('zip', { zlib: { level: 5 } });
    archive.pipe(res);

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.videoUrl) {
            try {
                const videoStream = await axios({
                    method: 'get',
                    url: item.videoUrl,
                    responseType: 'stream',
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    },
                    timeout: 15000
                });
                const filename = `reel_${i + 1}_${item.shortcode || 'video'}.mp4`;
                archive.append(videoStream.data, { name: filename });
            } catch (e) {
                console.error(`Failed to stream video ${i + 1}:`, e.message);
            }
        }
    }
    archive.finalize();
});

app.listen(PORT, () => {
    console.log(`🚀 Instagram Downloader Server running on http://localhost:${PORT}`);
});
